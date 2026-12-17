// The site's navigation, in order. Every page's header and footer are built from these two lists
// (src/layouts/Base.astro). privacy.html is linked from the footer only.
// Home is "./", the address search engines know it by, not index.html.
export interface NavLink { href: string; label: string }

export const headerNav: NavLink[] = [
  { href: "./", label: "Home" },
  { href: "guardian.html", label: "Guardian" },
  { href: "technology-stack.html", label: "Technology Stack" },
  { href: "digital-twin.html", label: "Digital Twin" },
  { href: "exhibitions.html", label: "Exhibitions" },
  { href: "summit-2027.html", label: "Summit 2027" },
  { href: "fdi-map.html", label: "FDI Map" },
  { href: "about.html", label: "About" },
  { href: "contact.html", label: "Contact" },
];

export const footerNav: NavLink[] = [...headerNav, { href: "privacy.html", label: "Privacy" }];
