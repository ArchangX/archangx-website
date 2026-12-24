// ticket.html: an attendee's own ticket, opened from the link in their email (ticket.html#<token>).
// Shows the status and QR code, and lets the attendee add or change their details.
import { useEffect, useState, type SubmitEvent } from "react";
import { api, API_BASE, type ApiError, type Day } from "../lib/api";
import { apiText } from "../i18n/format";
import type { Lang } from "../i18n/lang";
import { LangContext, useTexts } from "../i18n/react";
import type { Key } from "../i18n/ui";

interface View {
  number: string; checkinCode: string | null; status: string; tier: string; city: string; dates: string; venue: string; detailsComplete: boolean; checkedIn: boolean;
  attendee: { name: string; email: string; organization: string; role: string; phone?: string; linkedin?: string; days?: string[]; evening?: string; notes?: string; badgeName?: string };
  days: Day[]; canEditEmail: boolean; editable: boolean; online: boolean;
  badge: { kind: string; firstLine: string; deadline: string; printed: boolean };
}

const STATUS: Record<string, Key> = {
  pending_review: "Waiting for review", approved: "Confirmed", rejected: "Not confirmed", refunded: "Refunded", cancelled: "Cancelled",
};

export default function TicketView({ lang = "en" }: { lang?: Lang }) {
  return <LangContext value={lang}><Ticket /></LangContext>;
}

function Ticket() {
  const { lang, tr, err: errorText } = useTexts();
  const [tok, setTok] = useState("");
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const t = location.hash.slice(1);
    setTok(t);
    if (!t) { setErr("Open this page from the link in your ticket email."); return; }
    api<View>(`/ticket/${encodeURIComponent(t)}`).then(setV).catch(e => setErr((e as ApiError).message));
  }, []);

  if (err) return <div className="notice"><b>{tr("Ticket")}</b><p>{errorText(err)}</p></div>;
  if (!v) return <p className="muted">{tr("Loading your ticket…")}</p>;
  const base = `${API_BASE}/ticket/${encodeURIComponent(tok)}`;
  return (
    <div className="ticket-view">
      <div className="card ticket-card">
        <span className={"tag status-" + v.status}>{STATUS[v.status] ? tr(STATUS[v.status]) : v.status}{v.checkedIn ? ` · ${tr("checked in")}` : ""}</span>
        <h2>{v.attendee.name || tr("Your ticket")}</h2>
        <p className="ticket-no">{v.number}</p>
        <p>{apiText(v.tier, lang)}<br />{apiText(v.venue, lang)} · {apiText(v.dates, lang)}</p>
        {v.checkinCode
          ? <img className="qr" src={`${base}/qr.png`} width={240} height={240} alt={tr("QR code for ticket {number}", { number: v.number })} />
          : v.status === "pending_review" ? <p className="muted">{tr(v.online ? "We email you once your registration is confirmed." : "Your QR code appears here once your registration is confirmed.")}</p> : null}
        {v.checkinCode && <p className="ticket-no">{tr("Check-in code {code}", { code: v.checkinCode })}</p>}
        {v.status === "approved" && <p><a className="btn ghost" href={`${base}/calendar.ics`}>{tr("Add to calendar")}</a></p>}
      </div>
      {v.editable && <Details v={v} tok={tok} onSaved={setV} />}
    </div>
  );
}

function Details({ v, tok, onSaved }: { v: View; tok: string; onSaved: (v: View) => void }) {
  const { lang, tr, err: errorText } = useTexts();
  const a = v.attendee;
  const [f, setF] = useState({ name: a.name, email: a.email, organization: a.organization, role: a.role, phone: a.phone ?? "",
    linkedin: a.linkedin ?? "", evening: a.evening ?? "No", notes: a.notes ?? "", badgeName: a.badgeName ?? "" });
  const [days, setDays] = useState<string[]>(a.days ?? []);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  async function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!e.currentTarget.reportValidity()) return;
    setBusy(true);
    try {
      const body = { ...f, days, ...(v.canEditEmail ? {} : { email: undefined }) };
      onSaved(await api<View>(`/ticket/${encodeURIComponent(tok)}`, { method: "PUT", json: body }));
      setMsg({ text: tr("Saved. Thank you!"), ok: true });
    } catch (err) {
      setMsg({ text: errorText((err as ApiError).message)!, ok: false });
    } finally { setBusy(false); }
  }

  return (
    <form className="contact" onSubmit={save}>
      <h3>{tr(v.detailsComplete ? "Your details" : "Please add your details")}</h3>
      {!v.online && <p className="muted small">{tr("Your name, organization and job title are printed on your badge. Please check them by {day}; badges are printed after that.", { day: apiText(v.badge.deadline, lang) })}</p>}
      <label htmlFor="tv-name">{tr("Full name")}<input id="tv-name" required {...bind("name")} /></label>
      {v.canEditEmail && <label htmlFor="tv-email">{tr("Attendee's work or university email")}<input id="tv-email" type="email" required {...bind("email")} /></label>}
      <label htmlFor="tv-org">{tr("Organization")}<input id="tv-org" required {...bind("organization")} /></label>
      <label htmlFor="tv-role">{tr("Job title or role")}<input id="tv-role" required {...bind("role")} /></label>
      {!v.online && <><label htmlFor="tv-badge">{tr("Name on your badge, in large letters (optional)")}
        <input id="tv-badge" maxLength={30} placeholder={(f.name.trim().split(/\s+/)[0] || tr("First name"))} {...bind("badgeName")} /></label>
      <BadgePreview first={f.badgeName.trim() || f.name.trim().split(/\s+/)[0] || ""} name={f.name} organization={f.organization} role={f.role} kind={v.badge.kind} /></>}
      <label htmlFor="tv-phone">{tr("Phone number")}<input id="tv-phone" type="tel" required pattern="[0-9 +.\(\)\/\-]{7,25}" {...bind("phone")} /></label>
      <label htmlFor="tv-li">{tr("LinkedIn profile (optional)")}<input id="tv-li" placeholder="https://www.linkedin.com/in/your-name" {...bind("linkedin")} /></label>
      <fieldset><legend>{tr("Days you will attend")}</legend>
        {v.days.map(d => (
          <label className="check" key={d.id}><input type="checkbox" checked={days.includes(d.id)}
            onChange={e => setDays(e.target.checked ? [...days, d.id] : days.filter(x => x !== d.id))} /> {apiText(d.label, lang)}</label>
        ))}
      </fieldset>
      {!v.online && <label htmlFor="tv-evening">{tr("Evening celebration")}
        <select id="tv-evening" {...bind("evening")}><option value="No">{tr("No")}</option><option value="Yes">{tr("Yes")}</option><option value="Yes, with family">{tr("Yes, with family")}</option></select></label>}
      <label htmlFor="tv-notes">{tr("Interests, accessibility or dietary needs (optional)")}<textarea id="tv-notes" {...bind("notes")} /></label>
      <p className={"form-msg " + (msg ? (msg.ok ? "ok" : "err") : "")} role="status">{msg?.text ?? ""}</p>
      <button className="btn" type="submit" disabled={busy}>{tr("Save")}</button>
    </form>
  );
}

/** A small preview of what will be printed. */
function BadgePreview({ first, name, organization, role, kind }: { first: string; name: string; organization: string; role: string; kind: string }) {
  return (
    <div className="badge-preview" aria-label={useTexts().tr("Badge preview")}>
      <span className={"badge-band kind-" + kind}>{kind}</span>
      <b className="badge-first">{first}</b>
      <span>{name}</span>
      <span className="badge-org">{organization}</span>
      <span className="muted small">{role}</span>
    </div>
  );
}
