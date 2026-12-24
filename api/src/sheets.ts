// Appends a row to the staff Google Sheet for every sale, registration and status change, so the team can follow
// along without the admin page. The sheet is shared (Editor) with the Cloud Run service account; its first tab is
// named "Log". Optional: with no SHEET_ID nothing is written. Failures are logged, never block a sale.
import { GoogleAuth } from "google-auth-library";
import type { Alerts } from "./alerts.js";
import type { Config } from "./config.js";
import { getTier } from "./tiers.js";
import type { Order, Ticket } from "./types.js";

export interface SheetLog { log(action: string, t: Ticket, order?: Order | null): Promise<void> }

export const HEADER = ["Time", "Action", "Ticket", "Status", "Tier", "City", "Name", "Email", "Organization", "Role",
  "Days", "Amount paid", "Order", "Promo code", "Source", "Badge"];

export function row(action: string, t: Ticket, order?: Order | null): (string | number)[] {
  return [new Date().toISOString(), action, t.number, t.status, getTier(t.tierId)?.name ?? t.tierId, t.city,
    t.attendee.name, t.attendee.email, t.attendee.organization, t.attendee.role, (t.attendee.days ?? []).join("; "),
    t.amountPaid / 100, t.orderId ?? "", order?.promotionCode ?? "", t.source, t.badgeKind ?? "attendee"];
}

export function makeSheetLog(config: Config, alerts: Alerts): SheetLog {
  if (!config.sheetId) return { async log() {} };
  const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
  return {
    async log(action, t, order) {
      try {
        const client = await auth.getClient();
        await client.request({
          url: `https://sheets.googleapis.com/v4/spreadsheets/${config.sheetId}/values/Log!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
          method: "POST",
          data: { values: [row(action, t, order)] },
        });
      } catch (e) {
        await alerts.error("The staff Sheet was not updated", e, { ticket: t.number });
      }
    },
  };
}
