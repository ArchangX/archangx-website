// The French site: every message a visitor can get has a translation, and prices, dates and spaces are written the French way.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apiText, cityDates, day, price } from "../src/i18n/format";
import { frenchSpaces, frenchSpacesHtml } from "../src/i18n/spaces.mjs";
import { errorFr, translator } from "../src/i18n/ui";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const nb = "\u00a0";

// Only staff see these (admin.html, which is in English).
const STAFF = ["Sign in with an ArchAngX Google account.", "Only a ticket waiting for review can be approved.", "Only active tickets can be resent.",
  "This ticket's payment cannot be refunded here; refund it in the Stripe Dashboard.", "Choose the city.", "Choose the badge type.", "Unknown badge type.",
  "Could not create the ticket.", "no payment to refund", "x@example.com already has a ticket for Toronto."];

/** The messages in a source file: the text of new HttpError(status, "..."), no("..."), new Error("...") and "Please ..." strings. */
function messages(source: string): string[] {
  const found = [
    ...[...source.matchAll(/(?:(?:Http|Api)Error\((?:\d+|res\.status), |\bno\(|new Error\()(["`])((?:\\.|(?!\1).)+)\1/g)].map(m => m[2]!),
    ...[...source.matchAll(/"(Please (?:\\.|[^"\\])+\.)"/g)].map(m => m[1]!),
  ];
  return [...new Set(found)].map(text => text
    .replace(/\$\{[^}]*(email|max|quantity|left|percent|status)[^}]*\}/gi, (_, what) => (/email/i.test(what) ? "x@example.com" : "5"))
    .replace(/\$\{[^}]*\}/g, "Toronto"));
}

describe("messages", () => {
  it.each(["../src/components/BuyFlow.tsx", "../src/lib/api.ts", "../../api/src/tiers.ts", "../../api/src/app.ts", "../../api/src/service.ts"])("%s: all have French", path => {
    const all = messages(read(path));
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter(m => !STAFF.includes(m) && errorFr(m) === null)).toEqual([]);
  });
  it("keeps names and numbers", () => {
    expect(errorFr("Only 3 left for this pass.")).toContain("3");
    expect(errorFr("a@uni.ca already has a pass for Toronto.")).toContain("a@uni.ca");
    expect(errorFr("Something nobody wrote")).toBeNull();
  });
});

describe("format", () => {
  it("writes prices, days and city dates", () => {
    expect(price(29500, "fr")).toBe(`295${nb}$`);
    expect(price(109500, "fr")).toBe(`1${nb}095${nb}$`);
    expect(price(109500, "en")).toBe("CA$1,095");
    expect(day("2027-04-01", "fr")).toBe("1er avril");
    expect(cityDates("toronto", "fr")).toBe("21 et 22 juin 2027");
    expect(cityDates("montreal", "fr")).toBe("14 et 15 juillet 2027");
  });
  it("names the passes in French", () => {
    expect(["Discovery", "Explorer", "Pioneer"].map(p => apiText(`${p} pass, Toronto`, "fr")))
      .toEqual(["Découverte", "Explorateur", "Pionnier"].map(p => `Laissez-passer ${p}, Toronto`));
  });
  it("puts no-break spaces where French needs them, and nowhere else", () => {
    expect(frenchSpaces("Prix : 50 %")).toBe(`Prix${nb}: 50${nb}%`);
    expect(frenchSpaces("« oui »")).toBe(`«${nb}oui${nb}»`);
    expect(frenchSpacesHtml('<a href="x : y">Prix : 5</a><script>a ? b : c</script>'))
      .toBe(`<a href="x : y">Prix${nb}: 5</a><script>a ? b : c</script>`);
  });
  it("keeps English as it is", () => expect(translator("en")("Please choose one." as never)).toBe("Please choose one."));
});
