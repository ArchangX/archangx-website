// The French names of what tiers.json says in English, for the emails and calendar files; the website uses them too
// (web/src/i18n/format.ts). tiers.json itself stays in English.
import { cities, type CityId, type DayId, type PassId } from "./tiers.js";

export type Lang = "en" | "fr";

const N = "\u00a0";
/** The no-break spaces of Canadian French in a short text: before : » % $ and after «. */
export const spaced = (s: string) => s.replace(/ ([:»%$])/g, N + "$1").replace(/« /g, "«" + N);

export const EVENT_FR = "Sommet Metatron 2027";
const PASS: Record<PassId, string> = { discovery: "Découverte", explorer: "Explorateur", pioneer: "Pionnier" };
export const passNameFr = (pass: PassId) => `Laissez-passer ${PASS[pass]}`;
export const DAYS_FR: Record<DayId, string> = {
  conference: "Jour 1 : conférence", hackathon: "Jour 2 : hackathon sur place", workshops: "Jour 2 : ateliers",
  "conference-online": "Jour 1 : conférence en ligne", "hackathon-online": "Jour 2 : hackathon en ligne",
};

export const MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const nth = (d: number) => (d === 1 ? "1er" : String(d));
/** "31 mars", from 2027-03-31 */
export const dayFr = (iso: string) => `${nth(Number(iso.slice(8, 10)))} ${MONTHS_FR[Number(iso.slice(5, 7)) - 1]}`;
/** "21 et 22 juin 2027". Both days are in the same month. */
export const datesFr = (id: CityId, year = true) =>
  `${nth(Number(cities[id].start.slice(8, 10)))} et ${dayFr(cities[id].end)}${year ? ` ${cities[id].end.slice(0, 4)}` : ""}`;
export const venueFr = (id: CityId) => (cities[id].venueName ? cities[id].venue : `${cities[id].name} (lieu à confirmer)`);
