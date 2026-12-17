import * as THREE from 'three';
import { REG } from '../sim/register';
import type { Vec3 } from '../sim/orbit';

/** Earth-scene unit: one Earth radius. */
export const RE_KM = REG.earthRadiusKm.value;
export const KM_TO_UNITS = 1 / RE_KM;
export const M_TO_UNITS = 1 / (RE_KM * 1000);

/**
 * ECI / ECEF (z = north) to three.js (y = up). The Earth group is rotated about +Y by the
 * Greenwich angle, so ECEF vectors use the same mapping inside that group.
 */
export function toThree(v: Vec3, out: THREE.Vector3, scale = KM_TO_UNITS): THREE.Vector3 {
  return out.set(v[0] * scale, v[2] * scale, -v[1] * scale);
}

/** Unit vector on the sphere for a latitude / longitude, in Earth-group local coordinates. */
export function latLonToLocal(latDeg: number, lonDeg: number, radius: number, out: THREE.Vector3): THREE.Vector3 {
  const la = (latDeg * Math.PI) / 180;
  const lo = (lonDeg * Math.PI) / 180;
  return out.set(radius * Math.cos(la) * Math.cos(lo), radius * Math.sin(la), -radius * Math.cos(la) * Math.sin(lo));
}

/** Deterministic pseudo-random generator (mulberry32) for decorative geometry such as stars. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const COLORS = {
  bg: 0x050b18,
  blue: 0x4d8dff,
  cyan: 0x39d0ff,
  green: 0x3ddc97,
  amber: 0xffb547,
  red: 0xff5d5d,
  white: 0xe8f1ff,
  dim: 0x5b6f8f,
} as const;
