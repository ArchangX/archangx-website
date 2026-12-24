// Promo codes. They live in Stripe, not here: this repository is public. Stripe holds the discount, the expiry date and
// how often a code may be used; the conditions Stripe can't check are in the promotion code's metadata, and we check
// them before payment. Keys and examples: docs/TICKETING.md, "Promo codes".
import type { Tier } from "./tiers.js";

export interface Promo {
  /** Stripe's id of the promotion code. */
  id: string;
  code: string;
  percentOff: number | null;
  /** Cents off the whole order. */
  amountOff: number | null;
  /** Stripe products it is limited to; null: any. */
  products: string[] | null;
  /** It can be redeemed once in total, so it is for one pass. */
  singleUse: boolean;
  metadata: Record<string, string>;
}

const KEYS = ["passes", "city", "from", "until", "emails", "ticket_for", "max_per_city", "one_pass"] as const;
export type PromoRules = Partial<Record<(typeof KEYS)[number], string>>;

const VALID: Record<(typeof KEYS)[number], RegExp> = {
  passes: /^(discovery|explorer|pioneer)(\s*,\s*(discovery|explorer|pioneer))*$/, city: /^(toronto|montreal)$/,
  from: /^\d{4}-\d\d-\d\d$/, until: /^\d{4}-\d\d-\d\d$/, emails: /^canadian-university$/, ticket_for: /^(toronto|montreal)$/,
  max_per_city: /^[1-9]\d*$/, one_pass: /^yes$/,
};

/** The conditions of a code. Throws on a value we do not understand: a typing mistake must not lift a condition. */
export function promoRules(p: Promo): PromoRules {
  const rules: PromoRules = {};
  for (const [k, v] of Object.entries(p.metadata)) {
    if (!(k in VALID)) throw new Error(`Promo code ${p.id}: unknown metadata "${k}"`);
    if (!VALID[k as keyof typeof VALID].test(v)) throw new Error(`Promo code ${p.id}: metadata "${k}" can't be "${v}"`);
    rules[k as keyof typeof VALID] = v;
  }
  return rules;
}

export const coversTier = (r: PromoRules, t: Tier) => (!r.passes || r.passes.split(",").some(p => p.trim() === t.pass)) && (!r.city || r.city === t.city);

/** What a code takes off an order, in cents. */
export const promoSaving = (p: Promo, subtotal: number) => Math.min(subtotal, p.percentOff ? Math.round((subtotal * p.percentOff) / 100) : p.amountOff ?? 0);

// Email domains of Canadian universities; their subdomains (mail.mcgill.ca) count too.
const UNIVERSITIES = new Set(`
  acadiau.ca algomau.ca athabascau.ca brandonu.ca brocku.ca capilanou.ca carleton.ca cbu.ca concordia.ca concordia.ab.ca dal.ca
  ecuad.ca enap.ca etsmtl.ca etsmtl.net hec.ca inrs.ca kingsu.ca kpu.ca lakeheadu.ca laurentian.ca laurentienne.ca macewan.ca mcgill.ca
  mcmaster.ca mta.ca mtroyal.ca msvu.ca mun.ca mylaurier.ca nipissingu.ca nscad.ca ocadu.ca ontariotechu.ca ontariotechu.net
  polymtl.ca queensu.ca redeemer.ca rmc.ca rmc-cmr.ca royalroads.ca ryerson.ca sfu.ca smu.ca stfx.ca stthomasu.ca stu.ca teluq.ca
  torontomu.ca trentu.ca tru.ca twu.ca ualberta.ca ubc.ca ubishops.ca ucalgary.ca ufv.ca uhearst.ca ulaval.ca uleth.ca umanitoba.ca
  umoncton.ca umontreal.ca unb.ca unbc.ca uoguelph.ca uottawa.ca upei.ca uqac.ca uqam.ca uqar.ca uqat.ca uqo.ca uqtr.ca uregina.ca
  usainteanne.ca usask.ca usherbrooke.ca ustboniface.ca ustpaul.ca utoronto.ca uvic.ca uwaterloo.ca uwindsor.ca uwinnipeg.ca uwo.ca
  viu.ca wlu.ca yorku.ca yorkvilleu.ca`.trim().split(/\s+/));

export function isCanadianUniversityEmail(email: string): boolean {
  const parts = (email.split("@")[1] ?? "").toLowerCase().split(".");
  return parts.some((_, i) => UNIVERSITIES.has(parts.slice(i).join(".")));
}
