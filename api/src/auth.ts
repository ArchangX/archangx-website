// Who may call the staff and scheduled endpoints.
//  - Staff: a Firebase Auth ID token (Google sign-in) whose verified email is in ADMIN_EMAILS or at ADMIN_DOMAIN.
//  - Cloud Scheduler: a Google-signed OIDC token for TASKS_AUDIENCE, from TASKS_SERVICE_ACCOUNT.
import { getAuth } from "firebase-admin/auth";
import { OAuth2Client } from "google-auth-library";
import type { Config } from "./config.js";

export interface Verifier {
  /** The staff member's email, or null if the token is missing or not allowed. */
  staff(authorization: string | undefined): Promise<string | null>;
  /** True if the request comes from our Cloud Scheduler job. */
  scheduler(authorization: string | undefined): Promise<boolean>;
}

const bearer = (h: string | undefined) => (h?.startsWith("Bearer ") ? h.slice(7) : "");

export function allowedStaff(config: Config, email: string | undefined, verified: boolean | undefined): boolean {
  if (!email || !verified) return false;
  const e = email.toLowerCase();
  return config.adminEmails.includes(e) || (!!config.adminDomain && e.endsWith("@" + config.adminDomain));
}

export function googleVerifier(config: Config): Verifier {
  const oauth = new OAuth2Client();
  return {
    async staff(h) {
      const token = bearer(h);
      if (!token) return null;
      try {
        const d = await getAuth().verifyIdToken(token, true);
        return allowedStaff(config, d.email, d.email_verified) ? d.email!.toLowerCase() : null;
      } catch {
        return null;
      }
    },
    async scheduler(h) {
      const token = bearer(h);
      if (!token || !config.tasksAudience) return false;
      try {
        const ticket = await oauth.verifyIdToken({ idToken: token, audience: config.tasksAudience });
        const p = ticket.getPayload();
        return !!p?.email_verified && p.email === config.tasksServiceAccount;
      } catch {
        return false;
      }
    },
  };
}
