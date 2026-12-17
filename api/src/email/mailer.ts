// Sends email through the Gmail API as tickets@archangx.com (Google Workspace), with no stored key:
// the Cloud Run service account signs a domain-wide-delegation token through the IAM Credentials API.
// Setup (Workspace admin, one time): docs/TICKETING.md, "Email".
import { GoogleAuth } from "google-auth-library";
import type { Config } from "../config.js";
import { address, buildMime, type Message } from "./mime.js";

export interface Mailer {
  send(m: Omit<Message, "from" | "replyTo">): Promise<void>;
}

/** Prints emails instead of sending them (local runs). Tests read `sent`. */
export class LogMailer implements Mailer {
  sent: Omit<Message, "from" | "replyTo">[] = [];
  constructor(private quiet = false) {}
  async send(m: Omit<Message, "from" | "replyTo">) {
    this.sent.push(m);
    if (!this.quiet) console.log(`[email] to ${m.to.join(", ")}${m.cc?.length ? ` cc ${m.cc.join(", ")}` : ""}: ${m.subject}\n${m.text}\n`);
  }
}

export class GmailMailer implements Mailer {
  private auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
  private token: { value: string; until: number } | null = null;

  constructor(private config: Config) {
    if (!config.serviceAccountEmail) throw new Error("SERVICE_ACCOUNT_EMAIL is required for EMAIL_MODE=gmail");
  }

  private async accessToken(): Promise<string> {
    if (this.token && Date.now() < this.token.until) return this.token.value;
    const sa = this.config.serviceAccountEmail;
    const iat = Math.floor(Date.now() / 1000);
    const client = await this.auth.getClient();
    // 1. the service account signs a JWT that asks to act as the sending mailbox (domain-wide delegation)
    const signed = await client.request<{ signedJwt: string }>({
      url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(sa)}:signJwt`,
      method: "POST",
      data: { payload: JSON.stringify({
        iss: sa, sub: this.config.mailUser, scope: "https://www.googleapis.com/auth/gmail.send",
        aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600,
      }) },
    });
    // 2. Google exchanges it for an access token for that mailbox
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signed.data.signedJwt }),
    });
    const j = await res.json() as { access_token?: string; expires_in?: number; error_description?: string };
    if (!res.ok || !j.access_token) throw new Error(`Gmail token: ${j.error_description ?? res.status}`);
    this.token = { value: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 300) * 1000 };
    return j.access_token;
  }

  async send(m: Omit<Message, "from" | "replyTo">) {
    const raw = buildMime({ ...m, from: address(this.config.mailFromName, this.config.mailFrom), replyTo: this.config.replyTo });
    const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${await this.accessToken()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: Buffer.from(raw, "utf8").toString("base64url") }),
    });
    if (!res.ok) throw new Error(`Gmail send ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
}

/** Staging: marks subjects "[TEST]" and emails only the allowed addresses ("*" allows everyone); the rest are logged. */
export class AllowlistMailer implements Mailer {
  constructor(private real: Mailer, private other: Mailer, private allowed: string[]) {}
  private ok = (email: string) => this.allowed.some(a => a === "*" || (a.startsWith("@") ? email.toLowerCase().endsWith(a) : email.toLowerCase() === a));
  async send(m: Omit<Message, "from" | "replyTo">) {
    const to = m.to.filter(this.ok), cc = m.cc?.filter(this.ok);
    if (to.length) await this.real.send({ ...m, to, cc: cc?.length ? cc : undefined, subject: `[TEST] ${m.subject}` });
    else await this.other.send(m);
  }
}

export function makeMailer(config: Config): Mailer {
  if (config.emailMode !== "gmail") return new LogMailer();
  const gmail = new GmailMailer(config);
  return config.emailAllowlist.length ? new AllowlistMailer(gmail, new LogMailer(), config.emailAllowlist) : gmail;
}
