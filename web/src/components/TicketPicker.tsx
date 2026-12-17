// The ticket section of summit-2027.html when the tickets API is deployed: tier cards, the free registration form
// and the paid purchase (BuyFlow.tsx). Rendered to HTML at build time, so the
// tiers show without JavaScript; the forms need it.
import { useCallback, useEffect, useRef, useState, type SubmitEvent } from "react";
import BuyFlow, { citiesOf, clearDraft, loadDraft, Thanks, type Draft } from "./BuyFlow";
import { offers } from "../../../api/src/tiers";
import { api, ApiError, money, type TierView } from "../lib/api";

const EVENING = ["No", "Yes", "Yes, with family"];

interface Person { name: string; email: string; organization: string; role: string }
const blank = (): Person => ({ name: "", email: "", organization: "", role: "" });

function priceLabel(t: TierView) {
  if (t.mode === "free") return t.kind === "paid" && t.freeUntil
    ? `Free until ${new Date(t.freeUntil + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long" })}, then ${t.displayPrice}`
    : "Free";
  if (t.price) return `${money(t.price.amount, t.price.currency)} + tax`;
  return t.displayPrice;
}

/** `city` shows one city's passes only (its own page), without the city tabs. */
export default function TicketPicker({ initial, city: only }: { initial: TierView[]; city?: string }) {
  const [tiers, setTiers] = useState(initial);
  const [city, setCity] = useState(only ?? initial[0]?.city ?? "");
  const [open, setOpen] = useState<TierView | null>(null);
  const [buying, setBuying] = useState<{ tierId: string | null; cancelled: boolean } | null>(null);
  const [thanks, setThanks] = useState<{ d: Draft | null } | null>(null);
  const stopBuying = useCallback(() => setBuying(null), []);
  const endThanks = useCallback(() => setThanks(null), []);

  useEffect(() => {
    api<{ tiers: TierView[] }>("/tiers").then(r => setTiers(r.tiers)).catch(() => {});
    const q = new URLSearchParams(location.search);
    if (q.get("order")) {
      setThanks({ d: loadDraft() });
      clearDraft();
    } else if (q.get("checkout") === "cancelled") setBuying({ tierId: null, cancelled: true });
    if (q.get("order") || q.get("checkout")) history.replaceState(null, "", location.pathname + "#register");
    // "Get tickets" buttons elsewhere on the page open the purchase directly
    const start = (e: Event) => { e.preventDefault(); setBuying({ tierId: null, cancelled: false }); };
    const buttons = document.querySelectorAll("[data-buy]");
    buttons.forEach(b => b.addEventListener("click", start));
    return () => buttons.forEach(b => b.removeEventListener("click", start));
  }, []);

  const onSale = tiers.filter(t => t.mode === "free" || t.mode === "paid");
  const shown = onSale.filter(t => t.city === city || (only && t.city === "both"));
  return (
    <div className="tickets">
      {!only && <div className="city-tabs" role="tablist" aria-label="City">
        {citiesOf(onSale).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={city === id} className={city === id ? "on" : ""} onClick={() => setCity(id)}>{label}</button>
        ))}
      </div>}
      <div className="cards tier-cards">
        {shown.map(t => {
          const soldOut = t.remaining === 0;
          return (
            <div className="card tier" key={t.id}>
              <span className="tag">{t.cityName} · {t.dates}</span>
              <h3>{t.name}</h3>
              <p className="price">{priceLabel(t)}</p>
              {t.mode === "paid" && t.priceNote && <p className="save">{t.priceNote}</p>}
              <p>{t.summary}</p>
              {t.mode === "paid" && t.groupOffer && <p className="muted small">{offers.group.name}.</p>}
              {t.mode === "paid" && t.review && <p className="muted small">We check that you qualify after you pay, and refund you in full if you don’t.</p>}
              {t.remaining !== null && t.remaining > 0 && t.remaining <= 20 && <p className="muted small">Only {t.remaining} left</p>}
              <button className="btn" type="button" disabled={soldOut} onClick={() => (t.mode === "paid" ? setBuying({ tierId: t.id, cancelled: false }) : setOpen(t))}>
                {soldOut ? "Sold out" : t.mode === "paid" ? "Buy passes" : t.review ? "Apply" : "Register"}
              </button>
            </div>
          );
        })}
      </div>
      {open && <TierDialog tier={open} onClose={() => setOpen(null)} />}
      {buying && <BuyFlow tiers={only ? shown : onSale} city={city} {...buying} onClose={stopBuying} />}
      {thanks && <Thanks d={thanks.d} tier={tiers.find(t => t.id === thanks.d?.tierId)} onClose={endThanks} />}
    </div>
  );
}

function TierDialog({ tier, onClose }: { tier: TierView; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    const close = () => onClose();
    d.addEventListener("close", close);
    return () => d.removeEventListener("close", close);
  }, [onClose]);
  return (
    <dialog ref={ref} className="modal" aria-labelledby="tier-title" onClick={e => { if (e.target === ref.current) ref.current?.close(); }}>
      <RegisterForm tier={tier} close={() => ref.current?.close()} />
    </dialog>
  );
}

function Head({ title, close }: { title: string; close: () => void }) {
  return (
    <div className="dialog-head"><h3 id="tier-title">{title}</h3>
      <button type="button" className="dialog-close" aria-label="Close" onClick={close}>×</button></div>
  );
}

function Msg({ msg }: { msg: { text: string; ok: boolean } | null }) {
  return <p className={"form-msg " + (msg ? (msg.ok ? "ok" : "err") : "")} role="status">{msg?.text ?? ""}</p>;
}

function PersonFields({ p, set, prefix, emailLabel }: { p: Person; set: (p: Person) => void; prefix: string; emailLabel: string }) {
  const f = (k: keyof Person) => ({ value: p[k], onChange: (e: { target: { value: string } }) => set({ ...p, [k]: e.target.value }), required: true });
  return (
    <>
      <label htmlFor={prefix + "-name"}>Full name<input id={prefix + "-name"} autoComplete="name" {...f("name")} /></label>
      <label htmlFor={prefix + "-email"}>{emailLabel}<input id={prefix + "-email"} type="email" autoComplete="email" {...f("email")} /></label>
      <label htmlFor={prefix + "-org"}>Organization<input id={prefix + "-org"} autoComplete="organization" {...f("organization")} /></label>
      <label htmlFor={prefix + "-role"}>Job title or role<input id={prefix + "-role"} autoComplete="organization-title" {...f("role")} /></label>
    </>
  );
}

function RegisterForm({ tier, close }: { tier: TierView; close: () => void }) {
  const [p, setP] = useState<Person>(blank());
  const [phone, setPhone] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [days, setDays] = useState<string[]>(tier.days.length === 1 ? [tier.days[0].id] : []);
  const [evening, setEvening] = useState("No");
  const [notes, setNotes] = useState("");
  const [honey, setHoney] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!e.currentTarget.reportValidity()) return;
    if (!days.length) { setMsg({ text: "Please choose at least one day.", ok: false }); return; }
    setBusy(true); setMsg({ text: "Sending…", ok: true });
    try {
      const li = linkedin && !/^https?:\/\//i.test(linkedin) ? "https://" + linkedin : linkedin;
      const r = await api<{ number: string }>("/register", { method: "POST",
        json: { tierId: tier.id, _honey: honey, attendee: { ...p, phone, linkedin: li, days, evening, notes } } });
      setDone(r.number);
    } catch (err) {
      setMsg({ text: (err as ApiError).message, ok: false });
    } finally { setBusy(false); }
  }

  if (done) return (
    <div className="contact form-done">
      <Head title={tier.review ? "Thank you for applying" : "Thank you for registering"} close={close} />
      <p>Your registration number is <b>{done}</b>. {tier.review ? "We review each application and confirm by email; your ticket follows once it is approved." : "Your ticket is on its way by email."}</p>
      <button className="btn" type="button" onClick={close}>Close</button>
    </div>
  );
  return (
    <form className="contact" onSubmit={submit} noValidate={false}>
      <Head title={`${tier.review ? "Apply" : "Register"}: ${tier.name}`} close={close} />
      {tier.emailDomains.length > 0 && <p className="muted small">Register with your official email ({tier.emailDomains.join(", ")}).</p>}
      <PersonFields p={p} set={setP} prefix="rg" emailLabel="Work or university email" />
      <label htmlFor="rg-phone">Phone number<input id="rg-phone" type="tel" required autoComplete="tel" inputMode="tel" pattern="[0-9 +.\(\)\/\-]{7,25}" title="Digits, spaces and + ( ) - . / only" placeholder="+1 514 555 0123" value={phone} onChange={e => setPhone(e.target.value)} /></label>
      <label htmlFor="rg-linkedin">LinkedIn profile (optional)<input id="rg-linkedin" autoComplete="url" placeholder="https://www.linkedin.com/in/your-name" value={linkedin} onChange={e => setLinkedin(e.target.value)} /></label>
      <fieldset><legend>Days you will attend</legend>
        {tier.days.map(d => (
          <label className="check" key={d.id}><input type="checkbox" checked={days.includes(d.id)}
            onChange={e => setDays(e.target.checked ? [...days, d.id] : days.filter(x => x !== d.id))} /> {d.label}</label>
        ))}
      </fieldset>
      {!tier.online && <label htmlFor="rg-evening">Evening celebration
        <select id="rg-evening" value={evening} onChange={e => setEvening(e.target.value)}>{EVENING.map(o => <option key={o}>{o}</option>)}</select></label>}
      <label htmlFor="rg-notes">Interests, accessibility or dietary needs (optional)<textarea id="rg-notes" value={notes} onChange={e => setNotes(e.target.value)} /></label>
      <input type="text" className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={honey} onChange={e => setHoney(e.target.value)} />
      <Msg msg={msg} />
      <button className="btn" type="submit" disabled={busy}>{tier.review ? "Apply" : "Register"}</button>
      <p className="muted small">Your details are stored by ArchangX on Google Cloud in Canada and used only for this event. See the <a href="privacy.html">privacy policy</a>.</p>
    </form>
  );
}
