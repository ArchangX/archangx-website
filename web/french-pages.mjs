// After the build, adds the non-breaking spaces that French needs (before : and %, inside « ») to the pages in fr/.
import { readFile, readdir, writeFile } from "node:fs/promises";
import { frenchSpacesHtml } from "./src/i18n/spaces.mjs";

export const frenchPages = () => ({
  name: "french-pages",
  hooks: {
    "astro:build:done": async ({ dir }) => {
      const fr = new URL("fr/", dir);
      for (const f of (await readdir(fr)).filter(f => f.endsWith(".html"))) {
        const url = new URL(f, fr);
        await writeFile(url, frenchSpacesHtml(await readFile(url, "utf8")));
      }
    },
  },
});
