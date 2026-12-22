// One pass, as a card: used by the ticket picker and, before the tickets API is deployed, by the static pages.
import type { ReactNode } from "react";
import { passCard } from "../data/passes";
import type { TierView } from "../lib/api";
import type { Lang } from "../i18n/lang";
import { translator } from "../i18n/ui";

export default function PassCard({ tier, lang = "en", children }: { tier: TierView; lang?: Lang; children: ReactNode }) {
  const c = passCard(tier, lang);
  return (
    <div className={`offer${tier.popular ? " best" : c.pass === "pioneer" ? " top" : ""}`}>
      <div className="line"><span className="eyebrow">{c.number}</span>{c.tag && <span className={`tag${c.pass === "discovery" ? " green" : ""}`}>{c.tag}</span>}</div>
      <h3>{c.name}</h3>
      <p>{c.audience}</p>
      <div className="price"><b>{c.price}</b>{c.step && <span>{c.step}</span>}</div>
      {c.later && <p className="later">{c.later}</p>}
      {c.tip && <p className="tip">{translator(lang)("Students: use the code")} <b>STUDENT</b> {c.tip}</p>}
      {children}
      <span className="plus">{c.plus}</span>
      <ul className="ticks">{c.features.map(f => <li key={f}>{f}</li>)}</ul>
    </div>
  );
}
