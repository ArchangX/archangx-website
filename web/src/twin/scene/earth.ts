import * as THREE from 'three';
import { feature } from 'topojson-client';
import landUrl from 'world-atlas/land-110m.json?url'; // the twin uses land-50m: 10 times the size, more detail than a small view shows
import { seededRandom } from './frames';

type Ring = number[][];

/**
 * Draws Natural Earth land polygons (public domain, via the world-atlas package) into an
 * equirectangular mask: red channel = land, green channel = coastline. The globe is stylised on
 * purpose: no satellite imagery, no map tiles, no network calls after the page has loaded.
 */
export async function buildLandTexture(maxTextureSize: number): Promise<THREE.CanvasTexture> {
  const width = Math.min(8192, maxTextureSize);
  const height = width / 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);

  const topology = await (await fetch(landUrl)).json();
  const land = feature(topology, topology.objects.land) as unknown as {
    type: string;
    features?: Array<{ geometry: { type: string; coordinates: unknown } }>;
    geometry?: { type: string; coordinates: unknown };
  };
  const geometries = land.features ? land.features.map((f) => f.geometry) : land.geometry ? [land.geometry] : [];
  const polygons: Ring[][] = [];
  for (const g of geometries) {
    if (g.type === 'Polygon') polygons.push(g.coordinates as Ring[]);
    else if (g.type === 'MultiPolygon') polygons.push(...(g.coordinates as Ring[][]));
  }

  const px = (lon: number): number => ((lon + 180) / 360) * width;
  const py = (lat: number): number => ((90 - lat) / 180) * height;

  // Land fill.
  ctx.fillStyle = 'rgb(255,0,0)';
  for (const poly of polygons) {
    ctx.beginPath();
    for (const ring of poly) {
      ring.forEach(([lon, lat], i) => (i === 0 ? ctx.moveTo(px(lon), py(lat)) : ctx.lineTo(px(lon), py(lat))));
      ctx.closePath();
    }
    ctx.fill('evenodd');
  }

  // Coastlines into the green channel. Segments that only exist because polygons are cut at the
  // antimeridian or closed along the south pole are skipped.
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgb(0,255,0)';
  ctx.lineWidth = Math.max(1, width / 3200);
  ctx.lineJoin = 'round';
  const artificial = ([lon, lat]: number[]): boolean => Math.abs(lon) > 179.98 || lat < -89.9;
  for (const poly of polygons) {
    for (const ring of poly) {
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i < ring.length; i++) {
        const cur = ring[i];
        const prev = i > 0 ? ring[i - 1] : null;
        if (prev && artificial(prev) && artificial(cur)) {
          pen = false;
          continue;
        }
        if (!pen) {
          if (prev && i > 0) ctx.moveTo(px(prev[0]), py(prev[1]));
          else ctx.moveTo(px(cur[0]), py(cur[1]));
          pen = true;
          if (!prev) continue;
        }
        ctx.lineTo(px(cur[0]), py(cur[1]));
      }
      ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = 'source-over';

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

const EARTH_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const EARTH_FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 sunDir;
  uniform vec3 camPos;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vec4 m = texture2D(map, vUv);
    float land = smoothstep(0.35, 0.65, m.r);
    float coast = m.g;
    vec3 n = normalize(vNormalW);
    float d = dot(n, sunDir);
    float day = smoothstep(-0.10, 0.14, d);

    vec3 oceanDay = vec3(0.030, 0.145, 0.320);
    vec3 oceanNight = vec3(0.010, 0.026, 0.062);
    vec3 landDay = vec3(0.085, 0.300, 0.400);
    vec3 landNight = vec3(0.026, 0.060, 0.108);
    vec3 col = mix(mix(oceanNight, oceanDay, day), mix(landNight, landDay, day), land);
    col *= 0.78 + 0.42 * max(d, 0.0);

    // Coastlines.
    col += coast * mix(vec3(0.03, 0.14, 0.22), vec3(0.14, 0.58, 0.80), day) * 0.85;

    // 15-degree graticule, constant width on screen.
    vec2 g = vUv * vec2(24.0, 12.0);
    vec2 f = abs(fract(g - 0.5) - 0.5) / fwidth(g);
    float line = 1.0 - min(min(f.x, f.y), 1.0);
    col += line * vec3(0.10, 0.34, 0.62) * (0.10 + 0.10 * day);

    // Terminator: the line between day and night.
    float term = exp(-pow(d / 0.03, 2.0));
    col += term * vec3(1.0, 0.62, 0.25) * 0.11;

    // Limb haze.
    vec3 v = normalize(camPos - vPosW);
    float rim = pow(1.0 - max(dot(v, n), 0.0), 3.0);
    col += rim * vec3(0.16, 0.46, 0.95) * (0.16 + 0.55 * day);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const ATMO_VERT = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ATMO_FRAG = /* glsl */ `
  uniform vec3 sunDir;
  uniform vec3 camPos;
  uniform float outerRadius;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(camPos - vPosW);
    // Impact parameter of the view ray: 1 at the Earth's limb, outerRadius at the shell's edge.
    float c = dot(n, v);
    float b = outerRadius * sqrt(max(0.0, 1.0 - c * c));
    float h = clamp((b - 1.0) / (outerRadius - 1.0), 0.0, 1.0);
    float glow = pow(1.0 - h, 3.0);
    float lit = smoothstep(-0.45, 0.35, dot(n, sunDir));
    vec3 col = mix(vec3(0.05, 0.12, 0.30), vec3(0.22, 0.56, 1.0), lit);
    gl_FragColor = vec4(col, glow * (0.18 + 0.62 * lit));
  }
`;

export interface Earth {
  /** Rotates with the Earth (ECEF frame). Stations and ground tracks are its children. */
  group: THREE.Group;
  setSun(dir: THREE.Vector3): void;
  setCamera(pos: THREE.Vector3): void;
  dispose(): void;
}

export function createEarth(scene: THREE.Scene, landTexture: THREE.Texture): Earth {
  const group = new THREE.Group();
  const uniforms = {
    map: { value: landTexture },
    sunDir: { value: new THREE.Vector3(1, 0, 0) },
    camPos: { value: new THREE.Vector3() },
  };
  const geometry = new THREE.SphereGeometry(1, 256, 128);
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: EARTH_VERT, fragmentShader: EARTH_FRAG });
  const mesh = new THREE.Mesh(geometry, material);
  group.add(mesh);
  scene.add(group);

  const outerRadius = 1.035;
  const atmoUniforms = {
    sunDir: uniforms.sunDir,
    camPos: uniforms.camPos,
    outerRadius: { value: outerRadius },
  };
  const atmoGeometry = new THREE.SphereGeometry(outerRadius, 128, 64);
  const atmoMaterial = new THREE.ShaderMaterial({
    uniforms: atmoUniforms,
    vertexShader: ATMO_VERT,
    fragmentShader: ATMO_FRAG,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const atmosphere = new THREE.Mesh(atmoGeometry, atmoMaterial);
  scene.add(atmosphere);

  return {
    group,
    setSun: (dir) => uniforms.sunDir.value.copy(dir),
    setCamera: (pos) => uniforms.camPos.value.copy(pos),
    dispose: () => {
      geometry.dispose();
      material.dispose();
      atmoGeometry.dispose();
      atmoMaterial.dispose();
      landTexture.dispose();
    },
  };
}

/** Decorative star field. Positions come from a seeded generator, so every build looks the same. */
export function createStars(scene: THREE.Scene): THREE.Points {
  const rand = seededRandom(20261128);
  const count = 2600;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const z = 2 * rand() - 1;
    const phi = 2 * Math.PI * rand();
    const r = Math.sqrt(1 - z * z);
    positions.set([900 * r * Math.cos(phi), 900 * z, 900 * r * Math.sin(phi)], i * 3);
    const b = 0.35 + 0.65 * rand() ** 2.2;
    const tint = rand();
    colors.set([b * (0.82 + 0.18 * tint), b * 0.9, b * (1.0 - 0.14 * tint)], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 1.6,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  return points;
}

/** Soft radial sprite used for the sun and for the satellite marker. */
export function glowTexture(inner: string, outer: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.25, outer);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
