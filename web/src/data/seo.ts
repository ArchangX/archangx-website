// Structured data (schema.org JSON-LD) that tells search engines who we are and what the Summit is.
// Facts only: everything here must also be visible on the site. Summit dates and prices come from tiers.json.
import { cities, event, type CityId } from "../../../api/src/tiers";
import type { TierView } from "../lib/api";
import { langDir, type Lang } from "../i18n/lang";

export const SITE = "https://www.archangx.com/";

export const organization = {
  "@type": "Organization", "@id": SITE + "#organization",
  name: "ArchangX", legalName: "ArchAngX Corp.", url: SITE, logo: SITE + "assets/logo.png",
  description: "ArchangX builds orbital data platforms: a space data centre technology stack and its digital twin, with machine-learning wildfire detection on top.",
  email: event.contactEmail,
  knowsAbout: ["Space data centres", "Wildfire detection from satellites", "Digital twins"],
};

export const website = {
  "@type": "WebSite", "@id": SITE + "#website", name: "ArchangX", alternateName: "ArchAngX", url: SITE, inLanguage: "en-CA",
  publisher: { "@id": organization["@id"] },
};

/** The trail above a page's title; `trail` holds the linked pages between Home and the page itself. */
export const breadcrumbs = (trail: { href: string; label: string }[], here: string, lang: Lang = "en") => ({
  "@type": "BreadcrumbList",
  itemListElement: [{ href: "", label: lang === "fr" ? "Accueil" : "Home" }, ...trail, { href: undefined, label: here }]
    .map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.label, ...(c.href === undefined ? {} : { item: SITE + langDir(lang) + c.href }) })),
});

/** One city's Summit. Google lists events from pages about a single event, so each city has its own page. */
export function summitEvent(id: CityId, tiers: TierView[], url: string, image: string, description: string) {
  const c = cities[id];
  return {
    "@type": "BusinessEvent", "@id": url + "#event", name: `${event.name}, ${c.name}`, description, url, image: [image],
    startDate: c.start, endDate: c.end,
    eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    // Google: leave the venue's name out until it is known, and use the city as the address
    location: { "@type": "Place", ...(c.venueName ? { name: c.venueName } : {}),
      address: { "@type": "PostalAddress", ...(c.streetAddress ? { streetAddress: c.streetAddress } : {}),
        addressLocality: c.name, addressRegion: c.region, addressCountry: "CA" } },
    organizer: { "@type": "Organization", "@id": organization["@id"], name: organization.name, url: SITE },
    offers: tiers.filter(t => t.city === id && t.kind === "paid" && t.mode !== "closed").map(t => ({
      "@type": "Offer", name: t.name, url: url + "#register", priceCurrency: event.currency.toUpperCase(),
      price: (t.price?.amount ?? 0) / 100, availability: "https://schema.org/" + (t.mode === "soon" ? "PreOrder" : "InStock"),
      ...(t.salesStart ? { validFrom: t.salesStart } : {}),
    })),
  };
}

export const jsonLd = (...graph: object[]) =>
  JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
