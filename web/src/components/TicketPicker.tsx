// The ticket section of the Summit pages when the tickets API is deployed: pass cards, which open the steps to buy
// one (BuyFlow.tsx). Rendered to HTML at build time, so the
// tiers show without JavaScript; the steps need it.
import { useCallback, useEffect, useRef, useState } from "react";
import BuyFlow, { citiesOf, clearDraft, loadDraft, Thanks, type Draft } from "./BuyFlow";
import { day, localTier } from "../i18n/format";
import type { Lang } from "../i18n/lang";
import { LangContext } from "../i18n/react";
import { translator } from "../i18n/ui";
import { api, type TierView } from "../lib/api";
import PassCard from "./PassCard";
import { passCard } from "../data/passes";

/** `city` shows one city's passes only (its own page), without the city tabs. */
export default function TicketPicker({ initial, city: only, lang = "en" }: { initial: TierView[]; city?: string; lang?: Lang }) {
  const tr = translator(lang);
  const [fromApi, setTiers] = useState(initial);
  const tiers = fromApi.map(t => localTier(t, lang));
  const [city, setCity] = useState(only ?? initial[0]?.city ?? "");
  const [buying, setBuying] = useState<{ tierId: string | null; cancelled: boolean } | null>(null);
  const [thanks, setThanks] = useState<{ d: Draft | null; number?: string } | null>(null);
  const canBuy = useRef(false);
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
    const start = (e: Event) => { if (!canBuy.current) return; /* not on sale: the link scrolls to the passes */ e.preventDefault(); setBuying({ tierId: null, cancelled: false }); };
    const buttons = document.querySelectorAll("[data-buy]");
    buttons.forEach(b => b.addEventListener("click", start));
    return () => buttons.forEach(b => b.removeEventListener("click", start));
  }, []);

  const onSale = tiers.filter(t => t.mode === "free" || t.mode === "paid");
  canBuy.current = onSale.some(t => !only || t.city === only);
  const listed = tiers.filter(t => t.mode !== "closed");
  const shown = listed.filter(t => t.city === city);
  return (
    <LangContext value={lang}><div className="tickets">
      {!only && <div className="city-tabs" role="tablist" aria-label={tr("City")}>
        {citiesOf(tiers).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={city === id} className={city === id ? "on" : ""} onClick={() => setCity(id)}>{label}</button>
        ))}
      </div>}
      <div className="offers">
        {shown.map(t => {
          const soldOut = t.remaining === 0;
          return (
            <PassCard key={t.id} tier={t} lang={lang}>
              {t.remaining !== null && t.remaining > 0 && t.remaining <= 20 && <p className="later">{tr("Only {n} left", { n: t.remaining })}</p>}
              <button className={`btn${t.popular ? "" : " ghost"}`} type="button" disabled={soldOut || t.mode === "soon"} onClick={() => setBuying({ tierId: t.id, cancelled: false })}>
                {t.mode === "soon" ? (t.salesStart ? tr("On sale {day}", { day: day(t.salesStart, lang) }) : tr("On sale soon")) : soldOut ? tr("Sold out") : tr("Choose {name}", { name: passCard(t, lang).name })}
              </button>
            </PassCard>
          );
        })}
      </div>
      {!shown.length && <p>{tr("Online sales for this Summit have closed. Write to")} <a href="mailto:contact@archangx.com">contact@archangx.com</a>.</p>}
      {buying && <BuyFlow tiers={only ? onSale.filter(t => t.city === only) : onSale} city={city} {...buying} onClose={stopBuying} onSent={sent} />}
      {thanks && <Thanks {...thanks} tier={tiers.find(t => t.id === thanks.d?.tierId)} onClose={endThanks} />}
    </div></LangContext>
  );
}
