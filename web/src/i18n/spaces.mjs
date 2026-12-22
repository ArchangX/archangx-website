// French (Canada) puts a non-breaking space before : » % $ and units, and after «. Text is typed with normal spaces;
// this adds the non-breaking ones, so that nobody has to remember them. Safe to apply twice.
const N = "\u00a0";

/** @param {string} s @returns {string} */
export const frenchSpaces = s => s
  .replace(/ ([:»%$])/g, N + "$1")
  .replace(/« /g, "«" + N)
  .replace(/(\d) h(?: (\d\d))?(?![\wÀ-ÿ])/g, (_, a, b) => `${a}${N}h${b ? N + b : ""}`)
  .replace(/(\d) (?=\d{3}(?!\d))/g, "$1" + N)
  .replace(/\$ CA\b/g, "$$" + N + "CA")
  .replace(/(\d) (?=(?:km|ms|min|s|kg|m²|W|Wh|V|Gb\/s|Mb\/s|Mo|Go|ko|octets|kHz|GHz|MW|kW|rad)(?![\wÀ-ÿ]))/g, "$1" + N);

/**
 * The same for the text of a built page: tags, scripts and styles are left alone, and so are React islands, whose
 * text must stay as React wrote it (their strings go through frenchSpaces in ui.ts).
 * @param {string} html @returns {string}
 */
export const frenchSpacesHtml = html => html
  .split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<astro-island[\s\S]*?<\/astro-island>|<!--[\s\S]*?-->|<[^>]+>)/)
  .map((part, i) => (i % 2 ? part : frenchSpaces(part))).join("");
