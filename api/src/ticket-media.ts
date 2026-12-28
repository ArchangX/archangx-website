// What goes with a ticket: the QR code (holds only the check-in code) and the calendar file.
import QRCode from "qrcode";
import { cities, event } from "./tiers.js";
import { cityOf, eventName, passOf, venueOf } from "./email/templates.js";
import type { Ticket } from "./types.js";

export const qrText = (t: Ticket) => `${event.code}:${t.checkinCode}`;

export function qrPng(t: Ticket): Promise<Buffer> {
  return QRCode.toBuffer(qrText(t), { type: "png", width: 360, margin: 2, errorCorrectionLevel: "M" });
}

/** The same QR as an SVG string, for printing on badges. */
export function qrSvg(t: Pick<Ticket, "checkinCode">): Promise<string> {
  return QRCode.toString(`${event.code}:${t.checkinCode}`, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
}

const icsDate = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Folds lines longer than 75 octets, as RFC 5545 requires. */
function fold(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch, "utf8") > (out.length ? 74 : 75)) { out.push(cur); cur = ""; }
    cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function ics(t: Ticket, manageUrl: string): string {
  const city = cities[t.city as keyof typeof cities];
  const fr = t.lang === "fr";
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//ArchAngX//Tickets//${fr ? "FR" : "EN"}`, "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${t.id}@archangx.com`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(city.start)}`,
    `DTEND:${icsDate(city.end)}`,
    `SUMMARY:${icsText(`${eventName(t.lang)}, ${cityOf(t).name}`)}`,
    `LOCATION:${icsText(venueOf(t, t.lang))}`,
    `DESCRIPTION:${icsText(`${passOf(t.tierId, t.lang)} ${t.number}. ${fr ? "Votre billet\u00a0:" : "Your ticket:"} ${manageUrl}`)}`,
    `URL:${manageUrl}`,
    "END:VEVENT", "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
