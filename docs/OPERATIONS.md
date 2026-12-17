# Operations: updating and running the website

## Change content

| To change | Edit | Notes |
|---|---|---|
| Text on a page | `web/src/pages/<page>.astro` | HTML inside the shared layout; write `{` and `}` in text as `{"{"}` |
| Navigation or footer | `web/src/data/nav.ts` (links) and `web/src/layouts/Base.astro` (markup) | once, for every page |
| Ticket tiers, capacities, prices shown, free-until date | `api/src/tiers.json` | the charged price is the Stripe Price; see TICKETING.md |
| Colours, spacing, layout | `web/public/assets/style.css` | shared by all pages |
| Logos and icons | `web/public/assets/` | keep the same file names, or update the references |
| Contact email | search `web/src` for `contact@archangx.com` | the registration form's hidden destination (`RegisterDialog.astro`) must first be activated with FormSubmit |
| Add a page | copy an existing `.astro` page, set its `<Base>` props, add it to `nav.ts` | the checker catches broken links |

Preview before publishing:
```bash
cd web && npm ci && npm run dev           # open http://localhost:4321
cd web && npm run build && cd .. && python tools/check_site.py   # must report 0 problems
```

## Publish

```bash
git add web/ api/ && git commit -m "Update <what>" && git push
```
GitHub Actions builds and publishes in 2-3 minutes. Watch it in the repo's **Actions** tab; a red run means the checker found a
problem and the live site was **not** changed.

## Roll back

Every version is a commit. To undo the last change:
```bash
git revert HEAD && git push
```
The previous version is live again in 1-2 minutes.

## Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| Deploy run is red at "Check every linked file exists" | a link or image path is wrong | run `python tools/check_site.py` locally, fix the listed paths |
| Deploy run is red at "deploy" with "No artifacts named github-pages" or "Multiple artifacts named github-pages" | a brief GitHub delay between the upload and the deploy; "Multiple" means the whole run was re-run, which uploads a second copy | open the run and use **Re-run failed jobs** (never "Re-run all jobs"), or Actions → deploy → **Run workflow** on `main` for a fresh run |
| Change not visible | the page itself is cached for up to 10 minutes (GitHub Pages `max-age=600`) | check the Actions run finished, then reload normally; CSS and images get new URLs on every deploy, so no cache clearing is needed |
| Old styles or images still show after a deploy and a reload | that asset link isn't a plain double-quoted `assets/<file>` path (e.g. single quotes), so the deploy didn't add a hash to it | fix the link; see "Caching" in ARCHITECTURE.md. A hand-written `?v=` fails the link check instead |
| "Your connection isn't private" | certificate not issued yet, or expired | see DEPLOYMENT.md section 3 |
| Site shows "Website Expired" | DNS points back at Squarespace | check the DNS records in DEPLOYMENT.md section 2 |
| 404 "Site not found" from GitHub | custom domain removed in repo settings | Settings → Pages → custom domain `www.archangx.com` |
| Something fails on the ticket pages | an error in the API or the page | Error Reporting and the logs: [TICKETING.md](TICKETING.md), section 8 |
| Email stopped working | MX/TXT records changed | restore the Google Workspace records (DEPLOYMENT.md section 2) |

## Tickets

Approvals, refunds, promo codes, check-in and the Google Cloud deploy: [TICKETING.md](TICKETING.md), section 6.

## Regular checks

- Domain renewal: Squarespace, expires 2027-07-28.
- GitHub Actions: the runner images and action versions (`checkout`, `configure-pages`, `upload-pages-artifact`,
  `deploy-pages`) are updated by GitHub; bump the major versions in the workflow when GitHub announces deprecations.
