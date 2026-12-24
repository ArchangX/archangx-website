// The site's navigation, in order. Every page's header and footer are built from these lists
// (src/layouts/Base.astro). The home page is the logo: "./", the address search engines know it by, not index.html.
// `fr` is the French name; the French page has the same address, under fr/.
export interface NavLink { href: string; label: string; fr: string }

/** The last link stands on the right of the header. */
export const headerNav: NavLink[] = [
  { href: "how-it-works.html", label: "How it works", fr: "Comment ça marche" },
  { href: "solutions.html", label: "Solutions", fr: "Solutions" },
  { href: "summit-2027.html", label: "Summit 2027", fr: "Sommet 2027" },
  { href: "sponsor.html", label: "Sponsor", fr: "Commandites" },
  { href: "about.html", label: "About", fr: "À propos" },
  { href: "contact.html", label: "Get in touch", fr: "Nous joindre" },
];

/** Every page of the site, in columns: pages that are not in the header are found here. */
export const footerNav: { title: string; fr: string; links: NavLink[] }[] = [
  { title: "Platform", fr: "Plateforme", links: [
    { href: "how-it-works.html", label: "How it works", fr: "Comment ça marche" },
    { href: "solutions.html", label: "Solutions", fr: "Solutions" },
    { href: "guardian.html", label: "Metatron Guardian", fr: "Metatron Guardian" },
    { href: "wildfire.html", label: "Guardian Uriel", fr: "Guardian Uriel" },
    { href: "guardian-aurora.html", label: "Guardian Aurora", fr: "Guardian Aurora" },
    { href: "technology-stack.html", label: "Technology stack", fr: "Pile technologique" },
    { href: "digital-twin.html", label: "Digital twin", fr: "Jumeau numérique" },
  ] },
  { title: "Summit 2027", fr: "Sommet 2027", links: [
    { href: "summit-2027.html", label: "Programme", fr: "Programme" },
    { href: "summit-2027.html#hackathon", label: "Hackathon", fr: "Hackathon" },
    { href: "tickets.html", label: "Passes", fr: "Laissez-passer" },
    { href: "sponsor.html", label: "Sponsor", fr: "Commandites" },
    { href: "exhibitions.html", label: "Exhibitions", fr: "Expositions" },
  ] },
  { title: "Company", fr: "Entreprise", links: [
    { href: "about.html", label: "About", fr: "À propos" },
    { href: "contact.html", label: "Get in touch", fr: "Nous joindre" },
    { href: "fdi-map.html", label: "FDI map", fr: "Carte des IDE" },
    { href: "privacy.html", label: "Privacy", fr: "Confidentialité" },
  ] },
];
