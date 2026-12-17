// The paid purchase: a full-screen dialog that asks one thing at a time, then opens Stripe Checkout.
//   pass -> name -> contact -> is it for you? -> work -> one step per other attendee -> proof (reduced prices) -> review -> Stripe
// The answers stay in this browser tab (sessionStorage) until the purchase is done, so closing the dialog, or going
// back from Stripe, loses nothing. The API checks everything again.
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { emailProblem, freePasses, offers, tiersOf } from "../../../api/src/tiers";
import { api, ApiError, money, type TierView } from "../lib/api";

interface Person { name: string; email: string; organization: string; role: string }
export interface Draft {
  tierId: string; qty: number; attending: boolean | null; role: string; others: Person[]; proof: string;
  buyer: { name: string; email: string; phone: string; organization: string };
}
type Errors = Record<string, string>;

const KEY = "ms27-purchase";
const PHONE = /^[0-9 +.()/-]{7,25}$/;
const empty = (): Draft => ({ tierId: "", qty: 1, attending: null, role: "", others: [], proof: "", buyer: { name: "", email: "", phone: "", organization: "" } });

export function loadDraft(): Draft | null {
  try { const d = JSON.parse(sessionStorage.getItem(KEY) ?? "null"); return d?.buyer && Array.isArray(d.others) ? { ...empty(), ...d } : null; } catch { return null; }
}
const saveDraft = (d: Draft) => { try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage is off: not kept */ } };
export const clearDraft = () => { try { sessionStorage.removeItem(KEY); } catch { /* nothing kept */ } };

const othersCount = (d: Draft) => d.qty - (d.attending ? 1 : 0);
const other = (d: Draft, i: number): Person => d.others[i] ?? { name: "", email: "", organization: d.buyer.organization, role: "" };
const stepsOf = (d: Draft) => ["pass", "name", "contact", "attending", "work",
  ...(d.attending === null ? [] : Array.from({ length: othersCount(d) }, (_, i) => `guest-${i}`)), ...(tiersOf(d.tierId)[0]?.proof ? ["proof"] : []), "review"];
const attendeesOf = (d: Draft): Person[] => [
  ...(d.attending ? [{ name: d.buyer.name, email: d.buyer.email, organization: d.buyer.organization, role: d.role }] : []),
  ...Array.from({ length: othersCount(d) }, (_, i) => other(d, i))];
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const freeOf = (t: TierView | undefined, qty: number) => (t?.groupOffer ? freePasses(qty) : 0);
const maxQty = (t: TierView) => Math.min(t.maxPerOrder, t.remaining ?? t.maxPerOrder);

/** What is missing or wrong on one step; empty when the buyer can go on. */
function check(step: string, d: Draft, tier: TierView | undefined): Errors {
  const e: Errors = {};
  const need = (k: string, v: string, text: string) => { if (!v.trim()) e[k] = text; };
  const mail = (k: string, v: string) => {
    const t = tiersOf(d.tierId)[0], p = t ? emailProblem(t, v.trim()) : null;
    if (p) e[k] = p;
  };
  if (step === "pass") {
    if (!tier) e.tier = "Please choose a pass.";
    else if (d.qty > maxQty(tier)) e.tier = maxQty(tier) ? `Only ${maxQty(tier)} left for this pass.` : "This pass is sold out.";
  }
  if (step === "name") need("name", d.buyer.name, "Please enter your name.");
  if (step === "contact") {
    mail("email", d.buyer.email);
    if (!PHONE.test(d.buyer.phone.trim())) e.phone = "Please enter a phone number: digits, spaces and + ( ) - . / only.";
  }
  if (step === "attending" && d.attending === null) e.attending = "Please choose one.";
  if (step === "work") {
    need("organization", d.buyer.organization, "Please enter your organization.");
    if (d.attending) need("role", d.role, "Please enter your job title or role.");
  }
  if (step === "proof") need("proof", d.proof, "Please tell us, so that we can confirm your pass.");
  if (step.startsWith("guest-")) {
    const i = Number(step.slice(6)), p = other(d, i);
    need("name", p.name, "Please enter their name.");
    mail("email", p.email);
    const taken = [...(d.attending ? [d.buyer.email] : []), ...Array.from({ length: i }, (_, j) => other(d, j).email)];
    if (!e.email && taken.some(t => same(t, p.email))) e.email = "Each attendee needs their own email address.";
    need("organization", p.organization, "Please enter their organization.");
    need("role", p.role, "Please enter their job title or role.");
  }
  return e;
}
const bad = (e: Errors) => Object.keys(e).length > 0;

/** The cities these passes are for, as [id, name]. */
export const citiesOf = (tiers: TierView[]) => [...new Map(tiers.map(t => [t.city, t.cityName]))];

function Field({ id, label, error, hint, ...input }: { id: string; label: string; error?: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={"buy-field" + (error ? " bad" : "")}>
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={!!error} aria-describedby={error || hint ? id + "-note" : undefined} {...input} />
      {(error || hint) && <p id={id + "-note"} className={error ? "buy-error" : "buy-hint"}>{error || hint}</p>}
    </div>
  );
}

function FullScreen({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!, root = document.documentElement, before = root.style.overflow;
    if (!d.open) d.showModal();
    root.style.overflow = "hidden"; // the page behind must not scroll
    d.addEventListener("close", onClose);
    return () => { root.style.overflow = before; d.removeEventListener("close", onClose); };
  }, [onClose]);
  return <dialog ref={ref} className="buy" aria-label={label}>{children}</dialog>;
}
const closeDialog = (e: { currentTarget: HTMLElement }) => e.currentTarget.closest("dialog")?.close();
const CloseButton = () => <button type="button" className="buy-x" aria-label="Close" onClick={closeDialog}>×</button>;

/** `city` is shown first; the buyer can switch when `tiers` has passes for both. */
export default function BuyFlow({ tiers, city: start, tierId, cancelled, onClose }: { tiers: TierView[]; city: string; tierId: string | null; cancelled: boolean; onClose: () => void }) {
  const paid = tiers.filter(t => t.mode === "paid");
  const tierOf = (d: Draft) => paid.find(t => t.id === d.tierId);
  const [d, setD] = useState<Draft>(() => {
    const kept = loadDraft() ?? empty();
    return tierId ? { ...kept, tierId } : kept;
  });
  const tier = tierOf(d);
  const [city, setCity] = useState(tier?.city ?? start);
  const [step, setStep] = useState(() => (cancelled && !stepsOf(d).some(s => bad(check(s, d, tierOf(d)))) ? "review" : "pass"));
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const form = useRef<HTMLFormElement>(null);

  const steps = stepsOf(d), at = Math.max(0, steps.indexOf(step));
  const change = (patch: Partial<Draft>) => {
    const next = { ...d, ...patch };
    setD(next); saveDraft(next); setErrors({});
    return next;
  };
  const buyer = (k: keyof Draft["buyer"]) => ({
    value: d.buyer[k], onChange: (e: { target: { value: string } }) => { change({ buyer: { ...d.buyer, [k]: e.target.value } }); },
  });

  useEffect(() => { // each step starts at its first field, or at its heading when there is nothing to type
    const f = form.current;
    f?.closest("dialog")?.scrollTo(0, 0);
    (f?.querySelector<HTMLElement>("[data-first]") ?? f?.querySelector<HTMLElement>("h2"))?.focus({ preventScroll: true });
  }, [step]);
  useEffect(() => { // the browser's Back button from Stripe can show this page exactly as it was left
    const back = () => setBusy(false);
    addEventListener("pageshow", back);
    return () => removeEventListener("pageshow", back);
  }, []);

  function go(to: string) { setErrors({}); setProblem(""); setStep(to); }
  function next(from = d) {
    const e = check(step, from, tierOf(from));
    if (bad(e)) {
      setErrors(e);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    const list = stepsOf(from);
    go(list[list.indexOf(step) + 1]);
  }
  async function pay() {
    const wrong = steps.find(s => bad(check(s, d, tier)));
    if (wrong) { go(wrong); setErrors(check(wrong, d, tier)); return; }
    setBusy(true); setProblem("");
    try {
      const r = await api<{ url: string }>("/checkout", { method: "POST", json: { tierId: d.tierId, quantity: d.qty, buyer: d.buyer, proof: d.proof, attendees: attendeesOf(d) } });
      location.assign(r.url);
    } catch (e) { setProblem((e as ApiError).message); setBusy(false); }
  }

  const free = freeOf(tier, d.qty), bundle = tier?.city === "both";
  const total = tier?.price ? money(tier.price.amount * (d.qty - free), tier.price.currency) : null;
  const group = offers.group.buy + offers.group.free; // passes in one "buy 4, get the 5th free"
  const first = d.buyer.name.trim().split(/\s+/)[0];

  let body: ReactNode;
  if (step === "pass") body = (
    <>
      <h2 tabIndex={-1}>Choose your pass</h2>
      {citiesOf(paid).length > 1 && <div className="city-tabs" role="group" aria-label="City">
        {citiesOf(paid).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={city === id} className={city === id ? "on" : ""}
            onClick={() => { setCity(id); if (tier?.city !== id) change({ tierId: "" }); }}>{label}</button>
        ))}
      </div>}
      <fieldset className="buy-passes"><legend className="sr-only">Pass</legend>
        {paid.filter(t => t.city === city).map(t => {
          const gone = t.remaining === 0;
          return (
            <label key={t.id} className={"buy-pass" + (gone ? " gone" : "")}>
              <input type="radio" name="tier" value={t.id} checked={d.tierId === t.id} disabled={gone}
                onChange={() => { change({ tierId: t.id, qty: Math.max(1, Math.min(d.qty, maxQty(t))) }); }} />
              <span><b>{t.name}</b><small>{t.summary.split(". ")[0].replace(/\.$/, "")}</small></span>
              <span className="buy-price"><b>{gone ? "Sold out" : t.price ? money(t.price.amount, t.price.currency) : t.displayPrice}</b>
                {!gone && t.priceNote && <small>{t.priceNote.split(",")[0]}</small>}</span>
            </label>
          );
        })}
      </fieldset>
      <div className="buy-qty">
        <span id="buy-qty-label">{bundle ? "How many people?" : "How many passes?"}</span>
        <div role="group" aria-labelledby="buy-qty-label">
          <button type="button" aria-label="One less" disabled={d.qty <= 1} onClick={() => { change({ qty: d.qty - 1 }); }}>−</button>
          <output aria-live="polite">{d.qty}</output>
          <button type="button" aria-label="One more" disabled={!tier || d.qty >= maxQty(tier)} onClick={() => { change({ qty: d.qty + 1 }); }}>+</button>
        </div>
      </div>
      {tier?.groupOffer && maxQty(tier) >= group && <p className="buy-hint" aria-live="polite">{(d.qty + offers.group.free) % group === 0 && d.qty < maxQty(tier)
        ? "Add one more: it’s free." : free ? `${offers.group.name}: ${free === 1 ? "one of these is free" : `${free} of these are free`}.` : `${offers.group.name}.`}</p>}
      {tier?.proof && <p className="buy-hint">We check that you qualify for this price after you pay, and refund you in full if you don’t.</p>}
      <p className="buy-error buy-slot" role="alert">{errors.tier}</p>
    </>
  );
  else if (step === "name") body = (
    <>
      <h2 tabIndex={-1}>What’s your name?</h2>
      <Field id="buy-name" label="Full name" data-first autoComplete="name" maxLength={120} error={errors.name} {...buyer("name")} />
    </>
  );
  else if (step === "contact") body = (
    <>
      <h2 tabIndex={-1}>{first ? `Nice to meet you, ${first}.` : "Nice to meet you."} How can we reach you?</h2>
      <Field id="buy-email" label="Work or university email" type="email" data-first autoComplete="email" maxLength={254}
        hint="Your receipt goes here. Personal addresses such as Gmail are not accepted." error={errors.email} {...buyer("email")} />
      <Field id="buy-phone" label="Phone number" type="tel" autoComplete="tel" maxLength={25} placeholder="+1 416 555 0123" error={errors.phone} {...buyer("phone")} />
    </>
  );
  else if (step === "attending") body = (
    <>
      <h2 tabIndex={-1}>{d.qty === 1 ? (bundle ? "Are these passes for you?" : "Is this pass for you?") : "Is one of these passes for you?"}</h2>
      <div className="buy-choices">
        {([[true, "Yes, I’m attending"], [false, d.qty === 1 ? `No, ${bundle ? "they’re" : "it’s"} for someone else` : "No, they’re all for others"]] as const).map(([v, label]) => (
          <button key={label} type="button" aria-pressed={d.attending === v} onClick={() => next(change({ attending: v }))}>{label}<span aria-hidden="true">→</span></button>
        ))}
      </div>
      {errors.attending && <p className="buy-error" role="alert">{errors.attending}</p>}
    </>
  );
  else if (step === "work") body = (
    <>
      <h2 tabIndex={-1}>Where do you work or study?</h2>
      <Field id="buy-org" label="Organization" data-first autoComplete="organization" maxLength={160} error={errors.organization} {...buyer("organization")} />
      {d.attending && <Field id="buy-role" label="Job title or role" autoComplete="organization-title" maxLength={120} hint="Printed on your badge."
        error={errors.role} value={d.role} onChange={e => { change({ role: e.target.value }); }} />}
    </>
  );
  else if (step.startsWith("guest-")) {
    const i = Number(step.slice(6)), p = other(d, i), n = othersCount(d);
    const set = (k: keyof Person) => ({ value: p[k], onChange: (e: { target: { value: string } }) => {
      change({ others: Array.from({ length: Math.max(n, d.others.length) }, (_, j) => (j === i ? { ...p, [k]: e.target.value } : other(d, j))) });
    } });
    body = (
      <>
        <h2 tabIndex={-1}>{n === 1 ? (d.attending ? "Who’s coming with you?" : "Who is the pass for?") : `Guest ${i + 1} of ${n}`}</h2>
        <p>We email them their own ticket with a QR code.</p>
        <Field id="buy-g-name" label="Full name" data-first autoComplete="off" maxLength={120} error={errors.name} {...set("name")} />
        <Field id="buy-g-email" label="Work or university email" type="email" autoComplete="off" maxLength={254} error={errors.email} {...set("email")} />
        <div className="buy-two">
          <Field id="buy-g-org" label="Organization" autoComplete="off" maxLength={160} error={errors.organization} {...set("organization")} />
          <Field id="buy-g-role" label="Job title or role" autoComplete="off" maxLength={120} error={errors.role} {...set("role")} />
        </div>
      </>
    );
  } else if (step === "proof") body = (
    <>
      <h2 tabIndex={-1}>Help us confirm your price</h2>
      <p>{tier?.proof}.{d.qty > 1 && " Please answer for everyone on this order."}</p>
      <div className={"buy-field" + (errors.proof ? " bad" : "")}>
        <label htmlFor="buy-proof">Your answer</label>
        <textarea id="buy-proof" data-first rows={4} maxLength={600} aria-invalid={!!errors.proof} aria-describedby="buy-proof-note"
          value={d.proof} onChange={e => { change({ proof: e.target.value }); }} />
        <p id="buy-proof-note" className={errors.proof ? "buy-error" : "buy-hint"}>{errors.proof || "We check this before we send the tickets. If you don’t qualify, we refund you in full."}</p>
      </div>
    </>
  );
  else body = (
    <>
      <h2 tabIndex={-1}>Everything right?</h2>
      {cancelled && !problem && <p className="buy-note" role="status">You haven’t paid, and nothing was charged. Your details are still here.</p>}
      <dl className="buy-review">
        <div><dt>Pass</dt><dd><b>{tier?.name}</b> × {d.qty}<br /><span>{tier?.dates}</span></dd>
          <button type="button" onClick={() => go("pass")}>Edit<span className="sr-only"> pass</span></button></div>
        <div><dt>Receipt to</dt><dd><b>{d.buyer.name}</b><br /><span>{d.buyer.email} · {d.buyer.phone}</span></dd>
          <button type="button" onClick={() => go("name")}>Edit<span className="sr-only"> your details</span></button></div>
        {attendeesOf(d).map((p, i) => (
          <div key={i}><dt>{d.qty === 1 ? "Attendee" : `Attendee ${i + 1}`}</dt><dd><b>{p.name}</b><br /><span>{p.email} · {p.role}, {p.organization}</span></dd>
            <button type="button" onClick={() => go(d.attending ? (i === 0 ? "work" : `guest-${i - 1}`) : `guest-${i}`)}>Edit<span className="sr-only"> attendee {i + 1}</span></button></div>
        ))}
        {tier?.proof && <div><dt>Your answer</dt><dd><span>{d.proof}</span></dd>
          <button type="button" onClick={() => go("proof")}>Edit<span className="sr-only"> your answer</span></button></div>}
        {free > 0 && tier?.price && <div><dt>Offer</dt><dd><b>{offers.group.name}</b><br /><span>You save {money(tier.price.amount * free, tier.price.currency)}</span></dd></div>}
        {total && <div className="buy-total"><dt>Total</dt><dd><b>{total}</b> <span>+ tax</span></dd></div>}
      </dl>
      <p className="buy-hint">{free || bundle ? "Promo codes can’t be added to an offer." : "Have a promo code? Enter it on the next page."} We hold your {d.qty === 1 ? "seat" : "seats"} for 35 minutes while you pay. Stripe handles
        the payment; we never see your card number. <a href="privacy.html" target="_blank">Privacy policy</a></p>
      {problem && <p className="buy-error" role="alert">{problem}</p>}
    </>
  );

  return (
    <FullScreen label="Buy Summit passes" onClose={onClose}>
      <div className="buy-progress" role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1}>
        <i style={{ width: `${((at + 1) / steps.length) * 100}%` }} /></div>
      <div className="buy-top">
        {at > 0 ? <button type="button" className="buy-back" disabled={busy} onClick={() => go(steps[at - 1])}>← Back</button> : <span />}
        <span className="buy-brand">Metatron Summit 2027</span>
        <CloseButton />
      </div>
      <form ref={form} className="buy-body" noValidate onSubmit={e => { e.preventDefault(); if (busy) return; if (step === "review") void pay(); else next(); }}>
        <div className="buy-step" key={step}>
          {body}
          {step !== "attending" && <button className="btn buy-go" type="submit" disabled={busy}>{step !== "review" ? "Continue" : busy ? "Opening secure payment…" : "Continue to payment"}</button>}
          {!["attending", "review", "pass", "proof"].includes(step) && <p className="buy-enter" aria-hidden="true">or press <b>Enter ↵</b></p>}
        </div>
      </form>
      {step !== "review" && <div className="buy-sum"><span>{tier ? `${tier.name} × ${d.qty}` : "No pass chosen yet"}</span>{tier && <b>{total ? `${total} + tax` : tier.displayPrice}</b>}</div>}
    </FullScreen>
  );
}

/** After Stripe: what happens next. `d` is what this tab remembers of the purchase, if anything. */
export function Thanks({ d, tier, onClose }: { d: Draft | null; tier: TierView | undefined; onClose: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <FullScreen label="Order received" onClose={onClose}>
      <div className="buy-progress"><i style={{ width: "100%" }} /></div>
      <div className="buy-top"><span /><span className="buy-brand">Metatron Summit 2027</span><CloseButton /></div>
      <div className="buy-body">
        <div className="buy-step">
          <span className="buy-tick" aria-hidden="true">✓</span>
          <h2 ref={title} tabIndex={-1}>{d?.attending && !tier?.review ? "You’re in." : "Order received."} <span className="flame-text">Thank you!</span></h2>
          {tier && d && <p><b>{tier.name} × {d.qty}</b><br />{tier.cityName}, {tier.dates}</p>}
          <ol className="buy-next">
            <li><b>Your receipt</b> comes from Stripe{d ? `, to ${d.buyer.email}` : " by email"}.</li>
            {tier?.review && <li><b>We check</b> that everyone qualifies for this price. If someone doesn’t, we refund their pass in full.</li>}
            <li><b>Tickets</b> {tier?.review ? "then go" : "go"} to each attendee by email, with a QR code for the door.</li>
            <li><b>Badge details:</b> each attendee can check their badge and add their days and dietary needs from the link in that email.</li>
          </ol>
          <button className="btn buy-go" type="button" onClick={closeDialog}>Back to the Summit</button>
          <p className="buy-hint">Nothing after an hour? Check your spam folder, then write to <a href="mailto:contact@archangx.com">contact@archangx.com</a>.</p>
        </div>
      </div>
    </FullScreen>
  );
}
