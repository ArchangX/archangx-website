#!/usr/bin/env bash
# One-time Google Cloud setup for one environment. Run it in Cloud Shell (https://shell.cloud.google.com), signed in as
# an owner of the archangx.com organization, after the billing account exists. Safe to run again: it skips what is done.
#
#   bash tools/setup_gcp.sh staging                        project archangx-staging
#   bash tools/setup_gcp.sh production                     project archangx-website
#   PROJECT=my-id bash tools/setup_gcp.sh staging          another project id
#
# It creates the project (if missing), the Firestore database, the image store, the service accounts, keyless sign-in
# for GitHub Actions, the Stripe secrets and the Firebase site. At the end it prints the GitHub variables and the DNS
# record. It asks for the Stripe key and stores it only in Secret Manager. Details: docs/TICKETING.md.
set -euo pipefail

ENVIRONMENT="${1:-}"
case "$ENVIRONMENT" in
  staging)    PROJECT="${PROJECT:-archangx-staging}"; DOMAIN="${DOMAIN:-staging.archangx.com}" ;;
  production) PROJECT="${PROJECT:-archangx-website}"; DOMAIN="${DOMAIN:-www.archangx.com}" ;;
  *) echo "usage: bash tools/setup_gcp.sh staging|production" >&2; exit 2 ;;
esac
REGION=northamerica-northeast1            # Montreal: attendee data stays in Canada
REPO=ArchangX/archangx-website
RUNTIME="tickets-api@$PROJECT.iam.gserviceaccount.com"
DEPLOYER="github-deployer@$PROJECT.iam.gserviceaccount.com"
SCHEDULER="tickets-scheduler@$PROJECT.iam.gserviceaccount.com"

step() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
note() { printf '   %s\n' "$*"; }
# new service accounts and APIs take a moment to be visible everywhere
retry() { local n; for n in 1 2 3 4 5 6; do "$@" && return 0; note "waiting, then trying again ($n)"; sleep 10; done; return 1; }
json() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }
google() { # google METHOD URL [BODY]
  curl -sS -X "$1" "$2" -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "X-Goog-User-Project: $PROJECT" \
    -H "Content-Type: application/json" ${3:+--data "$3"}
}

echo "Account:     $(gcloud config get-value account 2>/dev/null)"
echo "Environment: $ENVIRONMENT"
echo "Project:     $PROJECT"
echo "Address:     https://$PROJECT.web.app, later https://$DOMAIN"
read -rp "Set this up? Type yes: " ok; [ "$ok" = yes ] || exit 1

step "Project"
if ! gcloud projects describe "$PROJECT" >/dev/null 2>&1; then
  org=$(gcloud organizations list --filter='displayName=archangx.com' --format='value(name)' | sed 's#.*/##')
  gcloud projects create "$PROJECT" --name="ArchangX $ENVIRONMENT" ${org:+--organization="$org"}
fi
gcloud config set project "$PROJECT" --quiet

step "Billing"
if [ "$(gcloud billing projects describe "$PROJECT" --format='value(billingEnabled)')" != True ]; then
  if [ -z "${BILLING_ACCOUNT:-}" ]; then
    mapfile -t accounts < <(gcloud billing accounts list --filter='open=true' --format='value(name.basename())')
    if [ "${#accounts[@]}" -ne 1 ]; then
      gcloud billing accounts list
      echo "Found ${#accounts[@]} open billing accounts. Create one at https://console.cloud.google.com/billing, or choose one:" >&2
      echo "  BILLING_ACCOUNT=XXXXXX-XXXXXX-XXXXXX bash tools/setup_gcp.sh $ENVIRONMENT" >&2
      exit 1
    fi
    BILLING_ACCOUNT="${accounts[0]}"
  fi
  gcloud billing projects link "$PROJECT" --billing-account="$BILLING_ACCOUNT"
fi

step "APIs (a minute or two)"
gcloud services enable run.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com \
  secretmanager.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com gmail.googleapis.com sheets.googleapis.com cloudscheduler.googleapis.com \
  firebase.googleapis.com firebasehosting.googleapis.com firebaserules.googleapis.com identitytoolkit.googleapis.com \
  billingbudgets.googleapis.com

step "Budget alert (it warns by email; it does not stop spending)"
billing=$(gcloud billing projects describe "$PROJECT" --format='value(billingAccountName.basename())')
number=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
if ! gcloud billing budgets list --billing-account="$billing" --format='value(displayName)' 2>/dev/null | grep -qx "$PROJECT"; then
  gcloud billing budgets create --billing-account="$billing" --display-name="$PROJECT" --budget-amount=10 \
    --filter-projects="projects/$number" --threshold-rule=percent=0.5 --threshold-rule=percent=1.0 >/dev/null \
    || note "could not create it: add one under Billing > Budgets & alerts"
fi

step "Firestore database (Montreal)"
gcloud firestore databases describe --database='(default)' >/dev/null 2>&1 \
  || retry gcloud firestore databases create --database='(default)' --location="$REGION" --type=firestore-native

step "Image store for the API"
gcloud artifacts repositories describe tickets --location="$REGION" >/dev/null 2>&1 \
  || retry gcloud artifacts repositories create tickets --location="$REGION" --repository-format=docker
policy=$(mktemp)
cat > "$policy" <<'JSON'
[{"name": "delete-old", "action": {"type": "Delete"}, "condition": {"tagState": "any", "olderThan": "1d"}},
 {"name": "keep-recent", "action": {"type": "Keep"}, "mostRecentVersions": {"keepCount": 3}}]
JSON
gcloud artifacts repositories set-cleanup-policies tickets --location="$REGION" --policy="$policy" --no-dry-run >/dev/null

step "Service accounts"
make_sa() { gcloud iam service-accounts describe "$1@$PROJECT.iam.gserviceaccount.com" >/dev/null 2>&1 || gcloud iam service-accounts create "$1" --display-name="$2"; }
make_sa tickets-api "Tickets API (Cloud Run)"
make_sa github-deployer "GitHub Actions deployer ($ENVIRONMENT)"
make_sa tickets-scheduler "Cloud Scheduler for tickets"
grant() { retry gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$1" --role="$2" --condition=None --quiet >/dev/null; note "$2 -> ${1%%@*}"; }
for r in roles/datastore.user roles/firebaseauth.viewer; do grant "$RUNTIME" "$r"; done
# datastore.indexAdmin lets a deploy see that the database exists; it can't read what is in it
for r in roles/run.admin roles/artifactregistry.writer roles/firebasehosting.admin roles/firebaserules.admin \
         roles/datastore.indexAdmin roles/serviceusage.serviceUsageConsumer; do grant "$DEPLOYER" "$r"; done
on_runtime() { retry gcloud iam service-accounts add-iam-policy-binding "$RUNTIME" --member="serviceAccount:$1" --role="$2" --quiet >/dev/null; }
on_runtime "$RUNTIME" roles/iam.serviceAccountTokenCreator   # signs its own Gmail token, so there is no key file
on_runtime "$DEPLOYER" roles/iam.serviceAccountUser          # may deploy the API as this account

step "Keyless sign-in for GitHub (only $REPO, only its '$ENVIRONMENT' environment)"
gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1 \
  || gcloud iam workload-identity-pools create github --location=global --display-name=GitHub
gcloud iam workload-identity-pools providers describe github --location=global --workload-identity-pool=github >/dev/null 2>&1 \
  || retry gcloud iam workload-identity-pools providers create-oidc github --location=global --workload-identity-pool=github \
       --issuer-uri=https://token.actions.githubusercontent.com \
       --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
       --attribute-condition="assertion.repository=='$REPO' && assertion.environment=='$ENVIRONMENT'"
pool=$(gcloud iam workload-identity-pools describe github --location=global --format='value(name)')
retry gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/$pool/attribute.repository/$REPO" --quiet >/dev/null
provider=$(gcloud iam workload-identity-pools providers describe github --location=global --workload-identity-pool=github --format='value(name)')

step "Stripe secrets"
has_secret() { [ -n "$(gcloud secrets versions list "$1" --filter='state=enabled' --limit=1 --format='value(name)' 2>/dev/null)" ]; }
save_secret() { # reads the value from stdin
  gcloud secrets describe "$1" >/dev/null 2>&1 || gcloud secrets create "$1" --replication-policy=user-managed --locations="$REGION"
  gcloud secrets versions add "$1" --data-file=- >/dev/null
}
stripe_key=""
if ! has_secret stripe-secret-key || ! has_secret stripe-webhook-secret; then
  if [ "$ENVIRONMENT" = staging ]; then want=test; else want=live; fi
  note "Stripe Dashboard > Developers > API keys. $ENVIRONMENT needs a key that starts with sk_${want}_ or rk_${want}_."
  read -rsp "   Paste the Stripe key (nothing is shown): " stripe_key; echo
  [[ "$stripe_key" =~ ^(sk|rk)_${want}_ ]] || { echo "That is not a ${want} key. Nothing was saved." >&2; exit 1; }
fi
if ! has_secret stripe-webhook-secret; then
  # tells Stripe where to report payments; the answer holds the signing secret, shown only this once
  answer=$(printf 'user = "%s:"\n' "$stripe_key" | curl -sS --config - https://api.stripe.com/v1/webhook_endpoints \
    --data-urlencode "url=https://$PROJECT.web.app/api/stripe/webhook" -d "description=Tickets API ($ENVIRONMENT)" \
    -d "enabled_events[]=checkout.session.completed" -d "enabled_events[]=checkout.session.async_payment_succeeded" \
    -d "enabled_events[]=checkout.session.async_payment_failed" -d "enabled_events[]=checkout.session.expired" \
    -d "enabled_events[]=charge.refunded")
  signing=$(json 'd.get("secret","")' <<<"$answer")
  [ -n "$signing" ] || { echo "Stripe refused: $(json 'd.get("error",{}).get("message","unknown error")' <<<"$answer")" >&2; exit 1; }
  printf '%s' "$signing" | save_secret stripe-webhook-secret
fi
has_secret stripe-secret-key || printf '%s' "$stripe_key" | save_secret stripe-secret-key
for s in stripe-secret-key stripe-webhook-secret; do
  retry gcloud secrets add-iam-policy-binding "$s" --member="serviceAccount:$RUNTIME" --role=roles/secretmanager.secretAccessor --quiet >/dev/null
done

step "Firebase"
fb=https://firebase.googleapis.com/v1beta1/projects/$PROJECT
if [ "$(google GET "$fb" | json '"projectId" in d')" != True ]; then
  answer=$(google POST "$fb:addFirebase" '{}')
  if [ "$(json '"error" in d' <<<"$answer")" = True ]; then
    echo "Firebase refused: $(json 'd["error"]["message"]' <<<"$answer")" >&2
    echo "Open https://console.firebase.google.com, choose 'Add Firebase to Google Cloud project', pick $PROJECT and accept the terms. Then run this again." >&2
    exit 1
  fi
  until [ "$(google GET "$fb" | json '"projectId" in d')" = True ]; do note "adding Firebase"; sleep 5; done
fi
hosting=https://firebasehosting.googleapis.com/v1beta1/projects/$PROJECT/sites
[ "$(google GET "$hosting/$PROJECT" | json '"name" in d')" = True ] || google POST "$hosting?siteId=$PROJECT" '{}' >/dev/null
[ "$(google GET "$fb/webApps" | json 'len(d.get("apps",[]))')" != 0 ] || google POST "$fb/webApps" '{"displayName":"Website"}' >/dev/null
app=""
while [ -z "$app" ]; do app=$(google GET "$fb/webApps" | json '(d.get("apps") or [{}])[0].get("appId","")'); [ -n "$app" ] || sleep 3; done
web=$(google GET "$fb/webApps/$app/config")

if [ "$ENVIRONMENT" = staging ]; then
  step "Address $DOMAIN"
  google POST "$hosting/$PROJECT/customDomains?customDomainId=$DOMAIN" '{}' >/dev/null
  sleep 10
  dns=$(google GET "$hosting/$PROJECT/customDomains/$DOMAIN" | python3 -c '
import json, sys
d = json.load(sys.stdin)
for group in d.get("requiredDnsUpdates", {}).get("desired", []):
    for r in group.get("records", []):
        print("  %-6s %s  ->  %s" % (r.get("type"), r.get("domainName"), r.get("rdata")))')
fi

step "Done. GitHub environment '$ENVIRONMENT': variables (none is secret)"
cat <<VARS
GCP_PROJECT_ID=$PROJECT
WIF_PROVIDER=$provider
DEPLOY_SA=$DEPLOYER
RUNTIME_SA=$RUNTIME
SCHEDULER_SA=$SCHEDULER
SITE_URL=https://$PROJECT.web.app
FIREBASE_API_KEY=$(json 'd["apiKey"]' <<<"$web")
FIREBASE_AUTH_DOMAIN=$(json 'd["authDomain"]' <<<"$web")
VARS
if [ "$ENVIRONMENT" = staging ]; then
  step "DNS at Squarespace: add this, and change nothing else"
  echo "${dns:-  Not ready yet: see https://console.firebase.google.com/project/$PROJECT/hosting/sites}"
fi
step "One step by hand: staff sign-in"
echo "  https://console.firebase.google.com/project/$PROJECT/authentication > Get started > Google > Enable"
