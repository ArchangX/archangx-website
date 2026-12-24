/**
 * Orbit, illumination and ground geometry for the single satellite METATRON-SDC-01.
 *
 * ADR-013: the browser propagates the orbit itself; positions are never streamed.
 *
 * Same model family as the engine (`twin/sdc_twin/orbit.py`): circular orbit on a spherical,
 * rotating Earth, J2 secular drift of the ascending node, cylindrical Earth shadow. The sun
 * moves on the ecliptic so that the beta angle follows the season, which is what the engine's
 * single-satellite mode reports on Twin 3. Closed-form values from Twin 3 are the test vectors
 * (tests/orbit.test.ts).
 *
 * Frames: ECI with x toward the March equinox and z toward the north pole; ECEF rotates about z.
 * Units: km, s, rad unless a name says otherwise.
 */
import { REG } from './register';

export type Vec3 = [number, number, number];

export const DEG = Math.PI / 180;
export const DAY_S = 86400;

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vec3): Vec3 => scale(a, 1 / norm(a));

// ---------------------------------------------------------------------------------------------
// Closed-form quantities (checked against Twin 3 "Orbit checks against closed-form values")
// ---------------------------------------------------------------------------------------------

export function semiMajorAxisKm(altitudeKm = REG.altitudeKm.value): number {
  return REG.earthRadiusKm.value + altitudeKm;
}

export function meanMotionRadS(altitudeKm = REG.altitudeKm.value): number {
  const a = semiMajorAxisKm(altitudeKm);
  return Math.sqrt(REG.muKm3S2.value / a ** 3);
}

export function periodS(altitudeKm = REG.altitudeKm.value): number {
  return (2 * Math.PI) / meanMotionRadS(altitudeKm);
}

export function speedKmS(altitudeKm = REG.altitudeKm.value): number {
  return Math.sqrt(REG.muKm3S2.value / semiMajorAxisKm(altitudeKm));
}

/** J2 secular drift of the ascending node, rad/s (positive eastward for a retrograde orbit). */
export function raanDotRadS(
  altitudeKm = REG.altitudeKm.value,
  inclinationDeg = REG.inclinationDeg.value,
): number {
  const a = semiMajorAxisKm(altitudeKm);
  const n = meanMotionRadS(altitudeKm);
  return -1.5 * n * REG.j2.value * (REG.earthRadiusKm.value / a) ** 2 * Math.cos(inclinationDeg * DEG);
}

/** Westward shift of the ground track between successive ascending nodes, degrees. */
export function groundTrackShiftDeg(): number {
  return ((REG.earthRateRadS.value - raanDotRadS()) * periodS()) / DEG;
}

/** Sun direction in ECI for a solar (ecliptic) longitude. */
export function sunDirection(sunLonRad: number): Vec3 {
  const eps = REG.obliquityDeg.value * DEG;
  return [Math.cos(sunLonRad), Math.sin(sunLonRad) * Math.cos(eps), Math.sin(sunLonRad) * Math.sin(eps)];
}

/** Right ascension of the sun for a solar longitude. */
export function sunRightAscension(sunLonRad: number): number {
  const s = sunDirection(sunLonRad);
  return Math.atan2(s[1], s[0]);
}

/** Orbit normal (angular-momentum direction) in ECI. */
export function orbitNormal(raanRad: number, inclinationRad: number): Vec3 {
  return [
    Math.sin(inclinationRad) * Math.sin(raanRad),
    -Math.sin(inclinationRad) * Math.cos(raanRad),
    Math.cos(inclinationRad),
  ];
}

/** RAAN that puts the ascending node at a given local time (hours) for a solar longitude. */
export function raanForLtan(ltanHours: number, sunLonRad: number): number {
  return sunRightAscension(sunLonRad) + (ltanHours - 12) * 15 * DEG;
}

/** Beta angle (sun elevation above the orbit plane), degrees, for a local time of ascending node. */
export function betaAngleDeg(
  ltanHours: number,
  sunLonDeg: number,
  inclinationDeg = REG.inclinationDeg.value,
): number {
  const lam = sunLonDeg * DEG;
  const h = orbitNormal(raanForLtan(ltanHours, lam), inclinationDeg * DEG);
  return Math.asin(Math.max(-1, Math.min(1, dot(h, sunDirection(lam))))) / DEG;
}

/** Half the in-plane arc spent in a cylindrical shadow (0 when the orbit never enters it). */
export function eclipseHalfAngleRad(betaDeg: number, altitudeKm = REG.altitudeKm.value): number {
  const re = REG.earthRadiusKm.value;
  const r = re + altitudeKm;
  const cb = Math.cos(betaDeg * DEG);
  if (cb <= 1e-9) return 0;
  const c = Math.sqrt(Math.max(0, 1 - (re / r) ** 2)) / cb;
  return c >= 1 ? 0 : Math.acos(c);
}

/** Minutes of eclipse per orbit for a beta angle. */
export function eclipseMinutesPerOrbit(betaDeg: number, altitudeKm = REG.altitudeKm.value): number {
  return ((2 * eclipseHalfAngleRad(betaDeg, altitudeKm)) / (2 * Math.PI)) * (periodS(altitudeKm) / 60);
}

/** Slant range at a given elevation, km. */
export function slantRangeKm(elevationDeg: number, altitudeKm = REG.altitudeKm.value): number {
  const re = REG.earthRadiusKm.value;
  const a = re + altitudeKm;
  const s = Math.sin(elevationDeg * DEG);
  return -re * s + Math.sqrt(re * re * s * s + a * a - re * re);
}

/** Earth central angle between a station and the sub-satellite point at a given elevation, rad. */
export function coverageHalfAngleRad(elevationDeg: number, altitudeKm = REG.altitudeKm.value): number {
  const re = REG.earthRadiusKm.value;
  const a = re + altitudeKm;
  const el = elevationDeg * DEG;
  return Math.acos((re * Math.cos(el)) / a) - el;
}

/** Longest possible pass above an elevation mask (overhead pass, non-rotating Earth), minutes. */
export function longestPassMinutes(elevationDeg: number, altitudeKm = REG.altitudeKm.value): number {
  return ((2 * coverageHalfAngleRad(elevationDeg, altitudeKm)) / (2 * Math.PI)) * (periodS(altitudeKm) / 60);
}

// ---------------------------------------------------------------------------------------------
// Time-stepped state
// ---------------------------------------------------------------------------------------------

export interface OrbitConfig {
  /** Local time of the ascending node, hours. 18 = dawn-dusk, 12 = noon plane. */
  ltanHours: number;
  /** Solar longitude at epoch, degrees. 0 = March equinox, 90 = June solstice. */
  sunLon0Deg: number;
  altitudeKm?: number;
  inclinationDeg?: number;
  /** Argument of latitude at epoch, degrees. */
  argLat0Deg?: number;
}

export interface GroundStation {
  id: string;
  name: string;
  latDeg: number;
  lonDeg: number;
}

export interface SatState {
  t: number;
  rEci: Vec3;
  vEci: Vec3;
  rEcef: Vec3;
  latDeg: number;
  lonDeg: number;
  sunEci: Vec3;
  sunlit: boolean;
  betaDeg: number;
  raanRad: number;
  argLatRad: number;
  gmstRad: number;
}

/**
 * Sun-synchronous circular orbit defined by the local time of its ascending node and the season.
 *
 * Epoch convention (deterministic, no wall-clock time): t = 0 is 12:00 mean solar time at
 * Greenwich on the day the sun is at `sunLon0Deg`, so the Greenwich meridian faces the sun at
 * t = 0 (equation of time ignored).
 */
export class SunSyncOrbit {
  readonly altitudeKm: number;
  readonly a: number;
  readonly inc: number;
  readonly n: number;
  readonly period: number;
  readonly raanDot: number;
  readonly raan0: number;
  readonly sunLon0: number;
  readonly u0: number;
  readonly gmst0: number;
  readonly ltanHours: number;

  constructor(cfg: OrbitConfig) {
    this.altitudeKm = cfg.altitudeKm ?? REG.altitudeKm.value;
    const incDeg = cfg.inclinationDeg ?? REG.inclinationDeg.value;
    this.a = semiMajorAxisKm(this.altitudeKm);
    this.inc = incDeg * DEG;
    this.n = meanMotionRadS(this.altitudeKm);
    this.period = (2 * Math.PI) / this.n;
    this.raanDot = raanDotRadS(this.altitudeKm, incDeg);
    this.sunLon0 = cfg.sunLon0Deg * DEG;
    this.ltanHours = cfg.ltanHours;
    this.raan0 = raanForLtan(cfg.ltanHours, this.sunLon0);
    this.u0 = (cfg.argLat0Deg ?? REG.argLatAtEpochDeg.value) * DEG;
    this.gmst0 = sunRightAscension(this.sunLon0);
  }

  sunLon(t: number): number {
    return this.sunLon0 + (2 * Math.PI * t) / (REG.tropicalYearDays.value * DAY_S);
  }

  sunDir(t: number): Vec3 {
    return sunDirection(this.sunLon(t));
  }

  raan(t: number): number {
    return this.raan0 + this.raanDot * t;
  }

  argLat(t: number): number {
    return this.u0 + this.n * t;
  }

  gmst(t: number): number {
    return this.gmst0 + REG.earthRateRadS.value * t;
  }

  positionEci(t: number): Vec3 {
    const O = this.raan(t);
    const u = this.argLat(t);
    const cO = Math.cos(O);
    const sO = Math.sin(O);
    const cu = Math.cos(u);
    const su = Math.sin(u);
    const ci = Math.cos(this.inc);
    const si = Math.sin(this.inc);
    return [this.a * (cO * cu - sO * su * ci), this.a * (sO * cu + cO * su * ci), this.a * (su * si)];
  }

  velocityEci(t: number): Vec3 {
    const O = this.raan(t);
    const u = this.argLat(t);
    const cO = Math.cos(O);
    const sO = Math.sin(O);
    const cu = Math.cos(u);
    const su = Math.sin(u);
    const ci = Math.cos(this.inc);
    const si = Math.sin(this.inc);
    const v = this.a * this.n;
    return [v * (-cO * su - sO * cu * ci), v * (-sO * su + cO * cu * ci), v * (cu * si)];
  }

  eciToEcef(r: Vec3, t: number): Vec3 {
    const th = this.gmst(t);
    const c = Math.cos(th);
    const s = Math.sin(th);
    return [c * r[0] + s * r[1], -s * r[0] + c * r[1], r[2]];
  }

  betaDeg(t: number): number {
    const h = orbitNormal(this.raan(t), this.inc);
    return Math.asin(Math.max(-1, Math.min(1, dot(h, this.sunDir(t))))) / DEG;
  }

  /** Cylindrical shadow test, as in the engine. */
  isSunlit(t: number, r: Vec3 = this.positionEci(t)): boolean {
    const s = this.sunDir(t);
    const proj = dot(r, s);
    if (proj >= 0) return true;
    const perp = norm(sub(r, scale(s, proj)));
    return perp >= REG.earthRadiusKm.value;
  }

  state(t: number): SatState {
    const rEci = this.positionEci(t);
    const rEcef = this.eciToEcef(rEci, t);
    const r = norm(rEcef);
    return {
      t,
      rEci,
      vEci: this.velocityEci(t),
      rEcef,
      latDeg: Math.asin(rEcef[2] / r) / DEG,
      lonDeg: Math.atan2(rEcef[1], rEcef[0]) / DEG,
      sunEci: this.sunDir(t),
      sunlit: this.isSunlit(t, rEci),
      betaDeg: this.betaDeg(t),
      raanRad: this.raan(t),
      argLatRad: this.argLat(t),
      gmstRad: this.gmst(t),
    };
  }

  /** Elevation (deg) and slant range (km) of the satellite seen from a ground station. */
  look(t: number, gs: GroundStation): { elevationDeg: number; rangeKm: number } {
    const rs = this.eciToEcef(this.positionEci(t), t);
    const g = stationEcef(gs);
    const d = sub(rs, g);
    const range = norm(d);
    const up = unit(g);
    return { elevationDeg: Math.asin(dot(d, up) / range) / DEG, rangeKm: range };
  }
}

export function stationEcef(gs: GroundStation): Vec3 {
  const la = gs.latDeg * DEG;
  const lo = gs.lonDeg * DEG;
  const re = REG.earthRadiusKm.value;
  return [re * Math.cos(la) * Math.cos(lo), re * Math.cos(la) * Math.sin(lo), re * Math.sin(la)];
}

/** Sunlit / eclipse intervals over [t0, t1], sampled at dt and refined by bisection. */
export function eclipseIntervals(
  orbit: SunSyncOrbit,
  t0: number,
  t1: number,
  dt = 10,
): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  const refine = (a: number, b: number, litAtA: boolean): number => {
    let lo = a;
    let hi = b;
    for (let i = 0; i < 20; i++) {
      const mid = 0.5 * (lo + hi);
      if (orbit.isSunlit(mid) === litAtA) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  };
  let prevLit = orbit.isSunlit(t0);
  let start = prevLit ? NaN : t0;
  for (let t = t0 + dt; t <= t1 + 1e-9; t += dt) {
    const lit = orbit.isSunlit(t);
    if (lit !== prevLit) {
      const edge = refine(t - dt, t, prevLit);
      if (!lit) start = edge;
      else out.push({ start, end: edge });
      prevLit = lit;
    }
  }
  if (!prevLit) out.push({ start, end: t1 });
  return out;
}
