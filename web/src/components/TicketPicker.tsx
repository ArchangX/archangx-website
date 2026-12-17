// The ticket section of summit-2027.html when the tickets API is deployed: tier cards, which open the steps to buy a
// pass or apply for a free one (BuyFlow.tsx). Rendered to HTML at build time, so the
// tiers show without JavaScript; the steps need it.
import { useCallback, useEffect, useState } from "react";
import BuyFlow, { citiesOf, clearDraft, loadDraft, Thanks, type Draft } from "./BuyFlow";
import { offers } from "../../../api/src/tiers";
import { api, money, type TierView } from "../lib/api";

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
  const [buying, setBuying] = useState<{ tierId: string | null; cancelled: boolean } | null>(null);
  const [thanks, setThanks] = useState<{ d: Draft | null; number?: string } | null>(null);
  const stopBuying = useCallback(() => setBuying(null), []);
  const sent = useCallback((d: Draft, number: string) => { clearDraft(); setBuying(null); setThanks({ d, number }); }, []);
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
              <button className="btn" type="button" disabled={soldOut} onClick={() => setBuying({ tierId: t.id, cancelled: false })}>
                {soldOut ? (t.mode === "paid" ? "Sold out" : "Full") : t.mode === "paid" ? "Buy passes" : t.review ? "Apply" : "Register"}
              </button>
            </div>
          );
        })}
      </div>
      {buying && <BuyFlow tiers={only ? shown : onSale} city={city} {...buying} onClose={stopBuying} onSent={sent} />}
      {thanks && <Thanks {...thanks} tier={tiers.find(t => t.id === thanks.d?.tierId)} onClose={endThanks} />}
    </div>
  );
}
