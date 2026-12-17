import type { GroundStation } from './orbit';

/**
 * Three illustrative Canadian ground-station sites (Twin 3, finding F-06; Twin 7 open decision 7).
 * They are NOT a contracted ground network. Coordinates are approximate public site locations;
 * Inuvik matches the engine's `orbit.py`. Status: PLACEHOLDER.
 */
export const STATIONS: GroundStation[] = [
  { id: 'inuvik', name: 'Inuvik', latDeg: 68.36, lonDeg: -133.72 },
  { id: 'prince-albert', name: 'Prince Albert', latDeg: 53.21, lonDeg: -105.93 },
  { id: 'gatineau', name: 'Gatineau', latDeg: 45.58, lonDeg: -75.81 },
];

export const stationById = (id: string): GroundStation | undefined => STATIONS.find((s) => s.id === id);
