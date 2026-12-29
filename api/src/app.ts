// HTTP routes. Every path starts with /api, so Firebase Hosting can send /api/** to this Cloud Run service and the
// site and API share one origin (no CORS). CORS_ORIGINS is only needed when they are on different hosts.
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { routePath } from "hono/route";
import type { Alerts } from "./alerts.js";
import type { Verifier } from "./auth.js";
import type { Config } from "./config.js";
import { HttpError, type TicketService } from "./service.js";

/** Small fixed-window limit per client IP for the public write endpoints. */
function limiter(max: number, ms = 60_000) {
  const hits = new Map<string, { n: number; until: number }>();
  return (ip: string) => {
    const t = Date.now();
    const h = hits.get(ip);
    if (!h || t > h.until) { hits.set(ip, { n: 1, until: t + ms }); if (hits.size > 10_000) hits.clear(); return true; }
    return ++h.n <= max;
  };
}

const clientIp = (c: Context) => (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim() || "local";

export function createApp(service: TicketService, verifier: Verifier, config: Config, alerts: Alerts) {
  const app = new Hono();
  const allow = limiter(20), allowReport = limiter(10);
  // messages share the mailbox's daily limit with the tickets, so a flood of them must stop early
  const allowMessage = limiter(5), allowMessages = limiter(60, 3_600_000);

  if (config.corsOrigins.length) {
    app.use("/api/*", cors({ origin: config.corsOrigins, allowHeaders: ["Content-Type", "Authorization"], allowMethods: ["GET", "POST", "PUT"] }));
  }
  app.use("/api/*", async (c, next) => {
    await next();
    if (!c.res.headers.has("Cache-Control")) c.res.headers.set("Cache-Control", "no-store");
    c.res.headers.set("X-Content-Type-Options", "nosniff");
  });

  app.onError(async (err, c) => {
    // the route's pattern, not the address: /api/ticket/:token would put a ticket's secret link in the log
    const where = { method: c.req.method, route: routePath(c, -1) };
    if (err instanceof HttpError) {
      if (err.status >= 500) await alerts.error(err.message, err.cause ?? err, where);
      return c.json({ error: err.message }, err.status);
    }
    await alerts.error(`${where.method} ${where.route} failed`, err, where);
    return c.json({ error: "Something went wrong. Please try again, or email contact@archangx.com." }, 500);
  });

  const body = async (c: Context) => {
    try { return await c.req.json(); } catch { throw new HttpError(400, "The request body must be JSON."); }
  };
  const limited = (c: Context) => { if (!allow(clientIp(c))) throw new HttpError(429, "Too many requests. Please wait a minute."); };

  // ---- public ----
  app.get("/api/health", c => c.json({ ok: true, version: config.version }));
  app.get("/api/tiers", async c => {
    const res = c.json({ tiers: await service.listTiers() });
    res.headers.set("Cache-Control", "public, max-age=30");
    return res;
  });
  app.post("/api/checkout", async c => { limited(c); return c.json(await service.checkout(await body(c))); });
  app.post("/api/promo", async c => { limited(c); return c.json(await service.quotePromo(await body(c))); });
  app.post("/api/register", async c => {
    limited(c);
    const b = await body(c);
    if (b && typeof b === "object" && (b as Record<string, unknown>)._honey) return c.json({ number: "", status: "pending_review" }); // bots
    return c.json(await service.register(b), 201);
  });

  // the contact, sponsor and special request forms (web/src/components/MailForm.astro)
  app.post("/api/contact", async c => {
    if (!allowMessage(clientIp(c))) throw new HttpError(429, "Too many requests. Please wait a minute.");
    const b = await body(c);
    if (b && typeof b === "object" && (b as Record<string, unknown>)._honey) return c.json({ ok: true }); // bots
    await service.contact(b, () => allowMessages("all"));
    return c.json({ ok: true });
  });

  // errors in visitors' browsers, sent by the script in web/src/layouts/Base.astro
  app.post("/api/client-error", async c => {
    if (!allowReport(clientIp(c))) return c.body(null, 204);
    const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    // a ticket's address holds its secret link after the #: drop everything after # or ?
    const text = (v: unknown, max: number) => (typeof v === "string" ? v : "").replace(/(https?:\/\/[^\s?#]*)[?#][^\s:)]*/g, "$1").slice(0, max);
    const message = text(b.message, 300);
    if (!message) return c.body(null, 204);
    const e = new Error(message);
    e.stack = text(b.stack, 3000) || `Error: ${message}`;
    await alerts.error(`Website error on ${text(b.page, 100).split(/[?#]/)[0] || "a page"}`, e, { source: "website", siteVersion: text(b.version, 40) || "unknown", browser: (c.req.header("user-agent") ?? "").slice(0, 300) });
    return c.body(null, 204);
  });

  // ---- an attendee's own ticket (the token is in the emailed link) ----
  app.get("/api/ticket/:token", async c => c.json(await service.getOwnTicket(c.req.param("token"))));
  app.put("/api/ticket/:token", async c => { limited(c); return c.json(await service.updateOwnTicket(c.req.param("token"), await body(c))); });
  app.get("/api/ticket/:token/qr.png", async c => {
    const png = await service.ownQr(c.req.param("token"));
    return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png", "Cache-Control": "private, no-store" });
  });
  app.get("/api/ticket/:token/calendar.ics", async c => c.body(await service.ownIcs(c.req.param("token")), 200, {
    "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="metatron-summit-2027.ics"',
  }));

  // ---- Stripe ----
  app.post("/api/stripe/webhook", async c => {
    const raw = await c.req.text();
    let ev;
    try {
      ev = service.verifyWebhook(raw, c.req.header("stripe-signature") ?? "");
    } catch (e) {
      alerts.warn(`Stripe webhook refused: ${(e as Error).message.split("\n")[0]}`);
      return c.json({ error: "bad signature" }, 400);
    }
    return c.json({ received: true, result: await service.handleEvent(ev) });
  });

  // ---- staff ----
  const staff = async (c: Context) => {
    const who = await verifier.staff(c.req.header("authorization"));
    if (!who) throw new HttpError(403, "Sign in with an ArchAngX Google account.");
    return who;
  };
  app.get("/api/admin/me", async c => c.json({ email: await staff(c) }));
  app.get("/api/admin/tickets", async c => { await staff(c); return c.json({ tickets: await service.listTickets() }); });
  app.get("/api/admin/orders", async c => { await staff(c); return c.json({ orders: await service.listOrders() }); });
  app.get("/api/admin/summary", async c => { await staff(c); return c.json(await service.summary()); });
  app.get("/api/admin/export.csv", async c => {
    await staff(c);
    return c.body(await service.csv(), 200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="tickets.csv"' });
  });
  app.post("/api/admin/tickets", async c => c.json(await service.createStaffTicket(await body(c), await staff(c)), 201));
  app.post("/api/admin/tickets/:id/badge", async c => {
    await staff(c);
    return c.json(await service.setBadgeKind(c.req.param("id"), String(((await body(c)) as { kind?: string }).kind ?? "")));
  });
  app.get("/api/admin/badges", async c => {
    await staff(c);
    const ids = (c.req.query("ids") ?? "").split(",").map(s => s.trim()).filter(Boolean);
    return c.json({ badges: await service.badges({ city: c.req.query("city") || undefined, ids, unprinted: c.req.query("unprinted") === "1" }) });
  });
  app.post("/api/admin/badges/printed", async c => {
    await staff(c);
    const ids = ((await body(c)) as { ids?: unknown }).ids;
    return c.json(await service.markBadgesPrinted(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : []));
  });
  app.post("/api/admin/tickets/:id/approve", async c => c.json(await service.approve(c.req.param("id"), await staff(c))));
  app.post("/api/admin/tickets/:id/cancel", async c => {
    const who = await staff(c);
    const b = (await body(c)) as { reason?: string; refund?: boolean };
    return c.json(await service.cancel(c.req.param("id"), who, String(b.reason ?? "").slice(0, 300), b.refund === true));
  });
  app.post("/api/admin/tickets/:id/resend", async c => { await staff(c); return c.json(await service.resend(c.req.param("id"))); });
  app.post("/api/admin/checkin", async c => {
    await staff(c);
    const b = (await body(c)) as { code?: string; city?: string };
    return c.json(await service.checkIn(String(b.code ?? ""), b.city || undefined));
  });

  // ---- Cloud Scheduler ----
  app.post("/api/tasks/reminders", async c => {
    if (!(await verifier.scheduler(c.req.header("authorization")))) throw new HttpError(403, "Forbidden");
    return c.json(await service.reminders());
  });

  // ---- local demo only: a fake Stripe Checkout page (config.dev.on is never true on Cloud Run) ----
  if (config.dev.on) {
    const pay = service.payments as unknown as { quote(id: string): import("./types.js").PaidInfo | null; returnUrl(id: string): string };
    const cad = (n: number) => (n / 100).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
    app.get("/api/dev/checkout/:id", c => {
      const id = c.req.param("id"), q = pay.quote(id);
      if (!q) return c.text("Unknown order", 404);
      return c.html(`<!doctype html><meta name="viewport" content="width=device-width"><title>Demo checkout</title>
<body style="font:16px system-ui;max-width:460px;margin:40px auto;padding:0 16px">
<p style="background:#fff3cd;padding:10px;border-radius:8px">Local demo: this page stands in for Stripe Checkout. No card, no money.</p>
<h2>Pay ArchAngX</h2><table style="width:100%">
<tr><td>Subtotal</td><td align=right>${cad(q.amountSubtotal)}</td></tr>
<tr><td>Discount ${q.promotionCode ?? ""}</td><td align=right>-${cad(q.amountDiscount)}</td></tr>
<tr><td>Tax</td><td align=right>${cad(q.amountTax)}</td></tr><tr><th align=left>Total</th><th align=right>${cad(q.amountTotal)}</th></tr></table>
<form method=post action="/api/dev/checkout/${id}" style="margin:16px 0"><button style="font-size:18px;padding:10px 24px">Pay ${cad(q.amountTotal)}</button></form>
<p><a href="${pay.returnUrl(id)}?checkout=cancelled#register">Cancel</a></p></body>`);
    });
    app.post("/api/dev/checkout/:id", async c => {
      const id = c.req.param("id");
      await service.devPay(id);
      return c.redirect(`${pay.returnUrl(id)}?order=${encodeURIComponent(id)}#register`);
    });
  }

  app.notFound(c => c.json({ error: "Not found" }, 404));
  return app;
}
