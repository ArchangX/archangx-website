/**
 * Tests written from the requirement, not from the code's output (master prompt v2 rule 8).
 * Expected values are the closed-form orbit checks published on Confluence
 * "Twin 3. Validation and results" for the engine's single-satellite mode (FR-SAT-01..08).
 */
import { describe, expect, it } from 'vitest';
import {
  betaAngleDeg,
  DAY_S,
  DEG,
  eclipseIntervals,
  eclipseMinutesPerOrbit,
  groundTrackShiftDeg,
  longestPassMinutes,
  norm,
  periodS,
  raanDotRadS,
  slantRangeKm,
  speedKmS,
  SunSyncOrbit,
} from '../sim/orbit';
import { demandW, generationSunlitW, pcmCapacityKj, REG } from '../sim/register';
import { PUBLISHED, QUICKLOOK } from './published';

describe('closed-form orbit values (Twin 3)', () => {
  it('test_orbit_period: 5,730.1 s at 550 km', () => {
    expect(periodS()).toBeCloseTo(PUBLISHED.periodS, 1);
    expect(periodS() / 60).toBeCloseTo(95.5, 1);
  });

  it('test_orbit_speed: 7.589 km/s', () => {
    expect(speedKmS()).toBeCloseTo(PUBLISHED.speedKmS, 3);
  });

  it('test_orbit_node_drift: 0.98662 deg per day (sun-synchronous)', () => {
    expect((raanDotRadS() * DAY_S) / DEG).toBeCloseTo(PUBLISHED.nodeDriftDegPerDay, 3);
  });

  it('test_orbit_beta_angle: ascending node at 18:00 through the seasons', () => {
    expect(betaAngleDeg(18, 0)).toBeCloseTo(PUBLISHED.betaMarchDeg, 2);
    expect(betaAngleDeg(18, 90)).toBeCloseTo(PUBLISHED.betaJuneDeg, 2);
    expect(betaAngleDeg(18, 270)).toBeCloseTo(PUBLISHED.betaDecemberDeg, 2);
  });

  it('test_orbit_eclipse_per_orbit: none at the March equinox, 21.61 min in June, 35.55 min noon plane', () => {
    expect(eclipseMinutesPerOrbit(betaAngleDeg(18, 0))).toBe(0);
    expect(eclipseMinutesPerOrbit(betaAngleDeg(18, 90))).toBeCloseTo(PUBLISHED.eclipseJuneMin, 2);
    expect(eclipseMinutesPerOrbit(betaAngleDeg(12, 0))).toBeCloseTo(PUBLISHED.eclipseNoonPlaneMin, 2);
  });

  it('test_orbit_eclipse_season: about 98 days, solar longitude 42.4 to 138 deg', () => {
    const inSeason = (lon: number) => eclipseMinutesPerOrbit(betaAngleDeg(18, lon)) > 0;
    expect(inSeason(41.5)).toBe(false);
    expect(inSeason(43.5)).toBe(true);
    expect(inSeason(137)).toBe(true);
    expect(inSeason(139)).toBe(false);
    let days = 0;
    for (let d = 0; d < 365; d++) if (inSeason((d * 360) / 365.2422)) days++;
    expect(Math.abs(days - PUBLISHED.eclipseSeasonDays)).toBeLessThanOrEqual(2);
  });

  it('test_orbit_ground_track_shift: 23.88 deg westward per orbit', () => {
    expect(groundTrackShiftDeg()).toBeCloseTo(PUBLISHED.groundTrackShiftDeg, 2);
  });

  it('test_ground_longest_pass: 7.94 min above 10 deg, slant range 1,815 km', () => {
    expect(longestPassMinutes(10)).toBeCloseTo(PUBLISHED.longestPassMin, 2);
    expect(Math.round(slantRangeKm(10))).toBe(PUBLISHED.maxSlantRangeKm);
  });
});

describe('time-stepped propagation agrees with the closed forms', () => {
  it('test_propagation_radius_and_speed: circular orbit at 550 km', () => {
    const orbit = new SunSyncOrbit({ ltanHours: 18, sunLon0Deg: 0 });
    for (const t of [0, 1234, 40000, 86399]) {
      const s = orbit.state(t);
      expect(norm(s.rEci)).toBeCloseTo(REG.earthRadiusKm.value + 550, 6);
      expect(norm(s.vEci)).toBeCloseTo(speedKmS(), 6);
      expect(Math.abs(s.latDeg)).toBeLessThanOrEqual(180 - REG.inclinationDeg.value + 1e-6);
    }
  });

  it('test_propagation_never_eclipsed_at_march_equinox: dawn-dusk orbit', () => {
    const orbit = new SunSyncOrbit({ ltanHours: 18, sunLon0Deg: 0 });
    expect(eclipseIntervals(orbit, 0, DAY_S)).toHaveLength(0);
  });

  it('test_propagation_eclipse_duration_june: stepped shadow test gives 21.61 min per orbit', () => {
    const orbit = new SunSyncOrbit({ ltanHours: 18, sunLon0Deg: 90 });
    const full = eclipseIntervals(orbit, 0, DAY_S).filter((e) => e.start > 0 && e.end < DAY_S);
    expect(full.length).toBeGreaterThanOrEqual(14);
    // Beta drifts by a few hundredths of a degree over the day, hence the looser tolerance.
    for (const e of full) expect((e.end - e.start) / 60).toBeCloseTo(PUBLISHED.eclipseJuneMin, 0);
    expect((full[0].end - full[0].start) / 60).toBeCloseTo(PUBLISHED.eclipseJuneMin, 1);
  });

  it('test_propagation_eclipse_duration_noon_plane: 35.55 min per orbit', () => {
    const orbit = new SunSyncOrbit({ ltanHours: 12, sunLon0Deg: 0 });
    const full = eclipseIntervals(orbit, 0, DAY_S).filter((e) => e.start > 0 && e.end < DAY_S);
    expect((full[0].end - full[0].start) / 60).toBeCloseTo(PUBLISHED.eclipseNoonPlaneMin, 1);
  });

  it('test_propagation_ascending_node_local_time: node crossing is at 18:00 local solar time', () => {
    const orbit = new SunSyncOrbit({ ltanHours: 18, sunLon0Deg: 0 });
    // At t = 0 Greenwich is at local noon and the satellite is at its ascending node, so the
    // sub-satellite longitude must be 90 deg east (6 hours after noon).
    const s = orbit.state(0);
    expect(s.latDeg).toBeCloseTo(0, 6);
    expect(s.lonDeg).toBeCloseTo(90, 6);
  });
});

describe('Node 01 register arithmetic (Twin 7 D-04, Twin 3 quick-look)', () => {
  it('test_power_generation_sunlit: 3.0 m2 array gives 1,126.9 W', () => {
    expect(generationSunlitW()).toBeCloseTo(PUBLISHED.generationSunlitW, 1);
  });

  it('test_power_demand_by_utilisation: matches every published quick-look row', () => {
    for (const row of QUICKLOOK) {
      expect(demandW(row.utilisationPct / 100)).toBeCloseTo(row.demandW, 1);
      const expectedNet = row.sunlit ? generationSunlitW() - row.demandW : -row.demandW;
      expect(row.netPowerW).toBeCloseTo(expectedNet, 1);
    }
  });

  it('test_thermal_pcm_capacity: 160 kJ reference buffer (L05-06)', () => {
    expect(pcmCapacityKj()).toBeCloseTo(160, 6);
  });

  it('test_thermal_radiator_gross_emission: 2.0 m2 at 35 C emits 869.2 W', () => {
    const sigma = 5.670374419e-8;
    const gross = REG.emissivity.value * sigma * REG.nodeRadiatorAreaM2.value * (PUBLISHED.nodeRadiatorRefTempC + 273.15) ** 4;
    expect(gross).toBeCloseTo(PUBLISHED.nodeRadiatorGrossW, 1);
  });
});
