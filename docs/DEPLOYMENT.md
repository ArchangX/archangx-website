# Deployment: how www.archangx.com is set up

The site has run on Firebase Hosting, and the tickets API on Cloud Run, since 23 December 2026 (decisions D13 and D22). Before
that it was on GitHub Pages, which is switched off. The setup of the Google Cloud projects, the GitHub variables and the deploy
itself are in [TICKETING.md](TICKETING.md), sections 3 to 5; this page covers the address and HTTPS.

## 1. Where it runs

| | Production | Staging |
|---|---|---|
| Address | https://www.archangx.com | https://staging.archangx.com |
| Google Cloud and Firebase project | `archangx-website` | `archangx-staging` |
| Address without our DNS | https://archangx-website.web.app | https://archangx-staging.web.app |
| Deployed by | push to `main`, and every night | push to `staging` |
| Workflow | `.github/workflows/deploy-gcp.yml` | the same |
| Switched on by (repository variables) | `HOSTING=firebase` | `STAGING=on` |

**Keep `HOSTING=firebase`.** Without it, production deploys stop and the old GitHub Pages workflow (`deploy.yml`) starts running and
fails, because Pages is switched off.

## 2. DNS at Squarespace

Squarespace → Domains → archangx.com → DNS → DNS Settings. Squarespace emails a code to the account's owner before a change.

| Type | Name | Data | Purpose |
|---|---|---|---|
| CNAME | `www` | `archangx-website.web.app` | the website |
| A | `@` | `199.36.158.100` | bare domain → Firebase, which redirects to `www` |
| CNAME | `staging` | `archangx-staging.web.app` | the test site |
| TXT | `@` | `hosting-site=archangx-website` | proves to Firebase that the bare domain is ours, **do not remove** |
| TXT | `_acme-challenge.www`, `_acme-challenge` | codes from Firebase | issued the first certificates, before the DNS moved |
| MX | `@` | `smtp.google.com` (priority 1) | Google Workspace email, **do not remove** |
| TXT | `@` | `v=spf1 include:_spf.google.com ~all` | email sender policy, **do not remove** |
| TXT | `google._domainkey` | `v=DKIM1; ...` | email signing, **do not remove** |
| TXT | `_github-pages-challenge-archangx`, `_github-pages-challenge-archshahin` | codes from GitHub | stop anyone else from publishing a GitHub Pages site under our domain: keep them |

The **Squarespace Domain Connect** preset (`_domainconnect`) can stay; it does not affect the site.

## 3. HTTPS certificates

Firebase issues and renews the certificates of `www.archangx.com` and `archangx.com` by itself, as long as the records above
point to it. To see the state of both: Firebase console → Hosting → *Custom domains*, or run
`bash tools/setup_gcp.sh production` again in Cloud Shell: it changes nothing that is already set up, and prints the state and
any DNS record that is missing.

**What we learned from the move (23 December 2026)**
- Lower the TTL of a record at least one *old* TTL before changing it. `www` had a TTL of one day.
- Firebase did not serve `www` until it saw only the new CNAME. Old DNS answers in Google's cache held that up for about 15
  minutes, with "Site Not Found" for visitors who already had the new address. Clearing `www.archangx.com` at
  https://dns.google/cache (types `CNAME` and `A`) fixed it.
- A "Site Not Found" page can stay in Firebase's cache after that: deploy again to clear it.

## 4. Verification

```bash
nslookup -type=CNAME www.archangx.com nsb1.squarespacedns.com    # -> archangx-website.web.app
nslookup -type=A archangx.com nsb1.squarespacedns.com            # -> 199.36.158.100
curl -sI https://www.archangx.com | head -1                       # -> HTTP/2 200
curl -s https://www.archangx.com/api/health                       # -> {"ok":true,"version":"..."}
curl -sI https://archangx.com | grep -i location                  # -> https://www.archangx.com/
```

## 5. Going back to GitHub Pages

Not needed for a bad release: roll that back in Firebase and Cloud Run ([OPERATIONS.md](OPERATIONS.md)). GitHub Pages can't sell
tickets, because it has no API. If Google Cloud had to be left altogether: Settings → Pages → Source *GitHub Actions*, custom domain
`www.archangx.com`; delete the variable `HOSTING`; run Actions → deploy; then point `www` to `archangx.github.io` and the bare
domain to `185.199.108.153`, `185.199.109.153`, `185.199.110.153` and `185.199.111.153`. A new certificate can take hours.
