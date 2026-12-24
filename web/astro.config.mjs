// Astro builds the static site into dist/. Pages keep their old URLs (about.html, not about/) and French ones are in
// fr/, with fr/index.html as its home page: build.format "preserve" keeps the names of src/pages.
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import { frenchPages } from "./french-pages.mjs";
import { searchFiles } from "./search-files.mjs";

const site = "https://www.archangx.com";

export default defineConfig({
  site,
  build: { format: "preserve" },
  compressHTML: false,
  integrations: [react(), frenchPages(), searchFiles(site)],
  vite: {
    // the ticket tiers live in ../api/src/tiers.json, shared with the API
    server: { fs: { allow: [".."] } },
    // Three.js alone is about 600 KB (150 KB compressed); it loads only on digital-twin.html, when the view is reached
    build: { chunkSizeWarningLimit: 700 },
  },
});
