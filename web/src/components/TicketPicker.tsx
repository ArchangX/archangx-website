// The ticket section of summit-2027.html when the tickets API is deployed: tier cards, the free registration form
// and the paid checkout form (which sends the buyer to Stripe Checkout). Rendered to HTML at build time, so the
// tiers show without JavaScript; the forms need it.
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { api, ApiError, money, type TierView } from "../lib/api";

const EVENING = ["No", "Yes", "Yes, with family"];
const CITY_TABS = [["all", "All"], ["toronto", "Toronto"], ["montreal", "Montreal"]] as const;

interface Person { name: string; email: string; organization: string; role: string }
const blank = (): Person => ({ name: "", email: "", organization: "", role: "" });

function priceLabel(t: TierView) {
  if (t.mode === "free") return t.kind === "paid" && t.freeUntil
    ? `Free until ${new Date(t.freeUntil + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long" })}, then ${t.displayPrice}`
    : "Free";
  if (t.price) return `${money(t.price.amount, t.price.currency)} + tax`;
  return t.displayPrice;
}

export default function TicketPicker({ initial }: { initial: TierView[] }) {
  const [tiers, setTiers] = useState(initial);
  const [city, setCity] = useState<string>("all");
  const [open, setOpen] = useState<TierView | null>(null);
  const [thanks, setThanks] = useState<string | null>(null);

  useEffect(() => {
    api<{ tiers: TierView[] }>("/tiers").then(r => setTiers(r.tiers)).catch(() => {});
    const q = new URLSearchParams(location.search);
    if (q.get("order")) {
      setThanks("Thank you: your payment went through. Your order confirmation and Stripe receipt are on their way by email, and each attendee receives their own ticket with a QR code.");
      history.replaceState(null, "", location.pathname + "#register");
    }
  }, []);

  const shown = tiers.filter(t => (t.mode === "free" || t.mode === "paid") && (city === "all" || t.city === city));
  return (
    <div className="tickets">
      {thanks && <div className="notice ok" role="status"><b>Order received</b><p>{thanks}</p></div>}
      <div className="city-tabs" role="tablist" aria-label="City">
        {CITY_TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={city === id} className={city === id ? "on" : ""} onClick={() => setCity(id)}>{label}</button>
        ))}
      </div>
      <div className="cards tier-cards">
        {shown.map(t => {
          const soldOut = t.remaining === 0;
          return (
            <div className="card tier" key={t.id}>
              <span className="tag">{t.cityName} · {t.dates}</span>
              <h3>{t.name}</h3>
              <p className="price">{priceLabel(t)}</p>
              <p>{t.summary}</p>
              {t.remaining !== null && t.remaining > 0 && t.remaining <= 20 && <p className="muted small">Only {t.remaining} left</p>}
              <button className="btn" type="button" disabled={soldOut} onClick={() => setOpen(t)}>
                {soldOut ? "Sold out" : t.mode === "paid" ? "Buy passes" : "Register"}
              </button>
            </div>
          );
        })}
      </div>
      {open && <TierDialog tier={open} onClose={() => setOpen(null)} />}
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
      {tier.mode === "paid" ? <BuyForm tier={tier} close={() => ref.current?.close()} /> : <RegisterForm tier={tier} close={() => ref.current?.close()} />}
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
      <Head title="Thank you for registering" close={close} />
      <p>Your registration number is <b>{done}</b>. {tier.review ? "We review each registration and confirm by email; your ticket with its QR code follows once it is approved." : "Your ticket is on its way by email."}</p>
      <button className="btn" type="button" onClick={close}>Close</button>
    </div>
  );
  return (
    <form className="contact" onSubmit={submit} noValidate={false}>
      <Head title={`Register: ${tier.name}`} close={close} />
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
      <label htmlFor="rg-evening">Evening celebration
        <select id="rg-evening" value={evening} onChange={e => setEvening(e.target.value)}>{EVENING.map(o => <option key={o}>{o}</option>)}</select></label>
      <label htmlFor="rg-notes">Interests, accessibility or dietary needs (optional)<textarea id="rg-notes" value={notes} onChange={e => setNotes(e.target.value)} /></label>
      <input type="text" className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={honey} onChange={e => setHoney(e.target.value)} />
      <Msg msg={msg} />
      <button className="btn" type="submit" disabled={busy}>Register</button>
      <p className="muted small">Your details are stored by ArchangX on Google Cloud in Canada and used only for this event. See the <a href="privacy.html">privacy policy</a>.</p>
    </form>
  );
}

function BuyForm({ tier, close }: { tier: TierView; close: () => void }) {
  const [qty, setQty] = useState(1);
  const [buyer, setBuyer] = useState({ name: "", email: "", organization: "", phone: "" });
  const [people, setPeople] = useState<Person[]>([blank()]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const setQuantity = (n: number) => {
    setQty(n);
    setPeople(ps => Array.from({ length: n }, (_, i) => ps[i] ?? blank()));
  };
  const meAsFirst = () => setPeople(ps => [{ ...ps[0], name: buyer.name, email: buyer.email, organization: buyer.organization }, ...ps.slice(1)]);

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!e.currentTarget.reportValidity()) return;
    setBusy(true); setMsg({ text: "Opening the secure payment page…", ok: true });
    try {
      const r = await api<{ url: string }>("/checkout", { method: "POST", json: { tierId: tier.id, quantity: qty, buyer, attendees: people } });
      location.assign(r.url);
    } catch (err) {
      setMsg({ text: (err as ApiError).message, ok: false });
      setBusy(false);
    }
  }

  const unit = tier.price ? money(tier.price.amount, tier.price.currency) : tier.displayPrice;
  return (
    <form className="contact" onSubmit={submit}>
      <Head title={`Buy: ${tier.name}`} close={close} />
      <p className="muted small">{unit} per pass, plus tax. Promo codes are entered on the payment page. Stripe emails the receipt.</p>
      <label htmlFor="by-qty">Number of passes
        <select id="by-qty" value={qty} onChange={e => setQuantity(Number(e.target.value))}>
          {Array.from({ length: tier.maxPerOrder }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
        </select></label>
      <fieldset><legend>Buyer (receives the receipt)</legend>
        <label htmlFor="by-name">Full name<input id="by-name" required autoComplete="name" value={buyer.name} onChange={e => setBuyer({ ...buyer, name: e.target.value })} /></label>
        <label htmlFor="by-email">Work email<input id="by-email" type="email" required autoComplete="email" value={buyer.email} onChange={e => setBuyer({ ...buyer, email: e.target.value })} /></label>
        <label htmlFor="by-org">Organization<input id="by-org" required autoComplete="organization" value={buyer.organization} onChange={e => setBuyer({ ...buyer, organization: e.target.value })} /></label>
        <label htmlFor="by-phone">Phone number<input id="by-phone" type="tel" required autoComplete="tel" inputMode="tel" pattern="[0-9 +.\(\)\/\-]{7,25}" title="Digits, spaces and + ( ) - . / only" placeholder="+1 514 555 0123" value={buyer.phone} onChange={e => setBuyer({ ...buyer, phone: e.target.value })} /></label>
      </fieldset>
      {people.map((p, i) => (
        <fieldset key={i}><legend>Attendee {i + 1}{qty > 1 ? ` of ${qty}` : ""}</legend>
          {i === 0 && <button type="button" className="btn ghost small-btn" onClick={meAsFirst}>I am attending: copy my details</button>}
          <PersonFields p={p} set={np => setPeople(ps => ps.map((x, j) => (j === i ? np : x)))} prefix={`at${i}`} emailLabel="Work or university email (the ticket is sent here)" />
        </fieldset>
      ))}
      <Msg msg={msg} />
      <button className="btn" type="submit" disabled={busy}>Continue to payment</button>
      <p className="muted small">Payment is handled by Stripe; ArchangX never sees your card number. Each attendee can check their badge and add their days and dietary needs from the link in their email. See the <a href="privacy.html">privacy policy</a>.</p>
    </form>
  );
}
