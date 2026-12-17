// Astro builds the static site into dist/. Pages keep their old URLs (about.html, not about/): build.format "file".
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import { searchFiles } from "./search-files.mjs";

const site = "https://www.archangx.com";

export default defineConfig({
  site,
  build: { format: "file" },
  compressHTML: false,
  integrations: [react(), searchFiles(site)],
  vite: {
    // the ticket tiers live in ../api/src/tiers.json, shared with the API
    server: { fs: { allow: [".."] } },
  },
});
