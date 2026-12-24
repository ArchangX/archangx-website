// Settings from environment variables. On Cloud Run they are set by the deploy workflow; secrets come from
// Secret Manager. Locally, copy .env.example to .env (never commit it).
export interface Config {
  port: number;
  /** The public site, used for links in emails and Stripe's return URLs. */
  siteUrl: string;
  /** Origins allowed to call the API from a browser (only needed when the site and API are on different hosts). */
  corsOrigins: string[];
  store: "firestore" | "memory";
  firestoreDatabase: string;
  stripeSecretKey: string;
  stripeWebhookSecret: string;
  /** Stripe Tax Rate ids per city, e.g. {"toronto":["txr_..."],"montreal":["txr_...","txr_..."]}. */
  stripeTaxRates: Record<string, string[]>;
  /** Use Stripe Tax instead of fixed rates. */
  stripeAutomaticTax: boolean;
  /** "gmail" sends through the Gmail API as mailFrom; "log" prints emails (local runs and tests). */
  emailMode: "gmail" | "log";
  /** If set, only these addresses (or "@domain") are emailed; the rest are only logged. For staging. */
  emailAllowlist: string[];
  mailFrom: string;
  /** The mailbox that sends, when mailFrom is only an alias of it. Google signs in as a mailbox, never as an alias. */
  mailUser: string;
  mailFromName: string;
  replyTo: string;
  /** The Cloud Run service account; signs the Gmail domain-wide delegation token. */
  serviceAccountEmail: string;
  /** Staff Google Sheet that receives a row for every change (optional). */
  sheetId: string;
  /** Who may use /api/admin: these emails, or anyone at adminDomain, signed in with Google via Firebase Auth. */
  adminEmails: string[];
  adminDomain: string;
  /** Cloud Scheduler calls /api/tasks/* with an OIDC token for this audience and service account. */
  tasksAudience: string;
  tasksServiceAccount: string;
  /** The deployed code (tools/version.sh); "dev" locally. */
  version: string;
  /** "staging" or "production": marks Slack messages and alert emails that are only tests. */
  environment: string;
  /** Who is emailed when an application or a reduced price needs a review. Empty: nobody. */
  reviewEmail: string;
  /** Slack incoming webhooks (secrets), one per channel: sales and applications, and errors. Empty: not sent. */
  slackTickets: string;
  slackErrors: string;
  /** Staging: pretend it is this date (YYYY-MM-DD), to test what is sold later. Ignored unless the Stripe key is a test key. */
  testNow: string;
  /**
   * Local demo only (STORE=memory and no Stripe key): a fake Stripe checkout page, an optional pretend date (NOW) and a
   * staff token (DEV_ADMIN_TOKEN) instead of Google sign-in. Never on in production: Cloud Run always uses Firestore.
   */
  dev: { on: boolean; now: string; adminToken: string; apiUrl: string };
}

const list = (v: string | undefined) => (v ?? "").split(",").map(s => s.trim()).filter(Boolean);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: Number(env.PORT ?? 8080),
    siteUrl: (env.SITE_URL ?? "https://www.archangx.com").replace(/\/$/, ""),
    corsOrigins: list(env.CORS_ORIGINS),
    store: env.STORE === "memory" ? "memory" : "firestore",
    firestoreDatabase: env.FIRESTORE_DATABASE ?? "(default)",
    stripeSecretKey: env.STRIPE_SECRET_KEY ?? "",
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET ?? "",
    stripeTaxRates: env.STRIPE_TAX_RATES ? JSON.parse(env.STRIPE_TAX_RATES) : {},
    stripeAutomaticTax: env.STRIPE_AUTOMATIC_TAX === "true",
    emailMode: env.EMAIL_MODE === "gmail" ? "gmail" : "log",
    emailAllowlist: list(env.EMAIL_ALLOWLIST).map(e => e.toLowerCase()),
    mailFrom: env.MAIL_FROM || "tickets@archangx.com",
    mailUser: env.MAIL_USER || env.MAIL_FROM || "tickets@archangx.com",
    mailFromName: env.MAIL_FROM_NAME ?? "ArchangX Tickets",
    replyTo: env.MAIL_REPLY_TO ?? "contact@archangx.com",
    serviceAccountEmail: env.SERVICE_ACCOUNT_EMAIL ?? "",
    sheetId: env.SHEET_ID ?? "",
    adminEmails: list(env.ADMIN_EMAILS).map(e => e.toLowerCase()),
    adminDomain: (env.ADMIN_DOMAIN ?? "archangx.com").toLowerCase(),
    tasksAudience: env.TASKS_AUDIENCE ?? "",
    tasksServiceAccount: env.TASKS_SERVICE_ACCOUNT ?? "",
    version: env.APP_VERSION || "dev",
    environment: env.ENVIRONMENT || "local",
    reviewEmail: env.REVIEW_EMAIL ?? "contact@archangx.com",
    slackTickets: env.SLACK_TICKETS_WEBHOOK ?? "",
    slackErrors: env.SLACK_ERRORS_WEBHOOK ?? "",
    testNow: /^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY ?? "") ? env.TEST_NOW ?? "" : "",
    dev: (() => {
      const on = env.STORE === "memory" && !env.STRIPE_SECRET_KEY;
      return { on, now: on ? env.NOW ?? "" : "", adminToken: on ? env.DEV_ADMIN_TOKEN ?? "" : "",
        apiUrl: (env.API_URL ?? `http://localhost:${env.PORT ?? 8080}`).replace(/\/$/, "") };
    })(),
  };
}
