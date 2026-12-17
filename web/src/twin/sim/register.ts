/**
 * Parameters used by the exhibition app.
 *
 * Rule (XDT-01, master prompt v2 rule 1): no magic numbers. Every physical value shown or used
 * lives here with unit, status and source. Values with status PAPER / STANDARD are copied from
 * the engine's register (`twin/config/parameter_register.yaml` in Seraphim-SDC). Values the
 * engine's single-satellite layer defines but which were not available to this repository are
 * marked PLACEHOLDER and explained.
 *
 * Any PLACEHOLDER read makes the output ILLUSTRATIVE, which is why the status bar always says so.
 */

export type ParamStatus = 'PAPER' | 'STANDARD' | 'DERIVED' | 'PLACEHOLDER' | 'PUBLISHED';

export interface Param<T = number> {
  value: T;
  unit: string;
  status: ParamStatus;
  source: string;
}

const p = <T>(value: T, unit: string, status: ParamStatus, source: string): Param<T> => ({
  value,
  unit,
  status,
  source,
});

export const REG = {
  // --- Environment (engine register, STANDARD) ---
  earthRadiusKm: p(6371.0, 'km', 'STANDARD', 'register env.earth_radius_km (mean radius)'),
  muKm3S2: p(398600.4418, 'km3/s2', 'STANDARD', 'register env.mu_km3_s2 (WGS-84)'),
  j2: p(1.08263e-3, '-', 'STANDARD', 'register env.j2 (WGS-84)'),
  earthRateRadS: p(7.2921159e-5, 'rad/s', 'STANDARD', 'register env.earth_rate_rad_s (WGS-84)'),
  solarConstantWm2: p(1361.0, 'W/m2', 'STANDARD', 'register env.solar_constant_wm2 (TSI)'),
  obliquityDeg: p(23.44, 'deg', 'STANDARD', 'mean obliquity of the ecliptic; reproduces Twin 3 beta angles'),
  tropicalYearDays: p(365.2422, 'd', 'STANDARD', 'engine orbit.py sun model'),

  // --- Orbit (engine register, PAPER) ---
  altitudeKm: p(550, 'km', 'PAPER', 'register orbit.altitude_km (Master v6 s4.1; Paper I sIII)'),
  inclinationDeg: p(97.59, 'deg', 'PAPER', 'register orbit.inclination_deg (Paper I sIII)'),
  ltanHours: p(18, 'h', 'PLACEHOLDER', 'Twin 7 open decision 2: ascending node at 18:00 or 06:00'),
  argLatAtEpochDeg: p(0, 'deg', 'PLACEHOLDER', 'satellite phase at epoch is not published; ascending node assumed'),

  // --- Ground segment ---
  minElevationDeg: p(10, 'deg', 'PAPER', 'register ground.min_elevation_deg (Paper I sIV)'),
  kaDownlinkGbps: p(1.5, 'Gb/s', 'PAPER', 'register ground.ka_downlink_gbps (Paper I sIV-A)'),
  alertsPerDay: p(56, '1/d', 'PLACEHOLDER', 'Twin 3 scenario D01: 56 synthetic alerts spread evenly over one day'),

  // --- Node 01 exhibition layer (Twin 7 / master prompt v2 s8) ---
  arrayAreaM2: p(3.0, 'm2', 'PLACEHOLDER', 'METATRON-SDC-01 layer (master prompt v2 s8)'),
  nodeRadiatorAreaM2: p(2.0, 'm2', 'PLACEHOLDER', 'METATRON-SDC-01 layer (master prompt v2 s8)'),
  coldPlateRadiatorAreaM2: p(0.28, 'm2', 'DERIVED', 'Twin 7 D-05: accelerator cold-plate radiator sized for 100 W average'),
  cellEfficiency: p(0.30, '-', 'PAPER', 'register power.cell_efficiency (Paper B Table 4)'),
  arrayToBusDerate: p(0.92, '-', 'PAPER', 'register power.array_to_bus_derate (Paper B Table 4)'),
  batteryCapacityWh: p(600, 'Wh', 'PAPER', 'register battery.capacity_wh (Paper B Table 4)'),
  socHardMin: p(0.30, 'frac', 'PAPER', 'register battery.soc_hard_min (Paper B Table 4)'),
  socOperatingReserve: p(0.10, 'frac', 'PAPER', 'register battery.soc_operating_reserve (Paper B Table 4)'),
  socInitial: p(0.80, 'frac', 'PLACEHOLDER', 'METATRON-SDC-01 layer (master prompt v2 s8)'),
  housekeepingW: p(60, 'W', 'PAPER', 'register load.housekeeping_w (Paper B Table 4)'),
  terminalsW: p(70, 'W', 'PAPER', 'register load.terminals_w (Paper B Table 4)'),
  storageW: p(40, 'W', 'PAPER', 'register load.storage_w (Paper B Table 4)'),
  accelIdleW: p(30, 'W', 'PAPER', 'register accel.idle_w (Paper B Table 4)'),
  accelBurstW: p(400, 'W', 'PAPER', 'register accel.burst_w (Paper B Table 4)'),
  accelBurstS: p(300, 's', 'PAPER', 'register accel.burst_s (Paper B Table 4)'),
  pcmMassKg: p(0.8, 'kg', 'PAPER', 'register thermal.pcm_mass_kg (Paper B Table 4)'),
  pcmLatentKjKg: p(200, 'kJ/kg', 'PAPER', 'register thermal.pcm_latent_kj_kg (Master s5.7)'),
  emissivity: p(0.85, '-', 'PLACEHOLDER', 'register thermal.emissivity'),
  tSoftK: p(343.15, 'K', 'PLACEHOLDER', 'register thermal.t_soft_k (soft junction threshold)'),
  tHardK: p(358.15, 'K', 'PLACEHOLDER', 'register thermal.t_hard_k (hard junction limit)'),
  heaterSetpointK: p(283.15, 'K', 'PLACEHOLDER', 'register thermal.heater_setpoint_k'),
} as const;

/** Generation in full sun for Node 01: area x solar constant x cell efficiency x derate. */
export function generationSunlitW(): number {
  return (
    REG.arrayAreaM2.value *
    REG.solarConstantWm2.value *
    REG.cellEfficiency.value *
    REG.arrayToBusDerate.value
  );
}

/** Protected (always-on) load: housekeeping + terminals + storage. */
export function protectedLoadW(): number {
  return REG.housekeepingW.value + REG.terminalsW.value + REG.storageW.value;
}

/** Bus demand at an accelerator utilisation u in [0, 1]. */
export function demandW(utilisation: number): number {
  const accel = REG.accelIdleW.value + utilisation * (REG.accelBurstW.value - REG.accelIdleW.value);
  return protectedLoadW() + accel;
}

/** Accelerator electrical power (all deposited as heat, register heat_deposition_fraction = 1). */
export function accelPowerW(utilisation: number): number {
  return REG.accelIdleW.value + utilisation * (REG.accelBurstW.value - REG.accelIdleW.value);
}

/** Latent capacity of the phase-change buffer in kJ. */
export function pcmCapacityKj(): number {
  return REG.pcmMassKg.value * REG.pcmLatentKjKg.value;
}
