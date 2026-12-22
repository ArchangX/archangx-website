// The site's two languages. English pages are at the root (about.html); French ones have the same file names under
// fr/ (fr/about.html), so links between pages are the same in both. Everything that shows text takes a Lang.
export type Lang = "en" | "fr";

/** The language of the page being built, from its address. */
export const langOf = (url: URL): Lang => (/^\/fr(\/|\.html|$)/.test(url.pathname) ? "fr" : "en");

/** Where the page's language starts: "" or "fr/". */
export const langDir = (lang: Lang) => (lang === "fr" ? "fr/" : "");

/** A file in assets/ or data/, seen from a page in this language. */
export const file = (lang: Lang, path: string) => (lang === "fr" ? "../" : "") + path;
