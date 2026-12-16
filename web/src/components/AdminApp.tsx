// admin.html: staff page. Google sign-in through Firebase Auth (ArchangX accounts only; the API checks again),
// then: sales overview, the ticket list with approve / reject / cancel and refund / resend, CSV export, and check-in.
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, API_BASE, money, type ApiError } from "../lib/api";

const firebaseConfig = {
  apiKey: import.meta.env.PUBLIC_FIREBASE_API_KEY,
  authDomain: import.meta.env.PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.PUBLIC_FIREBASE_PROJECT_ID,
};

interface Ticket {
  id: string; number: string; tierId: string; city: string; status: string; source: string; amountPaid: number; currency: string;
  attendee: { name: string; email: string; organization: string; role: string; phone?: string; days?: string[]; notes?: string };
  orderId: string | null; createdAt: string; checkedInAt?: string | null; detailsComplete: boolean; emails: { type: string; ok: boolean; at: string }[];
}
interface Summary {
  byTier: { id: string; name: string; capacity: number; sold: number; held: number; pending: number; approved: number; checkedIn: number; revenue: number }[];
  totals: { tickets: number; active: number; gross: number; refunded: number; tax: number; currency: string };
  promoCodes: { code: string; orders: number; discount: number }[];
}

// Local demo only (api/.env DEV_ADMIN_TOKEN): skips Google sign-in. Never set in CI builds.
const DEV_TOKEN = import.meta.env.PUBLIC_DEV_ADMIN_TOKEN ?? "";

export default function AdminApp() {
  if (DEV_TOKEN) return <Staff email="local demo (no sign-in)" token={async () => DEV_TOKEN} onSignOut={null} />;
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
    return <p><button className="btn" type="button" onClick={() => signInWithPopup(auth, provider).catch(e => alert(e.message))}>Sign in with your ArchangX Google account</button></p>;
  }
  return <Staff email={user.email ?? ""} token={token} onSignOut={() => signOut(auth)} />;
}

function Staff({ email, token, onSignOut }: { email: string; token: TokenFn; onSignOut: (() => void) | null }) {
  const [tab, setTab] = useState<"overview" | "tickets" | "checkin">("tickets");
  return (
    <div className="admin">
      <div className="admin-bar">
        <div className="city-tabs" role="tablist">
          {(["tickets", "overview", "checkin"] as const).map(t => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {t === "checkin" ? "Check-in" : t[0].toUpperCase() + t.slice(1)}</button>
          ))}
        </div>
        <span className="muted small">{email}{onSignOut && <> · <button type="button" className="linkish" onClick={onSignOut}>Sign out</button></>}</span>
      </div>
      {tab === "overview" && <Overview token={token} />}
      {tab === "tickets" && <Tickets token={token} />}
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
      <div className="fdi-table-wrap"><table className="fdi-table">
        <thead><tr><th>Pass</th><th>Seats taken / capacity</th><th>In checkout</th><th>To review</th><th>Confirmed</th><th>Checked in</th><th>Revenue</th></tr></thead>
        <tbody>{s.byTier.map(t => <tr key={t.id}><td>{t.name}</td><td>{t.sold} / {t.capacity}</td><td>{t.held}</td><td>{t.pending}</td><td>{t.approved}</td><td>{t.checkedIn}</td><td>{money(t.revenue, c)}</td></tr>)}</tbody>
      </table></div>
      <h3 style={{ marginTop: 24 }}>Promo codes</h3>
      {s.promoCodes.length ? <ul>{s.promoCodes.map(p => <li key={p.code}><b>{p.code}</b>: {p.orders} orders, {money(p.discount, c)} discount</li>)}</ul>
        : <p className="muted">No promo code used yet. Create codes in the Stripe Dashboard (Product catalogue → Coupons).</p>}
    </>
  );
}

function Tickets({ token }: { token: TokenFn }) {
  const [list, setList] = useState<Ticket[] | null>(null);
  const [status, setStatus] = useState("pending_review");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try { setList((await api<{ tickets: Ticket[] }>("/admin/tickets", { token: await token() })).tickets); }
    catch (e) { setMsg((e as ApiError).message); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function act(t: Ticket, action: "approve" | "resend" | "cancel") {
    let json: unknown = {};
    if (action === "cancel") {
      const reason = prompt(`Reason for ${t.status === "pending_review" ? "rejecting" : "cancelling"} ${t.number} (sent to the attendee):`);
      if (reason === null) return;
      const refund = t.amountPaid > 0 && confirm(`Refund ${money(t.amountPaid, t.currency)} to the buyer's card?`);
      json = { reason, refund };
    }
    try {
      await api(`/admin/tickets/${t.id}/${action}`, { method: "POST", json, token: await token() });
      setMsg(`${t.number}: ${action === "approve" ? "approved, ticket emailed" : action === "resend" ? "email sent again" : "done"}`);
      load();
    } catch (e) { setMsg(`${t.number}: ${(e as ApiError).message}`); }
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
          <option value="pending_review">To review</option><option value="approved">Confirmed</option><option value="all">All</option>
          <option value="rejected">Rejected</option><option value="refunded">Refunded</option><option value="cancelled">Cancelled</option>
        </select>
        <input type="search" placeholder="Search name, email, organization, ticket" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn ghost" type="button" onClick={load}>Reload</button>
        <button className="btn ghost" type="button" onClick={exportCsv}>Export CSV</button>
      </div>
      {msg && <p className="form-msg ok" role="status">{msg}</p>}
      {!list ? <p className="muted">Loading…</p> : (
        <div className="fdi-table-wrap"><table className="fdi-table">
          <thead><tr><th>Ticket</th><th>Attendee</th><th>Pass</th><th>Paid</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{shown.map(t => (
            <tr key={t.id}>
              <td>{t.number}<br /><span className="muted small">{t.createdAt.slice(0, 10)} · {t.source}</span></td>
              <td><b>{t.attendee.name}</b><br />{t.attendee.email}<br />{t.attendee.organization} · {t.attendee.role}
                {t.attendee.notes && <><br /><span className="muted small">{t.attendee.notes}</span></>}</td>
              <td>{t.tierId}</td>
              <td>{t.amountPaid ? money(t.amountPaid, t.currency) : "Free"}</td>
              <td>{t.status}{t.checkedInAt ? " · in" : ""}{t.emails.some(e => !e.ok) && <><br /><span className="form-msg err small">email failed</span></>}</td>
              <td className="actions">
                {t.status === "pending_review" && <button type="button" className="btn small-btn" onClick={() => act(t, "approve")}>Approve</button>}
                {(t.status === "pending_review" || t.status === "approved") && <>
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
  const [result, setResult] = useState<{ result: string; ticket: { number: string; name: string; organization: string; tier?: string; checkedInAt?: string | null; notes: string } | null } | null>(null);
  const [scanning, setScanning] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);

  const check = useCallback(async (c: string) => {
    if (!c.trim() || busy.current) return;
    busy.current = true;
    try { setResult(await api("/admin/checkin", { method: "POST", json: { code: c, city }, token: await token() })); setCode(""); }
    catch (e) { setResult({ result: (e as ApiError).message, ticket: null }); }
    finally { setTimeout(() => { busy.current = false; }, 1500); }
  }, [city, token]);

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
          <option value="toronto">Toronto door</option><option value="montreal">Montreal door</option><option value="online">Online</option>
        </select>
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
        </div>
      )}
    </div>
  );
}
