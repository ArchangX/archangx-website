// admin.html: staff page. Google sign-in through Firebase Auth (ArchAngX accounts only; the API checks again),
// then: applications to review, sales overview, the ticket list (cancel and refund, resend, badge type, CSV export, speaker and staff tickets),
// badge printing (4 × 3 in, a Letter sheet of 6 or one per label) and door check-in with a badge printed on arrival.
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, API_BASE, money, type ApiError } from "../lib/api";
import { cities, dayLabels, event, getTier } from "../../../api/src/tiers";
import { BADGE_KINDS } from "../../../api/src/types";

const CITIES = Object.entries(cities).map(([id, c]) => ({ id, name: c.name }));
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const firebaseConfig = {
  apiKey: import.meta.env.PUBLIC_FIREBASE_API_KEY,
  authDomain: import.meta.env.PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.PUBLIC_FIREBASE_PROJECT_ID,
};

interface Ticket {
  manageToken: string;
  id: string; number: string; tierId: string; city: string; status: string; source: string; amountPaid: number; currency: string;
  attendee: { name: string; email: string; organization: string; role: string; phone?: string; linkedin?: string; days?: string[]; evening?: string; notes?: string };
  orderId: string | null; createdAt: string; checkedInAt?: string | null; detailsComplete: boolean; emails: { type: string; ok: boolean; at: string }[];
  lang?: "fr"; badgeKind?: string; badgePrintedAt?: string | null; proof?: string | null; buyerEmail: string | null;
}
interface Badge {
  id: string; number: string; city: string; cityName: string; dates: string; kind: string; firstLine: string; name: string;
  organization: string; role: string; qr: string; printedAt: string | null; detailsComplete: boolean;
}
interface Summary {
  byTier: { id: string; name: string; capacity: number; sold: number; held: number; pending: number; approved: number; checkedIn: number; revenue: number }[];
  totals: { tickets: number; active: number; gross: number; refunded: number; tax: number; currency: string };
  promoCodes: { code: string; orders: number; discount: number }[];
  offers: { name: string; orders: number; discount: number }[];
}

// Local demo only (api/.env DEV_ADMIN_TOKEN): skips Google sign-in. Never set in CI builds.
const DEV_TOKEN = import.meta.env.PUBLIC_DEV_ADMIN_TOKEN ?? "";

export default function AdminApp() {
  if (DEV_TOKEN) return <Staff email="local demo (no sign-in)" token={async () => DEV_TOKEN} onSignOut={() => location.reload()} />;
  return <SignedIn />;
}

function SignedIn() {
  const auth = useMemo(() => (firebaseConfig.apiKey ? getAuth(initializeApp(firebaseConfig)) : null), []);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!auth) { setReady(true); return; }
    return onAuthStateChanged(auth, u => { setUser(u); setReady(true); });
  }, [auth]);

  const token = useCallback(async () => (await user?.getIdToken()) ?? "", [user]);

  if (!auth) return <div className="notice"><b>Not configured</b><p>Set PUBLIC_FIREBASE_API_KEY, PUBLIC_FIREBASE_AUTH_DOMAIN and PUBLIC_FIREBASE_PROJECT_ID when building the site (docs/TICKETING.md).</p></div>;
  if (!ready) return <p className="muted">Loading…</p>;
  if (!user) {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ hd: "archangx.com", prompt: "select_account" });
    return <p><button className="btn" type="button" onClick={() => signInWithPopup(auth, provider).catch(e => alert(e.message))}>Sign in with your ArchAngX Google account</button></p>;
  }
  return <Staff email={user.email ?? ""} token={token} onSignOut={() => signOut(auth)} />;
}

function Staff({ email, token, onSignOut }: { email: string; token: TokenFn; onSignOut: () => void }) {
  type Tab = "applications" | "overview" | "tickets" | "badges" | "checkin";
  const tickets = useTickets(token);
  const waiting = tickets.list?.filter(t => t.status === "pending_review").length ?? 0;
  // admin.html#applications, #badges or #checkin opens that tab (handy as a bookmark on the door laptop)
  const [tab, setTabState] = useState<Tab>(() => (["applications", "overview", "badges", "checkin"].includes(location.hash.slice(1)) ? location.hash.slice(1) as Tab : "tickets"));
  const setTab = (t: Tab) => { setTabState(t); history.replaceState(null, "", t === "tickets" ? location.pathname : "#" + t); };
  return (
    <div className="admin">
      <div className="admin-bar">
        <div className="city-tabs" role="tablist">
          {(["tickets", "applications", "overview", "badges", "checkin"] as const).map(t => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {t === "checkin" ? "Check-in" : cap(t)}{t === "applications" && waiting > 0 && <b className="count" aria-label={`${waiting} to review`}>{waiting}</b>}</button>
          ))}
        </div>
        <div className="admin-user"><span className="muted small">{email}</span>
          <button type="button" className="btn ghost small-btn" onClick={onSignOut}>Log out</button></div>
      </div>
      {tab === "overview" && <Overview token={token} />}
      {tab === "tickets" && <Tickets token={token} {...tickets} />}
      {tab === "applications" && <Applications {...tickets} />}
      {tab === "badges" && <Badges token={token} />}
      {tab === "checkin" && <CheckIn token={token} />}
    </div>
  );
}

type TokenFn = () => Promise<string>;

function Overview({ token }: { token: TokenFn }) {
  const [s, setS] = useState<Summary | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { token().then(t => api<Summary>("/admin/summary", { token: t })).then(setS).catch(e => setErr((e as ApiError).message)); }, [token]);
  if (err) return <p className="form-msg err">{err}</p>;
  if (!s) return <p className="muted">Loading…</p>;
  const c = s.totals.currency;
  return (
    <>
      <div className="cards stats">
        <div className="card"><span className="eyebrow">Active tickets</span><h3>{s.totals.active}</h3></div>
        <div className="card"><span className="eyebrow">Paid (incl. tax)</span><h3>{money(s.totals.gross, c)}</h3></div>
        <div className="card"><span className="eyebrow">Tax collected</span><h3>{money(s.totals.tax, c)}</h3></div>
        <div className="card"><span className="eyebrow">Refunded</span><h3>{money(s.totals.refunded, c)}</h3></div>
      </div>
      <div className="data-table-wrap"><table className="data-table">
        <thead><tr><th>Pass</th><th>Seats taken / capacity</th><th>In checkout</th><th>To review</th><th>Confirmed</th><th>Checked in</th><th>Revenue</th></tr></thead>
        <tbody>{s.byTier.map(t => <tr key={t.id}><td>{t.name}</td><td>{t.sold} / {t.capacity}</td><td>{t.held}</td><td>{t.pending}</td><td>{t.approved}</td><td>{t.checkedIn}</td><td>{money(t.revenue, c)}</td></tr>)}</tbody>
      </table></div>
      <h3 style={{ marginTop: 24 }}>Promo codes</h3>
      {s.promoCodes.length ? <ul>{s.promoCodes.map(p => <li key={p.code}><b>{p.code}</b>: {p.orders} orders, {money(p.discount, c)} discount</li>)}</ul>
        : <p className="muted">No promo code used yet. Create codes in the Stripe Dashboard: see docs/TICKETING.md, “Promo codes”.</p>}
      <h3 style={{ marginTop: 24 }}>Group discounts</h3>
      {s.offers.length ? <ul>{s.offers.map(o => <li key={o.name}><b>{o.name}</b>: {o.orders} orders, {money(o.discount, c)} saved by buyers</li>)}</ul>
        : <p className="muted">No group discount used yet.</p>}
    </>
  );
}

/** Every ticket, with the actions staff take on them. Loaded once for the Tickets and Applications tabs. */
function useTickets(token: TokenFn) {
  const [list, setList] = useState<Ticket[] | null>(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try { setList((await api<{ tickets: Ticket[] }>("/admin/tickets", { token: await token() })).tickets); }
    catch (e) { setMsg((e as ApiError).message); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function act(t: Ticket, action: "approve" | "resend" | "cancel") {
    let json: unknown = {};
    if (action === "cancel") {
      const pending = t.status === "pending_review", paid = t.amountPaid > 0;
      const reason = prompt(`Reason for ${pending ? "rejecting" : "cancelling"} ${t.number} (sent to the attendee${t.buyerEmail ? " and the buyer" : ""}${t.lang === "fr" ? ", whose emails are in French: please write it in French" : ""}).${pending && paid ? ` ${money(t.amountPaid, t.currency)} will be refunded.` : ""}`);
      if (reason === null) return;
      const refund = paid && !pending && confirm(`Refund ${money(t.amountPaid, t.currency)} to the buyer's card?`);
      json = { reason, refund };
    }
    try {
      await api(`/admin/tickets/${t.id}/${action}`, { method: "POST", json, token: await token() });
      setMsg(`${t.number}: ${action === "approve" ? "approved, ticket emailed" : action === "resend" ? "email sent again" : "done"}`);
      load();
    } catch (e) { setMsg(`${t.number}: ${(e as ApiError).message}`); }
  }

  return { list, msg, setMsg, load, act };
}
type TicketList = ReturnType<typeof useTickets>;

/** Free passes by application, and reduced prices waiting for a check that the buyer qualifies. */
function Applications({ list, msg, load, act }: TicketList) {
  const [status, setStatus] = useState("pending_review");
  const all = (list ?? []).filter(t => t.source !== "staff" && (t.status === "pending_review" || getTier(t.tierId)?.review));
  const groups = [["pending_review", "To review"], ["approved", "Approved"], ["rejected", "Not approved"]] as const;
  const inGroup = (t: Ticket, g: string) => (g === "rejected" ? !["pending_review", "approved"].includes(t.status) : t.status === g);
  const shown = all.filter(t => inGroup(t, status));
  return (
    <>
      <div className="admin-filters">
        <div className="city-tabs" role="group" aria-label="Status">
          {groups.map(([id, label]) => <button key={id} type="button" aria-pressed={status === id} className={status === id ? "on" : ""}
            onClick={() => setStatus(id)}>{label} ({all.filter(t => inGroup(t, id)).length})</button>)}
        </div>
        <button className="btn ghost" type="button" onClick={load}>Reload</button>
      </div>
      {msg && <p className="form-msg ok" role="status">{msg}</p>}
      {!list ? <p className="muted">Loading…</p> : !shown.length ? <p className="muted">{status === "pending_review" ? "Nothing to review." : "None yet."}</p> : (
        <div className="cards applications">{shown.map(t => {
          const a = t.attendee, online = getTier(t.tierId)?.online;
          const rows: [string, ReactNode][] = [
            ["Answer", t.proof || "None given"],
            ["Email", <a href={`mailto:${a.email}`}>{a.email}</a>],
            ["Phone", a.phone], ["LinkedIn", a.linkedin && <a href={a.linkedin} target="_blank" rel="noreferrer">{a.linkedin.replace(/^https?:\/\/(www\.)?/i, "")}</a>],
            ["Joining", dayLabels(a.days ?? []).join(", ")], ["Evening", !online && a.evening], ["Notes", a.notes],
            ["Paid", t.amountPaid ? money(t.amountPaid, t.currency) : t.orderId ? null : "Free pass"], ["Bought by", t.buyerEmail !== a.email && t.buyerEmail],
            ["Received", new Date(t.createdAt).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" })], ["Number", t.number],
          ];
          return (
            <div className="card" key={t.id}>
              <span className="tag">{getTier(t.tierId)?.name ?? t.tierId}</span>
              <h3>{a.name}</h3>
              <p>{a.role}, {a.organization}</p>
              <dl>{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
              {t.status === "pending_review" && <div className="actions">
                <button type="button" className="btn small-btn" onClick={() => act(t, "approve")}>Approve</button>
                <button type="button" className="btn ghost small-btn" onClick={() => act(t, "cancel")}>{t.amountPaid ? "Reject and refund" : "Reject"}</button>
              </div>}
            </div>
          );
        })}</div>
      )}
    </>
  );
}

function Tickets({ token, list, msg, setMsg, load, act }: { token: TokenFn } & TicketList) {
  const [status, setStatus] = useState("approved");
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");

  async function setKind(t: Ticket, kind: string) {
    try { await api(`/admin/tickets/${t.id}/badge`, { method: "POST", json: { kind }, token: await token() }); setMsg(`${t.number}: badge is now ${kind}`); load(); }
    catch (e) { setMsg(`${t.number}: ${(e as ApiError).message}`); }
  }

  async function exportCsv() {
    const res = await fetch(`${API_BASE}/admin/export.csv`, { headers: { Authorization: `Bearer ${await token()}` } });
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement("a"), { href: url, download: `tickets-${new Date().toISOString().slice(0, 10)}.csv` }).click();
    URL.revokeObjectURL(url);
  }

  const needle = q.trim().toLowerCase();
  const shown = (list ?? []).filter(t => (status === "all" || t.status === status) &&
    (!needle || [t.number, t.attendee.name, t.attendee.email, t.attendee.organization].join(" ").toLowerCase().includes(needle)));
  return (
    <>
      <div className="admin-filters">
        <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Status">
          <option value="pending_review">To review ({(list ?? []).filter(t => t.status === "pending_review").length})</option><option value="approved">Confirmed</option><option value="all">All</option>
          <option value="rejected">Rejected</option><option value="refunded">Refunded</option><option value="cancelled">Cancelled</option>
        </select>
        <input type="search" placeholder="Search name, email, organization, ticket" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn ghost" type="button" onClick={load}>Reload</button>
        <button className="btn ghost" type="button" onClick={exportCsv}>Export CSV</button>
        <button className="btn" type="button" onClick={() => setAdding(!adding)}>Add speaker or staff ticket</button>
      </div>
      {adding && <AddTicket token={token} onDone={m => { setMsg(m); setAdding(false); load(); }} />}
      {msg && <p className="form-msg ok" role="status">{msg}</p>}
      {!list ? <p className="muted">Loading…</p> : (
        <div className="data-table-wrap"><table className="data-table">
          <thead><tr><th>Ticket</th><th>Attendee</th><th>Pass</th><th>Paid</th><th>Status</th><th>Badge</th><th>Actions</th></tr></thead>
          <tbody>{shown.map(t => (
            <tr key={t.id}>
              <td>{t.number}<br /><span className="muted small">{t.createdAt.slice(0, 10)} · {t.source}{t.lang === "fr" && " · French"}</span></td>
              <td><b>{t.attendee.name}</b><br />{t.attendee.email}<br />{t.attendee.organization} · {t.attendee.role}
                {t.proof && <><br /><span className="small"><b>Eligibility:</b> {t.proof}</span></>}
                {t.attendee.notes && <><br /><span className="muted small">{t.attendee.notes}</span></>}</td>
              <td>{t.tierId}</td>
              <td>{t.amountPaid ? money(t.amountPaid, t.currency) : t.source === "staff" ? "Staff-created" : "Free"}</td>
              <td>{t.status}{t.checkedInAt ? " · in" : ""}{t.emails.some(e => !e.ok) && <><br /><span className="form-msg err small">email failed</span></>}</td>
              <td><select value={t.badgeKind ?? "attendee"} onChange={e => setKind(t, e.target.value)} aria-label={`Badge type for ${t.number}`}>
                  {BADGE_KINDS.map(k => <option key={k} value={k}>{cap(k)}</option>)}</select>
                <br /><span className="muted small">{t.badgePrintedAt ? `printed ${t.badgePrintedAt.slice(0, 10)}` : "not printed"}{t.detailsComplete ? "" : " · details missing"}</span></td>
              <td className="actions">
                {t.status === "pending_review" && <button type="button" className="btn small-btn" onClick={() => act(t, "approve")}>Approve</button>}
                {(t.status === "pending_review" || t.status === "approved") && <>
                  <a className="btn ghost small-btn" href={`ticket.html#${t.manageToken}`} target="_blank" rel="noreferrer">Open</a>
                  <button type="button" className="btn ghost small-btn" onClick={() => act(t, "resend")}>Resend</button>
                  <button type="button" className="btn ghost small-btn" onClick={() => act(t, "cancel")}>{t.status === "pending_review" ? "Reject" : "Cancel"}</button>
                </>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <p className="muted small">{shown.length} of {list?.length ?? 0} tickets</p>
    </>
  );
}

declare global {
  // Chrome and Edge on Android and desktop; not Safari or Firefox (type the code instead)
  // eslint-disable-next-line no-var
  var BarcodeDetector: undefined | (new (o: { formats: string[] }) => { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> });
}

function CheckIn({ token }: { token: TokenFn }) {
  const [city, setCity] = useState("toronto");
  const [code, setCode] = useState("");
  const [result, setResult] = useState<{ result: string; ticket: { number: string; name: string; organization: string; tier?: string; checkedInAt?: string | null; notes: string } | null; badge?: Badge | null; deposit?: "refunded" | "failed" | null } | null>(null);
  const [autoPrint, setAutoPrint] = useState(false);
  const one = useRef<HTMLDivElement>(null);
  const [scanning, setScanning] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);

  const check = useCallback(async (c: string) => {
    if (!c.trim() || busy.current) return;
    busy.current = true;
    try {
      const r = await api<NonNullable<typeof result>>("/admin/checkin", { method: "POST", json: { code: c, city }, token: await token() });
      setResult(r); setCode("");
      if (autoPrint && r.result === "ok" && r.badge) setTimeout(() => printBadges(one.current, () => markPrinted([r.badge!.id], token)), 50);
    }
    catch (e) { setResult({ result: (e as ApiError).message, ticket: null }); }
    finally { setTimeout(() => { busy.current = false; }, 1500); }
  }, [city, token, autoPrint]);

  useEffect(() => {
    if (!scanning || !globalThis.BarcodeDetector) return;
    let stop = false, stream: MediaStream | null = null;
    const detector = new globalThis.BarcodeDetector({ formats: ["qr_code"] });
    (async () => {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      video.current!.srcObject = stream;
      await video.current!.play();
      while (!stop) {
        const codes = await detector.detect(video.current!).catch(() => []);
        if (codes[0]) await check(codes[0].rawValue);
        await new Promise(r => setTimeout(r, 300));
      }
    })().catch(e => { alert("Camera: " + e.message); setScanning(false); });
    return () => { stop = true; stream?.getTracks().forEach(t => t.stop()); };
  }, [scanning, check]);

  const LABEL: Record<string, string> = { ok: "Welcome! Checked in.", already: "Already checked in", not_valid: "Ticket not valid (not confirmed, refunded or cancelled)",
    unknown: "Unknown code", wrong_city: "This ticket is for the other city" };
  return (
    <div className="checkin">
      <div className="admin-filters">
        <select value={city} onChange={e => setCity(e.target.value)} aria-label="City at this door">
          {CITIES.map(c => <option key={c.id} value={c.id}>{c.name} door</option>)}
        </select>
        <label className="check small"><input type="checkbox" checked={autoPrint} onChange={e => setAutoPrint(e.target.checked)} /> Print each badge on check-in (label printer)</label>
        {globalThis.BarcodeDetector
          ? <button className="btn" type="button" onClick={() => setScanning(!scanning)}>{scanning ? "Stop camera" : "Scan QR codes"}</button>
          : <span className="muted small">This browser cannot scan: type the code under the QR (or use Chrome on Android).</span>}
      </div>
      {scanning && <video ref={video} className="scanner" muted playsInline />}
      <form className="admin-filters" onSubmit={e => { e.preventDefault(); check(code); }}>
        <input value={code} onChange={e => setCode(e.target.value)} placeholder="Check-in code" aria-label="Check-in code" autoCapitalize="characters" />
        <button className="btn" type="submit">Check in</button>
      </form>
      {result && (
        <div className={"notice checkin-" + (result.result === "ok" ? "ok" : "bad")} role="status">
          <b>{LABEL[result.result] ?? result.result}</b>
          {result.ticket && <p>{result.ticket.name} · {result.ticket.organization}<br />{result.ticket.tier} · {result.ticket.number}
            {result.ticket.notes && <><br />Notes: {result.ticket.notes}</>}</p>}
          {result.deposit && <p>{result.deposit === "refunded" ? "Deposit refunded to their card." : "The deposit could not be refunded: refund it in the Stripe Dashboard."}</p>}
          {result.badge && <p><button className="btn ghost small-btn" type="button"
            onClick={() => printBadges(one.current, () => markPrinted([result.badge!.id], token))}>Print badge</button></p>}
        </div>
      )}
      {result?.badge && <div className="print-source" ref={one}><BadgeSheet badges={[result.badge]} layout="label" /></div>}
    </div>
  );
}

// ---- speaker, staff, sponsor, press and volunteer tickets ----------------------------------------------------

function AddTicket({ token, onDone }: { token: TokenFn; onDone: (msg: string) => void }) {
  const [f, setF] = useState({ city: CITIES[0].id, badgeKind: "speaker", name: "", email: "", organization: "", role: "", badgeName: "", lang: "en" });
  const [sendEmail, setSendEmail] = useState(true);
  const [err, setErr] = useState("");
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  async function save(e: { preventDefault(): void }) {
    e.preventDefault();
    try {
      const t = await api<{ number: string }>("/admin/tickets", { method: "POST", token: await token(), json: {
        city: f.city, badgeKind: f.badgeKind, lang: f.lang, sendEmail,
        attendee: { name: f.name, email: f.email, organization: f.organization, role: f.role, badgeName: f.badgeName } } });
      onDone(`${t.number}: ${f.badgeKind} ticket created for ${f.name}${sendEmail ? ", ticket emailed" : ""}`);
    } catch (x) { setErr((x as ApiError).message); }
  }
  return (
    <form className="contact admin-add" onSubmit={save}>
      <p className="muted small">For people who don't buy a pass. The ticket is confirmed at once and appears in the badge list.</p>
      <div className="admin-filters">
        <select aria-label="City" {...bind("city")}>{CITIES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select aria-label="Badge type" {...bind("badgeKind")}>{BADGE_KINDS.map(k => <option key={k} value={k}>{cap(k)}</option>)}</select>
        <select aria-label="Language of the emails" {...bind("lang")}><option value="en">Emails in English</option><option value="fr">Emails in French</option></select>
      </div>
      <label>Full name<input required {...bind("name")} /></label>
      <label>Email (any address; the ticket is sent here)<input type="email" required {...bind("email")} /></label>
      <label>Organization<input {...bind("organization")} /></label>
      <label>Job title or role<input {...bind("role")} /></label>
      <label>Name on badge, in large letters (optional)<input maxLength={30} {...bind("badgeName")} /></label>
      <label className="check"><input type="checkbox" checked={sendEmail} onChange={e => setSendEmail(e.target.checked)} /> Email the ticket (QR code and a link to complete their details)</label>
      {err && <p className="form-msg err">{err}</p>}
      <button className="btn" type="submit">Create ticket</button>
    </form>
  );
}

// ---- badges -------------------------------------------------------------------------------------------------

type Layout = "sheet" | "label";

async function markPrinted(ids: string[], token: TokenFn) {
  await api("/admin/badges/printed", { method: "POST", json: { ids }, token: await token() }).catch(() => {});
}

/**
 * Prints the badges inside `source` from a hidden frame, so only the badges print, at their real size, with the page
 * size the layout needs (named @page rules in style.css). `after` runs once the print dialog closes.
 */
function printBadges(source: HTMLElement | null, after?: () => void) {
  if (!source) return;
  const frame = document.createElement("iframe");
  frame.className = "print-frame";
  frame.title = "Badges";
  // the frame's load event waits for the stylesheet, so the badges print styled
  frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Badges</title><link rel="stylesheet" href="${new URL("assets/style.css", location.href)}"></head><body class="badge-print">${source.innerHTML}</body></html>`;
  frame.addEventListener("load", () => {
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
    after?.();
    setTimeout(() => frame.remove(), 1000);
  }, { once: true });
  document.body.appendChild(frame);
}

function BadgeSheet({ badges, layout }: { badges: Badge[]; layout: Layout }) {
  const per = layout === "sheet" ? 6 : 1;
  const pages: Badge[][] = [];
  for (let i = 0; i < badges.length; i += per) pages.push(badges.slice(i, i + per));
  return (
    <div className={"badge-sheet layout-" + layout}>
      {pages.map((p, i) => <div className="badge-page" key={i}>{p.map(b => <BadgeCard key={b.id} b={b} />)}</div>)}
    </div>
  );
}

function BadgeCard({ b }: { b: Badge }) {
  const size = b.firstLine.length > 14 ? " xlong" : b.firstLine.length > 9 ? " long" : "";
  return (
    <div className={"badge kind-" + b.kind}>
      <div className="badge-top"><span>{event.name}</span><span>{b.cityName} · {b.dates}</span></div>
      <div className="badge-main">
        <b className={"badge-first" + size}>{b.firstLine}</b>
        {b.name !== b.firstLine && <span className="badge-name">{b.name}</span>}
        {b.organization && <span className="badge-org">{b.organization}</span>}
        {b.role && <span className="badge-role">{b.role}</span>}
      </div>
      <div className="badge-foot">
        <span className={"badge-band kind-" + b.kind}>{b.kind}</span>
        <span className="badge-qr-wrap"><span className="badge-qr" dangerouslySetInnerHTML={{ __html: b.qr }} /><span className="badge-no">{b.number}</span></span>
      </div>
    </div>
  );
}

function Badges({ token }: { token: TokenFn }) {
  const [city, setCity] = useState(CITIES[0].id);
  const [unprinted, setUnprinted] = useState(true);
  const [layout, setLayout] = useState<Layout>("sheet");
  const [list, setList] = useState<Badge[] | null>(null);
  const [msg, setMsg] = useState("");
  const [justPrinted, setJustPrinted] = useState<string[]>([]);
  const sheet = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setList(null); setJustPrinted([]);
    try { setList((await api<{ badges: Badge[] }>(`/admin/badges?city=${city}${unprinted ? "&unprinted=1" : ""}`, { token: await token() })).badges); }
    catch (e) { setMsg((e as ApiError).message); setList([]); }
  }, [city, unprinted, token]);
  useEffect(() => { load(); }, [load]);

  const missing = (list ?? []).filter(b => !b.detailsComplete).length;
  return (
    <>
      <div className="admin-filters">
        <select value={city} onChange={e => setCity(e.target.value)} aria-label="City">{CITIES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select value={unprinted ? "1" : "0"} onChange={e => setUnprinted(e.target.value === "1")} aria-label="Which badges">
          <option value="1">Not printed yet (or changed since)</option><option value="0">All confirmed tickets</option></select>
        <select value={layout} onChange={e => setLayout(e.target.value as Layout)} aria-label="Paper">
          <option value="sheet">Letter sheet, 6 badges of 4 × 3 in</option><option value="label">One 4 × 3 in badge per page (label printer)</option></select>
        <button className="btn" type="button" disabled={!list?.length}
          onClick={() => printBadges(sheet.current, () => setJustPrinted((list ?? []).map(b => b.id)))}>Print {list?.length ?? 0} badges</button>
      </div>
      <p className="muted small">Print at 100% scale (not "fit to page"), with headers and footers off. Badges are sorted by name.
        {missing > 0 && <> {missing} of these attendees have not completed their details yet.</>}</p>
      {justPrinted.length > 0 && <div className="notice"><b>Did they print correctly?</b>
        <p><button className="btn small-btn" type="button" onClick={async () => {
          await markPrinted(justPrinted, token); setMsg(`${justPrinted.length} badges marked as printed`); load();
        }}>Mark {justPrinted.length} as printed</button> They then leave the "not printed yet" list, and come back if the attendee changes their badge details.</p></div>}
      {msg && <p className="form-msg ok" role="status">{msg}</p>}
      {!list ? <p className="muted">Loading…</p> : list.length === 0 ? <p className="muted">No badges to print.</p>
        : <div ref={sheet}><BadgeSheet badges={list} layout={layout} /></div>}
    </>
  );
}
