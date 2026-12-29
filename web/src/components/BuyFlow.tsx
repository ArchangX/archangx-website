// Getting a pass: a full-screen dialog that asks one thing at a time. A paid pass then opens Stripe Checkout:
//   pass -> name -> contact -> is it for you? -> work -> one step per other attendee -> proof (reduced prices) -> review -> Stripe
// A free one (by application, or while registration is free) is for one person and is sent to our API:
//   pass -> name -> contact -> work -> days -> proof -> review -> sent
// The answers stay in this browser tab (sessionStorage) until it is done, so closing the dialog, or going
// back from Stripe, loses nothing. The API checks everything again.
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { emailProblem, getTier, groupDiscounts, groupPercent, lessPercent } from "../../../api/src/tiers";
import { api, ApiError, money as moneyIn, type TierView } from "../lib/api";
import { useTexts } from "../i18n/react";

interface Person { name: string; email: string; organization: string; role: string }
export interface Draft {
  tierId: string; qty: number; attending: boolean | null; role: string; others: Person[]; proof: string;
  /** The promo code applied, if any. */
  code: string;
  linkedin: string; days: string[]; evening: string; notes: string; // free passes only: paying attendees add these from their ticket
  buyer: { name: string; email: string; phone: string; organization: string };
}
type Errors = Record<string, string>;

const KEY = "ms27-purchase";
const EVENING = ["No", "Yes", "Yes, with family"] as const; // sent to the API in English
const LINKEDIN = /^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\//i;
const PHONE = /^[0-9 +.()/-]{7,25}$/;
const empty = (): Draft => ({ tierId: "", qty: 1, attending: null, role: "", others: [], proof: "", code: "", linkedin: "", days: [], evening: "No", notes: "", buyer: { name: "", email: "", phone: "", organization: "" } });

export function loadDraft(): Draft | null {
  try { const d = JSON.parse(sessionStorage.getItem(KEY) ?? "null"); return d?.buyer && Array.isArray(d.others) ? { ...empty(), ...d } : null; } catch { return null; }
}
const saveDraft = (d: Draft) => { try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage is off: not kept */ } };
export const clearDraft = () => { try { sessionStorage.removeItem(KEY); } catch { /* nothing kept */ } };

const othersCount = (d: Draft) => d.qty - (d.attending ? 1 : 0);
const other = (d: Draft, i: number): Person => d.others[i] ?? { name: "", email: "", organization: d.buyer.organization, role: "" };
/** Free passes are applied for (or registered for); the others are bought. */
const isFree = (t: TierView | undefined) => t?.mode === "free";
const linkOf = (d: Draft) => { const l = d.linkedin.trim(); return l && !/^https?:/i.test(l) ? "https://" + l : l; };
const daysOf = (d: Draft, t: TierView) => t.days.filter(x => d.days.includes(x.id));
const stepsOf = (d: Draft, t: TierView | undefined) => isFree(t) ? ["pass", "name", "contact", "work", "days", ...(t!.proof ? ["proof"] : []), "review"]
  : ["pass", "name", "contact", "attending", "work",
  ...(d.attending === null ? [] : Array.from({ length: othersCount(d) }, (_, i) => `guest-${i}`)), ...(t?.proof ? ["proof"] : []), "review"];
const attendeesOf = (d: Draft): Person[] => [
  ...(d.attending ? [{ name: d.buyer.name, email: d.buyer.email, organization: d.buyer.organization, role: d.role }] : []),
  ...Array.from({ length: othersCount(d) }, (_, i) => other(d, i))];
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const maxQty = (t: TierView) => Math.min(t.maxPerOrder, t.remaining ?? t.maxPerOrder);

/** What is missing or wrong on one step, in English (shown through err()); empty when the buyer can go on. */
function check(step: string, d: Draft, tier: TierView | undefined): Errors {
  const e: Errors = {};
  const need = (k: string, v: string, text: string) => { if (!v.trim()) e[k] = text; };
  const mail = (k: string, v: string) => {
    const t = getTier(d.tierId), p = t ? emailProblem(t, v.trim()) : null;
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
    if (d.attending || isFree(tier)) need("role", d.role, "Please enter your job title or role.");
    if (isFree(tier) && d.linkedin.trim() && !LINKEDIN.test(linkOf(d))) e.linkedin = "Please enter a LinkedIn link (https://www.linkedin.com/in/…) or leave it empty.";
  }
  if (step === "days" && tier && !daysOf(d, tier).length) e.days = "Please choose at least one.";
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
  const { err } = useTexts();
  return (
    <div className={"buy-field" + (error ? " bad" : "")}>
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={!!error} aria-describedby={error || hint ? id + "-note" : undefined} {...input} />
      {(error || hint) && <p id={id + "-note"} className={error ? "buy-error" : "buy-hint"}>{err(error) || hint}</p>}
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
const CloseButton = () => <button type="button" className="buy-x" aria-label={useTexts().tr("Close")} onClick={closeDialog}>×</button>;

/** `city` is shown first; the buyer can switch when `tiers` has passes for both. `onSent`: a free pass was applied for. */
export default function BuyFlow({ tiers, city: start, tierId, cancelled, onClose, onSent }: { tiers: TierView[]; city: string; tierId: string | null; cancelled: boolean;
  onClose: () => void; onSent: (d: Draft, number: string) => void }) {
  const { lang, tr, err } = useTexts();
  const money = (cents: number, currency: string) => moneyIn(cents, currency, lang);
  const tierOf = (d: Draft) => tiers.find(t => t.id === d.tierId);
  const [d, setD] = useState<Draft>(() => {
    const kept = loadDraft() ?? empty();
    const t = tierId ? tiers.find(x => x.id === tierId) : undefined;
    return t ? { ...kept, tierId: t.id, qty: Math.max(1, Math.min(kept.qty, maxQty(t))) } : kept;
  });
  const tier = tierOf(d);
  const [city, setCity] = useState(tier?.city ?? start);
  const [step, setStep] = useState(() => (cancelled && !stepsOf(d, tierOf(d)).some(s => bad(check(s, d, tierOf(d)))) ? "review" : "pass"));
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [promo, setPromo] = useState<{ code: string; saved: number } | null>(null);
  const [codeText, setCodeText] = useState("");
  const [codeError, setCodeError] = useState("");
  const [checking, setChecking] = useState(false);
  const [honey, setHoney] = useState(""); // filled in only by bots
  const form = useRef<HTMLFormElement>(null);

  const apply = isFree(tier);
  const steps = stepsOf(d, tier), at = Math.max(0, steps.indexOf(step));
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
  useEffect(() => { // a code kept from before is checked again: the pass, the number or the people may have changed
    setPromo(null); setCodeError("");
    if (step === "review" && d.code) void applyCode(d.code);
  }, [step]);
  useEffect(() => { // the browser's Back button from Stripe can show this page exactly as it was left
    const back = () => setBusy(false);
    addEventListener("pageshow", back);
    return () => removeEventListener("pageshow", back);
  }, []);

  async function applyCode(code: string) {
    if (!code.trim()) { setCodeError("Please enter a promo code."); return; }
    setChecking(true); setCodeError("");
    try {
      const r = await api<{ code: string; saved: number }>("/promo", { method: "POST", json: { code: code.trim(), tierId: d.tierId, quantity: d.qty, emails: attendeesOf(d).map(p => p.email.trim()) } });
      setPromo(r); setCodeText(""); change({ code: r.code });
    } catch (e) { setPromo(null); setCodeText(code); setCodeError((e as ApiError).message); change({ code: "" }); }
    setChecking(false);
  }
  function go(to: string) { setErrors({}); setProblem(""); setStep(to); }
  function next(from = d) {
    const e = check(step, from, tierOf(from));
    if (bad(e)) {
      setErrors(e);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    const list = stepsOf(from, tierOf(from));
    go(list[list.indexOf(step) + 1]);
  }
  async function finish() {
    const wrong = steps.find(s => bad(check(s, d, tier)));
    if (wrong) { go(wrong); setErrors(check(wrong, d, tier)); return; }
    setBusy(true); setProblem("");
    try {
      if (apply) {
        const r = await api<{ number: string }>("/register", { method: "POST", json: { tierId: d.tierId, _honey: honey, lang, proof: d.proof, attendee: {
          ...d.buyer, role: d.role, linkedin: linkOf(d), days: daysOf(d, tier!).map(x => x.id), evening: tier!.online ? "No" : d.evening, notes: d.notes } } });
        onSent(d, r.number);
        return;
      }
      const r = await api<{ url: string }>("/checkout", { method: "POST", json: { tierId: d.tierId, quantity: d.qty, buyer: d.buyer, proof: d.proof, code: promo?.code, attendees: attendeesOf(d), lang } });
      location.assign(r.url);
    } catch (e) { setProblem((e as ApiError).message); setBusy(false); }
  }

  // a promo code replaces the group discount: the API accepts it only when it saves more
  const percent = apply || promo ? 0 : groupPercent(d.qty), full = (tier?.price?.amount ?? 0) * d.qty;
  const saved = promo ? promo.saved : tier?.price ? full - lessPercent(tier.price.amount, percent) * d.qty : 0;
  const total = apply ? tr("Free") : tier?.price ? money(full - saved, tier.price.currency) : null;
  const nextGroup = groupDiscounts.find(g => g.min > d.qty);
  const first = d.buyer.name.trim().split(/\s+/)[0];

  let body: ReactNode;
  if (step === "pass") body = (
    <>
      <h2 tabIndex={-1}>{tr("Choose your pass")}</h2>
      {citiesOf(tiers).length > 1 && <div className="city-tabs" role="group" aria-label={tr("City")}>
        {citiesOf(tiers).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={city === id} className={city === id ? "on" : ""}
            onClick={() => { setCity(id); if (tier?.city !== id) change({ tierId: "" }); }}>{label}</button>
        ))}
      </div>}
      <fieldset className="buy-passes"><legend className="sr-only">{tr("Pass")}</legend>
        {tiers.filter(t => t.city === city).map(t => {
          const gone = t.remaining === 0;
          return (
            <label key={t.id} className={"buy-pass" + (gone ? " gone" : "")}>
              <input type="radio" name="tier" value={t.id} checked={d.tierId === t.id} disabled={gone}
                onChange={() => { change({ tierId: t.id, qty: Math.max(1, Math.min(d.qty, maxQty(t))) }); }} />
              <span><b>{t.name}</b><small>{t.summary.split(". ")[0].replace(/\.$/, "")}</small></span>
              <span className="buy-price"><b>{gone ? (isFree(t) ? tr("Full") : tr("Sold out")) : isFree(t) ? tr("Free") : t.price ? money(t.price.amount, t.price.currency) : t.displayPrice}</b>
                {!gone && isFree(t) && t.review && <small>{tr("By application")}</small>}
                {!gone && !isFree(t) && t.priceNote && <small>{t.priceNote.split(",")[0]}</small>}</span>
            </label>
          );
        })}
      </fieldset>
      {!apply && <div className="buy-qty">
        <span id="buy-qty-label">{tr("How many passes?")}</span>
        <div role="group" aria-labelledby="buy-qty-label">
          <button type="button" aria-label={tr("One less")} disabled={d.qty <= 1} onClick={() => { change({ qty: d.qty - 1 }); }}>−</button>
          <output aria-live="polite">{d.qty}</output>
          <button type="button" aria-label={tr("One more")} disabled={!tier || d.qty >= maxQty(tier)} onClick={() => { change({ qty: d.qty + 1 }); }}>+</button>
        </div>
      </div>}
      {!apply && tier && <p className="buy-hint" aria-live="polite">{percent > 0 && `${tr("Group discount: {n}% off.", { n: percent })} `}
        {nextGroup && maxQty(tier) >= nextGroup.min && tr(percent ? "Buy {n} or more and save {p}%." : "Group discount: buy {n} or more and save {p}%.", { n: nextGroup.min, p: nextGroup.percentOff })}</p>}
      {tier?.review && <p className="buy-hint">{tr(apply ? "We review each application and reply by email." : "We check that you qualify for this price after you pay, and refund you in full if you don’t.")}</p>}
      <p className="buy-error buy-slot" role="alert">{err(errors.tier)}</p>
    </>
  );
  else if (step === "name") body = (
    <>
      <h2 tabIndex={-1}>{tr("What’s your name?")}</h2>
      <Field id="buy-name" label={tr("Full name")} data-first autoComplete="name" maxLength={120} error={errors.name} {...buyer("name")} />
    </>
  );
  else if (step === "contact") body = (
    <>
      <h2 tabIndex={-1}>{first ? tr("Nice to meet you, {name}. How can we reach you?", { name: first }) : tr("Nice to meet you. How can we reach you?")}</h2>
      <Field id="buy-email" label={tr("Work or university email")} type="email" data-first autoComplete="email" maxLength={254}
        hint={`${tr(apply ? "We reply to this address." : "Your receipt goes here.")} ${tr("Personal addresses such as Gmail are not accepted.")}`} error={errors.email} {...buyer("email")} />
      <Field id="buy-phone" label={tr("Phone number")} type="tel" autoComplete="tel" maxLength={25} placeholder="+1 416 555 0123" error={errors.phone} {...buyer("phone")} />
    </>
  );
  else if (step === "attending") body = (
    <>
      <h2 tabIndex={-1}>{tr(d.qty === 1 ? "Is this pass for you?" : "Is one of these passes for you?")}</h2>
      <div className="buy-choices">
        {([[true, "Yes, I’m attending"], [false, d.qty === 1 ? "No, it’s for someone else" : "No, they’re all for others"]] as const).map(([v, label]) => (
          <button key={label} type="button" aria-pressed={d.attending === v} onClick={() => next(change({ attending: v }))}>{tr(label)}<span aria-hidden="true">→</span></button>
        ))}
      </div>
      {errors.attending && <p className="buy-error" role="alert">{err(errors.attending)}</p>}
    </>
  );
  else if (step === "work") body = (
    <>
      <h2 tabIndex={-1}>{tr("Where do you work or study?")}</h2>
      <Field id="buy-org" label={tr("Organization")} data-first autoComplete="organization" maxLength={160} error={errors.organization} {...buyer("organization")} />
      {(d.attending || apply) && <Field id="buy-role" label={tr("Job title or role")} autoComplete="organization-title" maxLength={120} hint={tier?.online ? undefined : tr("Printed on your badge.")}
        error={errors.role} value={d.role} onChange={e => { change({ role: e.target.value }); }} />}
      {apply && <Field id="buy-linkedin" label={tr("LinkedIn profile (optional)")} autoComplete="url" maxLength={200} placeholder="linkedin.com/in/your-name"
        error={errors.linkedin} value={d.linkedin} onChange={e => { change({ linkedin: e.target.value }); }} />}
    </>
  );
  else if (step === "days" && tier) body = (
    <>
      <h2 tabIndex={-1}>{tr("What will you join?")}</h2>
      <fieldset className="buy-passes"><legend className="sr-only">{tr("Days")}</legend>
        {tier.days.map((x, i) => (
          <label key={x.id} className="buy-pass">
            <input type="checkbox" data-first={i === 0 ? "" : undefined} checked={d.days.includes(x.id)}
              onChange={e => { change({ days: e.target.checked ? [...d.days, x.id] : d.days.filter(y => y !== x.id) }); }} />
            <span><b>{x.label}</b></span>
          </label>
        ))}
      </fieldset>
      {errors.days && <p className="buy-error" role="alert">{err(errors.days)}</p>}
      {!tier.online && <div className="buy-field">
        <span id="buy-evening" className="buy-label">{tr("Evening celebration")}</span>
        <div className="city-tabs" role="group" aria-labelledby="buy-evening">
          {EVENING.map(x => <button key={x} type="button" aria-pressed={d.evening === x} className={d.evening === x ? "on" : ""} onClick={() => { change({ evening: x }); }}>{tr(x)}</button>)}
        </div>
      </div>}
      <div className="buy-field">
        <label htmlFor="buy-notes">{tr(tier.online ? "Interests or accessibility needs (optional)" : "Interests, accessibility or dietary needs (optional)")}</label>
        <textarea id="buy-notes" rows={2} maxLength={1000} value={d.notes} onChange={e => { change({ notes: e.target.value }); }} />
      </div>
    </>
  );
  else if (step.startsWith("guest-")) {
    const i = Number(step.slice(6)), p = other(d, i), n = othersCount(d);
    const set = (k: keyof Person) => ({ value: p[k], onChange: (e: { target: { value: string } }) => {
      change({ others: Array.from({ length: Math.max(n, d.others.length) }, (_, j) => (j === i ? { ...p, [k]: e.target.value } : other(d, j))) });
    } });
    body = (
      <>
        <h2 tabIndex={-1}>{n === 1 ? tr(d.attending ? "Who’s coming with you?" : "Who is the pass for?") : tr("Guest {i} of {n}", { i: i + 1, n })}</h2>
        <p>{tr("We email them their own ticket with a QR code.")}</p>
        <Field id="buy-g-name" label={tr("Full name")} data-first autoComplete="off" maxLength={120} error={errors.name} {...set("name")} />
        <Field id="buy-g-email" label={tr("Work or university email")} type="email" autoComplete="off" maxLength={254} error={errors.email} {...set("email")} />
        <div className="buy-two">
          <Field id="buy-g-org" label={tr("Organization")} autoComplete="off" maxLength={160} error={errors.organization} {...set("organization")} />
          <Field id="buy-g-role" label={tr("Job title or role")} autoComplete="off" maxLength={120} error={errors.role} {...set("role")} />
        </div>
      </>
    );
  } else if (step === "proof") body = (
    <>
      <h2 tabIndex={-1}>{tr(apply ? "Tell us about you" : "Help us confirm your price")}</h2>
      <p>{tier?.proof}.{!apply && d.qty > 1 && ` ${tr("Please answer for everyone on this order.")}`}</p>
      <div className={"buy-field" + (errors.proof ? " bad" : "")}>
        <label htmlFor="buy-proof">{tr("Your answer")}</label>
        <textarea id="buy-proof" data-first rows={4} maxLength={600} aria-invalid={!!errors.proof} aria-describedby="buy-proof-note"
          value={d.proof} onChange={e => { change({ proof: e.target.value }); }} />
        <p id="buy-proof-note" className={errors.proof ? "buy-error" : "buy-hint"}>{err(errors.proof) || tr(apply ? "We read this when we review your application." : "We check this before we send the tickets. If you don’t qualify, we refund you in full.")}</p>
      </div>
    </>
  );
  else body = (
    <>
      <h2 tabIndex={-1}>{tr("Everything right?")}</h2>
      {cancelled && !problem && <p className="buy-note" role="status">{tr("You haven’t paid, and nothing was charged. Your details are still here.")}</p>}
      <dl className="buy-review">
        <div><dt>{tr("Pass")}</dt><dd><b>{tier?.name}</b>{!apply && ` × ${d.qty}`}<br /><span>{tier?.dates}</span></dd>
          <button type="button" onClick={() => go("pass")}>{tr("Edit")}<span className="sr-only"> {tr("pass")}</span></button></div>
        <div><dt>{tr(apply ? "You" : "Receipt to")}</dt><dd><b>{d.buyer.name}</b><br /><span>{d.buyer.email} · {d.buyer.phone}</span></dd>
          <button type="button" onClick={() => go("name")}>{tr("Edit")}<span className="sr-only"> {tr("your details")}</span></button></div>
        {apply && tier && <>
          <div><dt>{tr("Work")}</dt><dd><b>{d.role}</b><br /><span>{d.buyer.organization}{d.linkedin.trim() && ` · ${d.linkedin.trim()}`}</span></dd>
            <button type="button" onClick={() => go("work")}>{tr("Edit")}<span className="sr-only"> {tr("your work")}</span></button></div>
          <div><dt>{tr("Joining")}</dt><dd><b>{daysOf(d, tier).map(x => x.label).join(", ")}</b><br />
            <span>{[!tier.online && tr("Evening celebration: {answer}", { answer: tr(EVENING.find(x => x === d.evening) ?? "No").toLowerCase() }), d.notes.trim()].filter(Boolean).join(" · ")}</span></dd>
            <button type="button" onClick={() => go("days")}>{tr("Edit")}<span className="sr-only"> {tr("your days")}</span></button></div>
        </>}
        {!apply && attendeesOf(d).map((p, i) => (
          <div key={i}><dt>{d.qty === 1 ? tr("Attendee") : tr("Attendee {n}", { n: i + 1 })}</dt><dd><b>{p.name}</b><br /><span>{p.email} · {p.role}, {p.organization}</span></dd>
            <button type="button" onClick={() => go(d.attending ? (i === 0 ? "work" : `guest-${i - 1}`) : `guest-${i}`)}>{tr("Edit")}<span className="sr-only"> {tr("attendee {n}", { n: i + 1 })}</span></button></div>
        ))}
        {tier?.proof && <div><dt>{tr("Your answer")}</dt><dd><span>{d.proof}</span></dd>
          <button type="button" onClick={() => go("proof")}>{tr("Edit")}<span className="sr-only"> {tr("your answer")}</span></button></div>}
        {percent > 0 && tier?.price && <div><dt>{tr("Group")}</dt><dd><b>{tr("{p}% off for {n} passes", { p: percent, n: d.qty })}</b><br /><span>{tr("You save {amount}", { amount: money(saved, tier.price.currency) })}</span></dd></div>}
        {promo && tier?.price && <div><dt>{tr("Promo code")}</dt><dd><b>{promo.code}</b><br /><span>{tr("You save {amount}", { amount: money(promo.saved, tier.price.currency) })}</span></dd>
          <button type="button" onClick={() => { setPromo(null); change({ code: "" }); }}>{tr("Remove")}<span className="sr-only"> {tr("promo code")}</span></button></div>}
        {total && <div className="buy-total"><dt>{tr("Total")}</dt><dd><b>{total}</b>{!apply && <> <span>{tr("+ tax")}</span></>}</dd></div>}
      </dl>
      {!apply && !promo && <div className={"buy-field buy-code" + (codeError ? " bad" : "")}>
        <label htmlFor="buy-code">{tr("Promo code (optional)")}</label>
        <div>
          <input id="buy-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={100} value={codeText} aria-invalid={!!codeError} aria-describedby="buy-code-note"
            onChange={e => { setCodeText(e.target.value); setCodeError(""); }}
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (!checking) void applyCode(codeText); } }} />
          <button className="btn ghost" type="button" disabled={checking || !codeText.trim()} onClick={() => void applyCode(codeText)}>{tr(checking ? "Checking…" : "Apply")}</button>
        </div>
        <p id="buy-code-note" role="status" className={codeError ? "buy-error" : "buy-hint"}>{err(codeError) || (percent ? tr("A code replaces the group discount when it saves you more.") : "")}</p>
      </div>}
      <p className="buy-hint">{apply ? `${tr(tier?.review ? "We review each application and reply by email." : "We email your ticket right away.")} ${tr("ArchAngX stores your details on Google Cloud in Canada and uses them only for this event.")}`
        : tr(d.qty === 1 ? "We hold your seat for 35 minutes while you pay. Stripe handles the payment; we never see your card number."
          : "We hold your seats for 35 minutes while you pay. Stripe handles the payment; we never see your card number.")} <a href="privacy.html" target="_blank">{tr("Privacy policy")}</a></p>
      {problem && <p className="buy-error" role="alert">{err(problem)}</p>}
    </>
  );

  return (
    <FullScreen label={tr("Get Summit passes")} onClose={onClose}>
      <div className="buy-progress" role="progressbar" aria-label={tr("Progress")} aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1}>
        <i style={{ width: `${((at + 1) / steps.length) * 100}%` }} /></div>
      <div className="buy-top">
        {at > 0 ? <button type="button" className="buy-back" disabled={busy} onClick={() => go(steps[at - 1])}>← {tr("Back")}</button> : <span />}
        <span className="buy-brand">{tr("Metatron Summit 2027")}</span>
        <CloseButton />
      </div>
      <form ref={form} className="buy-body" noValidate onSubmit={e => { e.preventDefault(); if (busy) return; if (step === "review") void finish(); else next(); }}>
        <div className="buy-step" key={step}>
          {body}
          {apply && <input type="text" className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={honey} onChange={e => setHoney(e.target.value)} />}
          {step !== "attending" && <button className="btn buy-go" type="submit" disabled={busy || checking}>{tr(step !== "review" ? "Continue" : apply ? (busy ? "Sending…" : tier?.review ? "Send application" : "Register") : busy ? "Opening secure payment…" : "Continue to payment")}</button>}
          {!["attending", "review", "pass", "days", "proof"].includes(step) && <p className="buy-enter" aria-hidden="true">{tr("or press")} <b>{tr("Enter ↵")}</b></p>}
        </div>
      </form>
      {step !== "review" && <div className="buy-sum"><span>{tier ? tier.name + (apply ? "" : ` × ${d.qty}`) : tr("No pass chosen yet")}</span>{tier && <b>{apply ? tr("Free") : total ? `${total} ${tr("+ tax")}` : tier.displayPrice}</b>}</div>}
    </FullScreen>
  );
}

/** After Stripe, or once a free pass is applied for (`number`): what happens next. `d` is what this tab remembers, if anything. */
export function Thanks({ d, tier, number, onClose }: { d: Draft | null; tier: TierView | undefined; number?: string; onClose: () => void }) {
  const { tr } = useTexts();
  const heading = tr(number === undefined ? (d?.attending && !tier?.review ? "You’re in." : "Order received.") : tier?.review ? "Application sent." : "You’re in.");
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <FullScreen label={heading} onClose={onClose}>
      <div className="buy-progress"><i style={{ width: "100%" }} /></div>
      <div className="buy-top"><span /><span className="buy-brand">{tr("Metatron Summit 2027")}</span><CloseButton /></div>
      <div className="buy-body">
        <div className="buy-step">
          <span className="buy-tick" aria-hidden="true">✓</span>
          <h2 ref={title} tabIndex={-1}>{heading} <span className="flame-text">{tr("Thank you!")}</span></h2>
          {tier && d && <p><b>{tier.name}{number === undefined && ` × ${d.qty}`}</b><br />{tier.cityName}, {tier.dates}</p>}
          {number !== undefined ? <ol className="buy-next">
            {number && <li><b>{tr("Your number")}</b> {tr("is {number}. We have emailed you a confirmation.", { number })}</li>}
            {tier?.review && <li><b>{tr("We review")}</b> {d ? tr("your application and reply by email, to {email}.", { email: d.buyer.email }) : tr("your application and reply by email.")}</li>}
            <li><b>{tr("Your ticket")}</b> {tr(tier?.review
              ? (tier.online ? "follows by email once you are approved, and we send the link to join before the event." : "follows by email once you are approved, with a QR code for the door.")
              : (tier?.online ? "is on its way by email, and we send the link to join before the event." : "is on its way by email, with a QR code for the door."))}</li>
          </ol> : <ol className="buy-next">
            <li><b>{tr("Your receipt")}</b> {d ? tr("comes from Stripe, to {email}.", { email: d.buyer.email }) : tr("comes from Stripe by email.")}</li>
            {tier?.review && <li><b>{tr("We check")}</b> {tr("that everyone qualifies for this price. If someone doesn’t, we refund their pass in full.")}</li>}
            <li><b>{tr("Tickets")}</b> {tr(tier?.review ? "then go to each attendee by email, with a QR code for the door." : "go to each attendee by email, with a QR code for the door.")}</li>
            <li><b>{tr("Badge details:")}</b> {tr("each attendee can check their badge and add their days and dietary needs from the link in that email.")}</li>
          </ol>}
          <button className="btn buy-go" type="button" onClick={closeDialog}>{tr("Back to the Summit")}</button>
          <p className="buy-hint">{tr("Nothing after an hour? Check your spam folder, then write to")} <a href="mailto:contact@archangx.com">contact@archangx.com</a>.</p>
        </div>
      </div>
    </FullScreen>
  );
}
