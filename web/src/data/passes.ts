// What each Summit pass includes, for the pass cards. Prices, seats and sale dates are in api/src/tiers.json.
import { currentPrice, getTier, tiers, type CityId, type PassId } from "../../../api/src/tiers";
import type { TierView } from "../lib/api";
import { price, priceName } from "../i18n/format";
import type { Lang } from "../i18n/lang";
import { frenchSpaces } from "../i18n/spaces.mjs";
import { translator } from "../i18n/ui";

interface PassText { name: string; audience: string; plus: string; features: string[]; tip?: string }

export const passText: Record<PassId, PassText> = {
  discovery: {
    name: "Discovery", audience: "For students and professionals discovering the field.", plus: "What you get:",
    tip: "with your Canadian university email for 50% off.",
    features: ["Opening keynote and main-stage keynotes", "Exhibition hall", "Tech showcase with the live Uriel wildfire demo", "General networking",
      "Summit community access after the event", "Day 2 hackathon"],
  },
  explorer: {
    name: "Explorer", audience: "For industry teams and delegations who want the full program.", plus: "Everything in Discovery, plus:",
    features: ["Breakout sessions (10 panels)", "Technical workshops on Day 2", "Lunch and refreshments, both days", "Hands-on time in the digital twin with our engineers",
      "Evening celebration", "Certificate of attendance"],
  },
  pioneer: {
    name: "Pioneer", audience: "For executives, industry leaders and VIP guests.", plus: "Everything in Explorer, plus:",
    features: ["VIP networking reception", "Exclusive speaker interactions", "Priority seating and registration", "VIP lounge access", "Private dinner with the CEO", "1:1 meeting matchmaking"],
  },
};

const passTextFr: Record<PassId, PassText> = {
  discovery: {
    name: "Découverte", audience: "Pour les étudiants et les professionnels qui découvrent le domaine.", plus: "Ce qui est inclus :",
    tip: "avec votre courriel d’une université canadienne pour obtenir 50 % de rabais.",
    features: ["Conférence d’ouverture et conférences de la scène principale", "Salle d’exposition", "Vitrine technologique avec la démonstration en direct d’Uriel sur les feux de forêt", "Réseautage général",
      "Accès à la communauté du Sommet après l’événement", "Hackathon du jour 2"],
  },
  explorer: {
    name: "Explorateur", audience: "Pour les équipes de l’industrie et les délégations qui veulent le programme complet.", plus: "Tout ce qu’offre Découverte, plus :",
    features: ["Séances en petits groupes (10 tables rondes)", "Ateliers techniques le jour 2", "Dîner et rafraîchissements, les deux jours", "Séance pratique dans le jumeau numérique avec nos ingénieurs",
      "Soirée festive", "Attestation de participation"],
  },
  pioneer: {
    name: "Pionnier", audience: "Pour les dirigeants, les leaders de l’industrie et les invités VIP.", plus: "Tout ce qu’offre Explorateur, plus :",
    features: ["Réception de réseautage VIP", "Échanges exclusifs avec les conférenciers", "Places et inscription prioritaires", "Accès au salon VIP", "Souper privé avec le PDG", "Jumelage pour des rencontres individuelles"],
  },
};
const spaced = (p: PassText): PassText => ({ ...p, plus: frenchSpaces(p.plus), tip: p.tip && frenchSpaces(p.tip) });

/** The order of the pass cards. */
export const passOrder: PassId[] = ["discovery", "explorer", "pioneer"];

/** A tier as its card shows it: the pass's text, today's price and the ones that follow. */
export function passCard(t: TierView, lang: Lang = "en") {
  const tr = translator(lang);
  const tier = getTier(t.id)!;
  const prices = tier.prices ?? [];
  // by amount, so that the card follows the price the API reports (the test site can pretend to be on another day)
  const now = prices.find(p => p.price === t.price?.amount) ?? currentPrice(tier);
  const later = now ? prices.slice(prices.indexOf(now) + 1) : [];
  return {
    ...(lang === "fr" ? spaced(passTextFr[tier.pass]) : passText[tier.pass]), pass: tier.pass, number: tr("Pass 0{n}", { n: passOrder.indexOf(tier.pass) + 1 }),
    price: t.price ? price(t.price.amount, lang) : now ? price(now.price, lang) : tr("Free"),
    step: now?.name && (later.length || prices.length > 1) ? priceName(now.name, lang).toLowerCase() : undefined,
    later: later.map((p, i) => tr(i < later.length - 1 ? "Then {price}" : later.length > 1 ? "final price {price}" : "Final price {price}", { price: price(p.price, lang) })).join(" · "),
    tag: tier.popular ? tr("Most popular") : tier.pass === "pioneer" ? tr("Only {n} seats", { n: tier.capacity }) : tier.pass === "discovery" ? tr("Students: 50% off") : undefined,
  };
}

/** Seats in one city, all passes together. */
export const seats = (city: CityId) => tiers.filter(t => t.city === city).reduce((n, t) => n + t.capacity, 0);
