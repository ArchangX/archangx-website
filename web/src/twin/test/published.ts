/**
 * Results PUBLISHED by the twin engine's single-satellite mode, copied verbatim from Confluence
 * "Twin 3. Validation and results" (section "Single-satellite results: METATRON-SDC-01",
 * 28 Nov 2026). Nothing in this file is computed or estimated here.
 *
 * All of it is simulated and labelled ILLUSTRATIVE by the source: placeholder parameters are read
 * (59 of 98 with the Node 01 layer). Runs cover three orbits unless stated; rule-based controller.
 *
 * When the engine's scenario bundles (bundle v1: scenario.json, telemetry.json, orbit.json,
 * timeline.json, summary.json, events.jsonl) are available to this repository, they replace this
 * file: the bundles carry the full time series these rows summarise.
 */

export const PUBLISHED_SOURCE = 'Twin 3. Validation and results (Confluence, 28 Nov 2026)';

export type OrbitCase = 'dawn-dusk-equinox' | 'dawn-dusk-june' | 'noon-plane';

export interface PublishedScenario {
  id: string;
  title: string;
  orbitCase: OrbitCase;
  eclipseMinPerOrbit: number;
  groundContacts: number;
  lowestSocPct: number;
  burstsOnTime: [number, number];
  peakBufferMeltPct: number;
  highestDieTempC: number;
  alertDelayP90Min: number;
  note?: string;
}

export const SCENARIOS: PublishedScenario[] = [
  { id: 'S01', title: 'Nominal (March equinox)', orbitCase: 'dawn-dusk-equinox', eclipseMinPerOrbit: 0, groundContacts: 5, lowestSocPct: 80.2, burstsOnTime: [9, 9], peakBufferMeltPct: 85.3, highestDieTempC: 57.0, alertDelayP90Min: 37.5 },
  { id: 'S03', title: 'Fire season: a burst in every pass, June solstice', orbitCase: 'dawn-dusk-june', eclipseMinPerOrbit: 21.61, groundContacts: 5, lowestSocPct: 76.0, burstsOnTime: [11, 18], peakBufferMeltPct: 70.5, highestDieTempC: 57.0, alertDelayP90Min: 37.5 },
  { id: 'S05', title: 'Compute bursts (Paper B reference workload), eclipse season', orbitCase: 'dawn-dusk-june', eclipseMinPerOrbit: 21.61, groundContacts: 5, lowestSocPct: 80.2, burstsOnTime: [9, 9], peakBufferMeltPct: 85.3, highestDieTempC: 57.0, alertDelayP90Min: 37.5 },
  { id: 'S06', title: 'Eclipse season, no bursts', orbitCase: 'dawn-dusk-june', eclipseMinPerOrbit: 21.61, groundContacts: 5, lowestSocPct: 80.2, burstsOnTime: [0, 0], peakBufferMeltPct: 0.0, highestDieTempC: 29.0, alertDelayP90Min: 37.5 },
  { id: 'S07', title: 'Low battery at the start of an eclipse season', orbitCase: 'dawn-dusk-june', eclipseMinPerOrbit: 21.61, groundContacts: 5, lowestSocPct: 45.2, burstsOnTime: [11, 18], peakBufferMeltPct: 70.5, highestDieTempC: 57.0, alertDelayP90Min: 37.5 },
  { id: 'S08', title: 'Thermal overload: hot start, buffer half melted', orbitCase: 'dawn-dusk-june', eclipseMinPerOrbit: 21.61, groundContacts: 5, lowestSocPct: 77.5, burstsOnTime: [9, 18], peakBufferMeltPct: 100.0, highestDieTempC: 58.7, alertDelayP90Min: 37.5 },
  { id: 'S09', title: 'Cold-plate radiator loses 35 % of its area', orbitCase: 'dawn-dusk-june', eclipseMinPerOrbit: 21.61, groundContacts: 5, lowestSocPct: 80.2, burstsOnTime: [1, 18], peakBufferMeltPct: 34.2, highestDieTempC: 57.0, alertDelayP90Min: 37.5 },
  { id: 'S10', title: 'Ground outage for one orbit, then recovery', orbitCase: 'dawn-dusk-equinox', eclipseMinPerOrbit: 0, groundContacts: 5, lowestSocPct: 80.2, burstsOnTime: [9, 9], peakBufferMeltPct: 85.3, highestDieTempC: 57.0, alertDelayP90Min: 122.2 },
  { id: 'S11', title: 'Radiation-induced resets force retries', orbitCase: 'dawn-dusk-equinox', eclipseMinPerOrbit: 0, groundContacts: 5, lowestSocPct: 80.2, burstsOnTime: [10, 18], peakBufferMeltPct: 85.9, highestDieTempC: 57.0, alertDelayP90Min: 81.0 },
  { id: 'S13', title: 'Accelerator unavailable for one orbit', orbitCase: 'dawn-dusk-equinox', eclipseMinPerOrbit: 0, groundContacts: 5, lowestSocPct: 80.2, burstsOnTime: [6, 9], peakBufferMeltPct: 85.3, highestDieTempC: 57.0, alertDelayP90Min: 37.5 },
  { id: 'S18', title: 'End of life: battery at 70 % capacity, arrays five years old', orbitCase: 'dawn-dusk-june', eclipseMinPerOrbit: 21.61, groundContacts: 5, lowestSocPct: 65.8, burstsOnTime: [11, 18], peakBufferMeltPct: 70.5, highestDieTempC: 57.0, alertDelayP90Min: 37.5 },
  { id: 'S19', title: 'Combined stress: noon-plane orbit, a burst in every pass, one-orbit outage', orbitCase: 'noon-plane', eclipseMinPerOrbit: 35.55, groundContacts: 4, lowestSocPct: 64.8, burstsOnTime: [11, 18], peakBufferMeltPct: 68.1, highestDieTempC: 57.0, alertDelayP90Min: 107.3 },
  { id: 'D01', title: 'One day (15.08 orbits) of synthetic alert products', orbitCase: 'dawn-dusk-equinox', eclipseMinPerOrbit: 0, groundContacts: 18, lowestSocPct: 80.2, burstsOnTime: [0, 0], peakBufferMeltPct: 0.0, highestDieTempC: 29.0, alertDelayP90Min: 187.4, note: '53 of 56 alerts delivered within the day' },
];

export interface QuickLookRow {
  utilisationPct: number;
  sunlit: boolean;
  demandW: number;
  netPowerW: number;
  radiatorC: number;
  coldPlateC: number;
  dieC: number;
  minutesToReserve: number | null;
  status: string;
}

/**
 * Quick-look steady-state balance for Node 01: 3.0 m2 array, 2.0 m2 node radiator, starting from
 * 80 % state of charge, no heater. Generation in sunlight is 1,126.9 W.
 */
export const QUICKLOOK: QuickLookRow[] = [
  { utilisationPct: 0, sunlit: true, demandW: 200.0, netPowerW: 926.9, radiatorC: -37.0, coldPlateC: -34.0, dieC: -32.5, minutesToReserve: null, status: 'Cold plate below the heater setpoint' },
  { utilisationPct: 0, sunlit: false, demandW: 200.0, netPowerW: -200.0, radiatorC: -47.4, coldPlateC: -44.4, dieC: -42.9, minutesToReserve: 68.4, status: 'Battery drain in eclipse; cold plate below the heater setpoint' },
  { utilisationPct: 25, sunlit: true, demandW: 292.5, netPowerW: 834.4, radiatorC: -20.5, coldPlateC: -8.3, dieC: -2.2, minutesToReserve: null, status: 'Cold plate below the heater setpoint' },
  { utilisationPct: 25, sunlit: false, demandW: 292.5, netPowerW: -292.5, radiatorC: -28.0, coldPlateC: -15.8, dieC: -9.7, minutesToReserve: 46.8, status: 'Battery drain in eclipse; cold plate below the heater setpoint' },
  { utilisationPct: 65, sunlit: true, demandW: 440.5, netPowerW: 686.4, radiatorC: 0.5, coldPlateC: 27.5, dieC: 41.1, minutesToReserve: null, status: 'Nominal' },
  { utilisationPct: 65, sunlit: false, demandW: 440.5, netPowerW: -440.5, radiatorC: -4.3, coldPlateC: 22.8, dieC: 36.3, minutesToReserve: 31.1, status: 'Battery drain in eclipse' },
  { utilisationPct: 100, sunlit: true, demandW: 570.0, netPowerW: 556.9, radiatorC: 15.6, coldPlateC: 55.6, dieC: 75.6, minutesToReserve: null, status: 'Thermal throttle warning' },
  { utilisationPct: 100, sunlit: false, demandW: 570.0, netPowerW: -570.0, radiatorC: 12.3, coldPlateC: 52.3, dieC: 72.3, minutesToReserve: 24.0, status: 'Thermal throttle warning; battery drain in eclipse' },
];

export const UTILISATION_STEPS = [0, 25, 65, 100] as const;
export type UtilisationPct = (typeof UTILISATION_STEPS)[number];

export function quickLook(utilisationPct: number, sunlit: boolean): QuickLookRow {
  const row = QUICKLOOK.find((r) => r.utilisationPct === utilisationPct && r.sunlit === sunlit);
  if (!row) throw new Error(`No published quick-look row for ${utilisationPct} % / sunlit=${sunlit}`);
  return row;
}

/** Published figures quoted in captions and panels. */
export const PUBLISHED = {
  generationSunlitW: 1126.9,
  nodeRadiatorGrossW: 869.2,
  nodeRadiatorNetSunlitW: 789.2,
  nodeRadiatorRefTempC: 35,
  periodS: 5730.1,
  speedKmS: 7.589,
  nodeDriftDegPerDay: 0.98662,
  betaMarchDeg: 82.41,
  betaJuneDeg: 58.97,
  betaDecemberDeg: 74.15,
  eclipseJuneMin: 21.61,
  eclipseNoonPlaneMin: 35.55,
  eclipseSeasonDays: 98,
  groundTrackShiftDeg: 23.88,
  longestPassMin: 7.94,
  maxSlantRangeKm: 1815,
  day: {
    passes: { inuvik: 10, 'prince-albert': 4, gatineau: 4 } as Record<string, number>,
    minutes: { inuvik: 56.3, 'prince-albert': 27.2, gatineau: 26.2 } as Record<string, number>,
    totalPasses: 18,
    totalMinutes: 94.7,
    longestGapMin: 394.8,
    medianGapMin: 86.0,
    alertsCreated: 56,
    alertsDelivered: 53,
    alertDelayMedianMin: 46.0,
    alertDelayP90Min: 187.4,
    alertDelayMaxMin: 382.3,
  },
  parameters: { total: 98, placeholders: 59 },
} as const;
