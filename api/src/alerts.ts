// Logs, and the messages the team gets: errors and sales in Slack, reviews by email (service.ts).
// On Cloud Run every line printed here goes to Cloud Logging, in the Google Cloud project of its own environment, so
// staging and production never mix. Errors are also grouped by Error Reporting. How to look: docs/TICKETING.md §8.
import type { Config } from "./config.js";

type Fields = Record<string, unknown>;
const HOUR = 3_600_000;

/** Slack treats &, < and > as markup; escaped, nobody can ping the channel or fake a link through a form field. */
export const slackText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export class Alerts {
  private seen = new Map<string, number>();
  private sent: number[] = [];

  constructor(private config: Pick<Config, "version" | "environment" | "slackTickets" | "slackErrors">,
    private print: (line: string) => void = console.log, private post: typeof fetch = fetch) {}

  info(message: string, fields: Fields = {}) { this.print(JSON.stringify({ severity: "INFO", message, ...fields })); }
  warn(message: string, fields: Fields = {}) { this.print(JSON.stringify({ severity: "WARNING", message, ...fields })); }

  /**
   * Logs an error and tells Slack. Wait for it: Cloud Run gives a request no processor time once it is answered.
   * Slack hears of the same error once an hour, and of 20 errors an hour at most; the log has every one.
   */
  async error(what: string, e: unknown, fields: Fields = {}): Promise<void> {
    const reason = e instanceof Error ? e.message : String(e);
    const stack = e instanceof Error ? e.stack : undefined;
    this.print(JSON.stringify({
      severity: "ERROR", message: `${what}: ${reason}`, ...(stack ? { stack_trace: stack } : {}),
      // makes Error Reporting pick the line up, with or without a stack
      "@type": "type.googleapis.com/google.devtools.clouderrorreporting.v1beta1.ReportedErrorEvent",
      serviceContext: { service: fields.source === "website" ? "website" : "tickets-api", version: typeof fields.siteVersion === "string" ? fields.siteVersion : this.config.version },
      ...fields,
    }));
    const t = Date.now(), key = what + reason.replace(/\d+/g, "#").slice(0, 200);
    this.sent = this.sent.filter(x => t - x < HOUR);
    if (t - (this.seen.get(key) ?? 0) < HOUR || this.sent.length >= 20) return;
    if (this.seen.size > 1000) this.seen.clear();
    this.seen.set(key, t); this.sent.push(t);
    const project = process.env.GOOGLE_CLOUD_PROJECT;
    await this.slack(this.config.slackErrors, `:rotating_light: *${slackText(what)}*\n${slackText(reason.slice(0, 500))}` +
      (project ? `\n<https://console.cloud.google.com/errors?project=${project}|Open Error Reporting>` : ""));
  }

  /** Tells the tickets channel about a sale or an application. `text` is already escaped. */
  async tickets(text: string): Promise<void> { await this.slack(this.config.slackTickets, text); }

  /** Never throws: a Slack problem must not stop a sale. Not configured: nothing is sent. */
  private async slack(url: string, text: string) {
    if (!url) return;
    const label = this.config.environment === "production" ? "" : `[${this.config.environment}] `;
    try {
      const r = await this.post(url, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: label + text, unfurl_links: false }), signal: AbortSignal.timeout(5000) });
      if (!r.ok) this.warn(`Slack refused a message: ${r.status}`);
    } catch (e) {
      this.warn(`Slack message not sent: ${(e as Error).message}`);
    }
  }
}
