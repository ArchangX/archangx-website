// The site's navigation, in order. Every page's header and footer are built from these lists
// (src/layouts/Base.astro). The home page is the logo: "./", the address search engines know it by, not index.html.
export interface NavLink { href: string; label: string }

/** The last link stands on the right of the header. */
export const headerNav: NavLink[] = [
  { href: "how-it-works.html", label: "How it works" },
  { href: "solutions.html", label: "Solutions" },
  { href: "summit-2027.html", label: "Summit 2027" },
  { href: "sponsor.html", label: "Sponsor" },
  { href: "about.html", label: "About" },
  { href: "contact.html", label: "Get in touch" },
];

/** Every page of the site, in columns: pages that are not in the header are found here. */
export const footerNav: { title: string; links: NavLink[] }[] = [
  { title: "Platform", links: [
    { href: "how-it-works.html", label: "How it works" },
    { href: "solutions.html", label: "Solutions" },
    { href: "guardian.html", label: "Metatron Guardian" },
    { href: "wildfire.html", label: "Guardian Uriel" },
    { href: "guardian-aurora.html", label: "Guardian Aurora" },
    { href: "technology-stack.html", label: "Technology stack" },
    { href: "digital-twin.html", label: "Digital twin" },
  ] },
  { title: "Summit 2027", links: [
    { href: "summit-2027.html", label: "Programme" },
    { href: "summit-2027.html#hackathon", label: "Hackathon" },
    { href: "tickets.html", label: "Passes" },
    { href: "sponsor.html", label: "Sponsor" },
    { href: "exhibitions.html", label: "Exhibitions" },
  ] },
  { title: "Company", links: [
    { href: "about.html", label: "About" },
    { href: "contact.html", label: "Get in touch" },
    { href: "fdi-map.html", label: "FDI map" },
    { href: "privacy.html", label: "Privacy" },
  ] },
];
