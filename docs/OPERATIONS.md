# Operations: updating and running the website

## Change content

| To change | Edit | Notes |
|---|---|---|
| Text on a page | `web/src/pages/<page>.astro` | HTML inside the shared layout; write `{` and `}` in text as `{"{"}` |
| Navigation or footer | `web/src/data/nav.ts` (links) and `web/src/layouts/Base.astro` (markup) | once, for every page |
| Ticket tiers, capacities, prices shown, sale dates | `api/src/tiers.json` | the charged price is the Stripe Price; see TICKETING.md |
| Colours, spacing, layout | `web/public/assets/style.css` | shared by all pages |
| Logos and icons | `web/public/assets/` | keep the same file names, or update the references |
| Contact email | search `web/src` for `contact@archangx.com` | in the pages and in `web/src/i18n/`; the API's emails: `api/src/email/` |
| Add a page | copy an existing `.astro` page, set its `<Base>` props, add it to `nav.ts` | the checker catches broken links |

Preview before publishing:
```bash
cd web && npm ci && npm run dev           # open http://localhost:4321
cd web && npm run build && cd .. && python tools/check_site.py   # must report 0 problems
```

## Publish

1. Commit on a `feature/...` branch and open a pull request into `staging`. The tests run on it.
2. Merge it, and check the change on https://staging.archangx.com.
3. Open a pull request from `staging` into `main`. Within a minute its description gets a **Release notes** section, drafted from
   the titles of the pull requests in it. To write your own, edit the description and delete the "Drafted from" line; otherwise
   the draft is redone when `staging` changes.
4. Merge it. The live site changes in a few minutes, then `#deployments` in Slack gets the release notes. If the deploy failed, run
   it again from the **Actions** tab (*Re-run failed jobs*): the notes are sent once it succeeds.

Watch the run in the repo's **Actions** tab (*deploy-gcp*), or the Slack channel `#deployments`. If the tests fail, the live site was
**not** changed. The version at the bottom right of every page tells which commit is live.

## Roll back

**At once:**
- Site: [Firebase console](https://console.firebase.google.com/project/archangx-website/hosting/sites) → release history →
  the previous release → *Roll back*.
- API: Cloud Run (project `archangx-website`) → `tickets-api` → Revisions → send 100% of the traffic to the previous one.

**Then in the code**, or the next deploy, at the latest that night's rebuild, brings the change back: `git revert <commit>` on a
feature branch, and the usual two pull requests. After a Cloud Run rollback, also send
the traffic back to the *latest* revision once the fix is deployed: until then, new deploys get none.

## Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| Deploy run is red at "Check every linked file exists" | a link or image path is wrong | run `python tools/check_site.py` locally, fix the listed paths |
| Change not visible | the page itself is cached for up to 5 minutes (`firebase.json`) | check the Actions run finished, then reload normally; CSS and images get new URLs on every deploy, so no cache clearing is needed |
| Old styles or images still show after a deploy and a reload | that asset link isn't a plain double-quoted `assets/<file>` path (e.g. single quotes), so the deploy didn't add a hash to it | fix the link; see "Caching" in ARCHITECTURE.md. A hand-written `?v=` fails the link check instead |
| "Your connection isn't private" | certificate not issued yet, or expired | see DEPLOYMENT.md section 3 |
| Site shows "Website Expired" | DNS points back at Squarespace | check the DNS records in DEPLOYMENT.md section 2 |
| "Site Not Found" from Firebase | Firebase does not see our DNS records, or its cache kept the error | check the records (DEPLOYMENT.md section 2), then run Actions → deploy-gcp → **Run workflow** on `main` |
| "There isn't a GitHub Pages site here" | the visitor's network still has the DNS records from before 23 December 2026 | it passes within a day; on Windows, `ipconfig /flushdns` as administrator, then restart the browser |
| Something fails on the ticket pages | an error in the API or the page | Error Reporting and the logs: [TICKETING.md](TICKETING.md), section 8 |
| Someone does not get mail sent to contact@ or tickets@ | not in the group, or not in the routing rule | [TICKETING.md](TICKETING.md) section 3, "Who receives contact@ and tickets@" |
| Email stopped working | MX/TXT records changed | restore the Google Workspace records (DEPLOYMENT.md section 2) |

## Tickets

Approvals, refunds, promo codes, check-in and the Google Cloud deploy: [TICKETING.md](TICKETING.md), section 6.

## Regular checks

- Domain renewal: Squarespace, expires 2027-07-28.
- GitHub Actions: bump the major versions of the actions in `deploy-gcp.yml` (`checkout`, `setup-node`, `google-github-actions/auth`)
  when GitHub announces deprecations.
- Google Cloud: a budget alert emails the billing administrators (TICKETING.md, Cost).
