import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

export interface FatLineOptions {
  color?: number;
  linewidth?: number;
  opacity?: number;
  vertexColors?: boolean;
  dashed?: boolean;
  dashSize?: number;
  gapSize?: number;
  depthTest?: boolean;
}

/**
 * A screen-space-width polyline with a fixed number of points whose positions (and optionally
 * colours) are rewritten every frame without reallocating.
 */
export class FatLine {
  readonly object: Line2;
  readonly material: LineMaterial;
  private readonly geometry: LineGeometry;
  private readonly n: number;

  constructor(nPoints: number, opts: FatLineOptions = {}) {
    this.n = nPoints;
    this.geometry = new LineGeometry();
    this.geometry.setPositions(new Float32Array(nPoints * 3));
    if (opts.vertexColors) this.geometry.setColors(new Float32Array(nPoints * 3).fill(1));
    this.material = new LineMaterial({
      color: opts.color ?? 0xffffff,
      linewidth: opts.linewidth ?? 2,
      transparent: true,
      opacity: opts.opacity ?? 1,
      vertexColors: opts.vertexColors ?? false,
      dashed: opts.dashed ?? false,
      dashSize: opts.dashSize ?? 0.02,
      gapSize: opts.gapSize ?? 0.02,
      depthTest: opts.depthTest ?? true,
      depthWrite: false,
      toneMapped: false,
    });
    this.object = new Line2(this.geometry, this.material);
    this.object.frustumCulled = false;
  }

  /** points: n * 3 floats. colors (optional): n * 3 floats in [0, 1]. */
  update(points: Float32Array, colors?: Float32Array): void {
    this.write('instanceStart', points);
    if (colors) this.write('instanceColorStart', colors);
    if (this.material.dashed) this.object.computeLineDistances();
  }

  private write(attribute: string, values: Float32Array): void {
    const attr = this.geometry.getAttribute(attribute) as THREE.InterleavedBufferAttribute | undefined;
    if (!attr) return;
    const data = attr.data;
    const arr = data.array as Float32Array;
    // Segment k is stored as [p_k, p_k+1], which is the slice values[3k .. 3k+6].
    for (let k = 0; k < this.n - 1; k++) {
      const o = 3 * k;
      const d = 6 * k;
      arr[d] = values[o];
      arr[d + 1] = values[o + 1];
      arr[d + 2] = values[o + 2];
      arr[d + 3] = values[o + 3];
      arr[d + 4] = values[o + 4];
      arr[d + 5] = values[o + 5];
    }
    data.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
