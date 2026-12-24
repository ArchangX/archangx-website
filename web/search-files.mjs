// Writes sitemap.xml and robots.txt after the build, from the built pages themselves: every page that search
// engines may index is listed, at its canonical address. New pages are included without doing anything.
//
// The test site marks every page "noindex" (PUBLIC_STAGING=1, see Base.astro), so it has nothing to list and gets
// neither file. It must not get a robots.txt that blocks crawlers: they could then not read the "noindex".
import { readFile, readdir, writeFile } from "node:fs/promises";

export const searchFiles = site => ({
  name: "search-files",
  hooks: {
    "astro:build:done": async ({ dir, logger }) => {
      const urls = [];
      const french = (await readdir(new URL("fr/", dir))).map(f => "fr/" + f);
      for (const f of [...(await readdir(dir)), ...french].filter(f => f.endsWith(".html")).sort()) {
        const html = await readFile(new URL(f, dir), "utf8");
        if (/<meta name="robots" content="[^"]*noindex/.test(html)) continue;
        const url = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
        if (!url) throw new Error(`${f}: no canonical URL`);
        urls.push(url);
      }
      if (!urls.length) return logger.info("no page may be indexed (test site): no sitemap.xml, no robots.txt");
      urls.sort();
      await writeFile(new URL("sitemap.xml", dir), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${u}</loc></url>`).join("\n")}\n</urlset>\n`);
      await writeFile(new URL("robots.txt", dir), `# Everyone is welcome, including AI search: OAI-SearchBot (ChatGPT), Claude-SearchBot, PerplexityBot, Googlebot, Bingbot.\nUser-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`);
      logger.info(`sitemap.xml (${urls.length} pages) and robots.txt`);
    },
  },
});
