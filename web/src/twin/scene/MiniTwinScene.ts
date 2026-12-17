import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { coverageHalfAngleRad, DEG, SunSyncOrbit, type GroundStation } from '../sim/orbit';
import { REG } from '../sim/register';
import { STATIONS } from '../sim/stations';
import { buildLandTexture, createEarth, createStars, glowTexture, type Earth } from './earth';
import { FatLine } from './fatLine';
import { COLORS, latLonToLocal, toThree } from './frames';

/**
 * The website's small view of the digital twin: the globe with day and night, one orbit of METATRON-SDC-01,
 * three illustrative ground stations with their 10° footprints, and the link while a station sees the satellite.
 *
 * Only Three.js here: no DOM other than the canvas, no clock. The page's island (../MiniTwin.tsx) owns time,
 * play/pause and the readout, and calls update(t) then render() for each frame.
 */

const RING_N = 181; // points on the orbit ring, one more than segments so the ring closes
const MASK_N = 73; // points on each station footprint
const CAMERA_DISTANCE = 4.3; // Earth radii from the centre

export interface Contact {
  station: GroundStation;
  elevationDeg: number;
  rangeKm: number;
}

/** What the readout shows for one instant. */
export interface Snapshot {
  t: number;
  latDeg: number;
  lonDeg: number;
  sunlit: boolean;
  /** The station with the highest elevation above the mask, or null when none is in view. */
  contact: Contact | null;
}

interface StationView {
  station: GroundStation;
  dot: THREE.Mesh;
  footprint: FatLine;
}

export class MiniTwinScene {
  /** The orbit the scene shows: sun-synchronous, 550 km, ascending node at 18:00, starting at the March equinox. */
  readonly orbit = new SunSyncOrbit({ ltanHours: REG.ltanHours.value, sunLon0Deg: 0 });

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.01, 3000);
  private readonly controls: OrbitControls;
  private readonly earth: Earth;
  private readonly stars: THREE.Points;
  private readonly ring = new FatLine(RING_N, { linewidth: 1.8, vertexColors: true, opacity: 0.95 });
  private readonly link = new FatLine(2, { color: COLORS.green, linewidth: 2.4 });
  private readonly satellite: THREE.Sprite;
  private readonly stations: StationView[];

  private readonly ringPos = new Float32Array(RING_N * 3);
  private readonly ringCol = new Float32Array(RING_N * 3);
  private readonly linkPos = new Float32Array(6);
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly size = new THREE.Vector2();

  /** Builds the scene. Throws when the browser has no WebGL; the island then shows its text fallback. */
  static async create(canvas: HTMLCanvasElement): Promise<MiniTwinScene> {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    // 2048 px is plenty for a globe a few hundred pixels wide, and quick to draw on a phone
    const land = await buildLandTexture(Math.min(2048, renderer.capabilities.maxTextureSize));
    return new MiniTwinScene(renderer, land);
  }

  private constructor(renderer: THREE.WebGLRenderer, land: THREE.Texture) {
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(COLORS.bg);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    this.earth = createEarth(this.scene, land);
    this.stars = createStars(this.scene);
    this.scene.add(this.ring.object, this.link.object);

    this.satellite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture('rgba(255,255,255,1)', 'rgba(57,208,255,0.6)'),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.satellite.scale.setScalar(0.16);
    this.scene.add(this.satellite);

    this.stations = STATIONS.map((station) => this.addStation(station));

    // Start above Canada, where the stations are. Drag to turn the view with a mouse; no zoom, so the wheel still
    // scrolls the page. On touch screens the view stays put, so that a finger on it scrolls the page.
    toThree([Math.cos(50 * DEG) * Math.cos(-95 * DEG), Math.cos(50 * DEG) * Math.sin(-95 * DEG), Math.sin(50 * DEG)], this.camera.position, CAMERA_DISTANCE);
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableZoom = false;
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.rotateSpeed = 0.5;
    if (matchMedia('(pointer: coarse)').matches) {
      this.controls.enabled = false;
      renderer.domElement.style.touchAction = 'auto'; // OrbitControls sets 'none'
    }
  }

  /** A station: a ring on the ground, and the edge of the area where it sees the satellite above 10°. */
  private addStation(station: GroundStation): StationView {
    const at = latLonToLocal(station.latDeg, station.lonDeg, 1.004, new THREE.Vector3());
    const dot = new THREE.Mesh(
      new THREE.RingGeometry(0.014, 0.024, 32),
      new THREE.MeshBasicMaterial({ color: COLORS.amber, side: THREE.DoubleSide, toneMapped: false }),
    );
    dot.position.copy(at);
    dot.lookAt(at.clone().multiplyScalar(2));

    // the footprint: a small circle on the sphere, at the coverage angle around the station
    const footprint = new FatLine(MASK_N, { color: COLORS.amber, linewidth: 1.2, opacity: 0.55 });
    const psi = coverageHalfAngleRad(REG.minElevationDeg.value, this.orbit.altitudeKm);
    const up = at.clone().normalize();
    const east = new THREE.Vector3(0, 1, 0).cross(up).normalize();
    const north = up.clone().cross(east);
    const points = new Float32Array(MASK_N * 3);
    for (let i = 0; i < MASK_N; i++) {
      const a = (2 * Math.PI * i) / (MASK_N - 1);
      this.v.copy(up).multiplyScalar(Math.cos(psi))
        .addScaledVector(east, Math.sin(psi) * Math.cos(a))
        .addScaledVector(north, Math.sin(psi) * Math.sin(a))
        .multiplyScalar(1.003);
      points.set([this.v.x, this.v.y, this.v.z], i * 3);
    }
    footprint.update(points);
    this.earth.group.add(dot, footprint.object);
    return { station, dot, footprint };
  }

  /** Moves everything to simulated time t (seconds from the epoch) and says what the readout should show. */
  update(t: number): Snapshot {
    const s = this.orbit.state(t);

    // the Earth turns under the orbit; the scene itself stays in the inertial frame
    this.earth.group.rotation.y = s.gmstRad;
    this.earth.setSun(toThree(s.sunEci, this.v, 1));
    this.earth.setCamera(this.camera.position);
    toThree(s.rEci, this.satellite.position);
    (this.satellite.material as THREE.SpriteMaterial).color.setHex(s.sunlit ? 0xffffff : 0x8a6a3a);

    // one revolution ahead of the satellite, dimmed where it runs through Earth's shadow
    for (let i = 0; i < RING_N; i++) {
      const ti = t + (this.orbit.period * i) / (RING_N - 1);
      const r = this.orbit.positionEci(ti);
      toThree(r, this.v);
      this.ringPos.set([this.v.x, this.v.y, this.v.z], i * 3);
      const lit = this.orbit.isSunlit(ti, r);
      this.ringCol.set(lit ? [0.3, 0.75, 1.0] : [0.18, 0.24, 0.38], i * 3);
    }
    this.ring.update(this.ringPos, this.ringCol);

    let contact: Contact | null = null;
    for (const view of this.stations) {
      const look = this.orbit.look(t, view.station);
      const inView = look.elevationDeg >= REG.minElevationDeg.value;
      const color = inView ? COLORS.green : COLORS.amber;
      (view.dot.material as THREE.MeshBasicMaterial).color.setHex(color);
      view.footprint.material.color.setHex(color);
      if (inView && (!contact || look.elevationDeg > contact.elevationDeg)) contact = { station: view.station, ...look };
    }
    this.link.object.visible = contact !== null;
    if (contact) {
      const view = this.stations.find((x) => x.station === contact!.station)!;
      view.dot.getWorldPosition(this.w);
      this.linkPos.set([this.w.x, this.w.y, this.w.z, this.satellite.position.x, this.satellite.position.y, this.satellite.position.z]);
      this.link.update(this.linkPos);
    }
    return { t, latDeg: s.latDeg, lonDeg: s.lonDeg, sunlit: s.sunlit, contact };
  }

  render(): void {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    const px = this.renderer.getDrawingBufferSize(this.size);
    for (const line of [this.ring, this.link, ...this.stations.map((x) => x.footprint)]) line.material.resolution.set(px.x, px.y);
  }

  dispose(): void {
    this.controls.dispose();
    this.earth.dispose();
    this.stars.geometry.dispose();
    (this.stars.material as THREE.Material).dispose();
    for (const line of [this.ring, this.link, ...this.stations.map((x) => x.footprint)]) line.dispose();
    for (const { dot } of this.stations) {
      dot.geometry.dispose();
      (dot.material as THREE.Material).dispose();
    }
    const sat = this.satellite.material as THREE.SpriteMaterial;
    sat.map?.dispose();
    sat.dispose();
    this.renderer.dispose();
  }
}
