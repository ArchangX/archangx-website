#!/usr/bin/env bash
# Slack messages and the "site is down" email for one environment. Run it in Cloud Shell (https://shell.cloud.google.com)
# as an owner, after tools/setup_gcp.sh. Safe to run again: it skips what is done.
#
#   bash tools/setup_alerts.sh staging
#   bash tools/setup_alerts.sh production
#
# It asks for the Slack incoming webhooks (api.slack.com/apps) and keeps them only in Secret Manager. Staging uses one
# channel for everything (#staging-alerts); production has #summit-tickets and #website-errors. It also has Google
# check the API every 15 minutes and email ALERT_EMAIL (contact@archangx.com) when it stops answering.
# To replace a webhook: NEW_WEBHOOKS=1 bash tools/setup_alerts.sh staging. Details: docs/TICKETING.md §8.
set -euo pipefail

case "${1:-}" in
  staging)    PROJECT="${PROJECT:-archangx-staging}" ;;
  production) PROJECT="${PROJECT:-archangx-website}" ;;
  *) echo "usage: bash tools/setup_alerts.sh staging|production" >&2; exit 2 ;;
esac
ENVIRONMENT=$1
REGION=northamerica-northeast1
ALERT_EMAIL="${ALERT_EMAIL:-contact@archangx.com}"
RUNTIME="tickets-api@$PROJECT.iam.gserviceaccount.com"
MONITORING="https://monitoring.googleapis.com/v3/projects/$PROJECT"

step() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
json() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }
google() { # google METHOD URL [BODY]
  curl -sS -X "$1" "$2" -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "X-Goog-User-Project: $PROJECT" \
    -H "Content-Type: application/json" ${3:+--data "$3"}
}
# find LIST DISPLAY_NAME: the name of the item with that display name, or nothing
find_named() { google GET "$MONITORING/$1" | json "next((x['name'] for x in d.get('$1',[]) if x.get('displayName')=='$2'),'')"; }
# create LIST BODY: creates it and prints its name
create() {
  local answer name
  answer=$(google POST "$MONITORING/$1" "$2"); name=$(json 'd.get("name","")' <<<"$answer")
  [ -n "$name" ] || { echo "Google refused: $(json 'd.get("error",{}).get("message","unknown error")' <<<"$answer")" >&2; return 1; }
  echo "$name"
}

gcloud config set project "$PROJECT" --quiet
step "APIs"
gcloud services enable secretmanager.googleapis.com monitoring.googleapis.com logging.googleapis.com clouderrorreporting.googleapis.com

step "Slack"
save_webhook() { # save_webhook SECRET CHANNEL [ADDRESS]
  if [ -z "${NEW_WEBHOOKS:-}" ] && [ -n "$(gcloud secrets versions list "$1" --filter='state=enabled' --limit=1 --format='value(name)' 2>/dev/null)" ]; then
    echo "   $1: already saved"
  else
    local url=${3:-}
    if [ -z "$url" ]; then read -rsp "   Paste the webhook of $2 (nothing is shown): " url; echo; fi
    [[ "$url" =~ ^https://hooks\.slack\.com/services/ ]] || { echo "That is not a Slack webhook address. Nothing was saved." >&2; exit 1; }
    gcloud secrets describe "$1" >/dev/null 2>&1 || gcloud secrets create "$1" --replication-policy=user-managed --locations="$REGION"
    printf '%s' "$url" | gcloud secrets versions add "$1" --data-file=- >/dev/null
  fi
  gcloud secrets add-iam-policy-binding "$1" --member="serviceAccount:$RUNTIME" --role=roles/secretmanager.secretAccessor --quiet >/dev/null
}
if [ "$ENVIRONMENT" = staging ]; then # everything from staging goes to one channel
  both=""
  if [ -n "${NEW_WEBHOOKS:-}" ]; then read -rsp "   Paste the webhook of #staging-alerts (nothing is shown): " both; echo; fi
  save_webhook slack-tickets-webhook "#staging-alerts" "$both"
  save_webhook slack-errors-webhook "#staging-alerts" "$both"
else
  save_webhook slack-tickets-webhook "#summit-tickets"
  save_webhook slack-errors-webhook "#website-errors"
fi

step "Email to $ALERT_EMAIL when the API stops answering"
label="Tickets API ($ENVIRONMENT)"
channel=$(find_named notificationChannels "$ALERT_EMAIL")
[ -n "$channel" ] || channel=$(create notificationChannels "{\"type\":\"email\",\"displayName\":\"$ALERT_EMAIL\",\"labels\":{\"email_address\":\"$ALERT_EMAIL\"}}")
check=$(find_named uptimeCheckConfigs "$label")
[ -n "$check" ] || check=$(create uptimeCheckConfigs "{\"displayName\":\"$label\",\"period\":\"900s\",\"timeout\":\"30s\",
  \"monitoredResource\":{\"type\":\"uptime_url\",\"labels\":{\"project_id\":\"$PROJECT\",\"host\":\"$PROJECT.web.app\"}},
  \"httpCheck\":{\"path\":\"/api/health\",\"port\":443,\"useSsl\":true,\"validateSsl\":true}}")
policy=$(find_named alertPolicies "$label is down")
[ -n "$policy" ] || policy=$(create alertPolicies "{\"displayName\":\"$label is down\",\"combiner\":\"OR\",\"notificationChannels\":[\"$channel\"],
  \"conditions\":[{\"displayName\":\"No answer from /api/health\",\"conditionThreshold\":{
    \"filter\":\"metric.type=\\\"monitoring.googleapis.com/uptime_check/check_passed\\\" AND resource.type=\\\"uptime_url\\\" AND metric.label.check_id=\\\"${check##*/}\\\"\",
    \"comparison\":\"COMPARISON_GT\",\"thresholdValue\":1,\"duration\":\"0s\",\"trigger\":{\"count\":1},
    \"aggregations\":[{\"alignmentPeriod\":\"1200s\",\"perSeriesAligner\":\"ALIGN_NEXT_OLDER\",\"crossSeriesReducer\":\"REDUCE_COUNT_FALSE\",\"groupByFields\":[\"resource.label.*\"]}]}}]}")
echo "   done"

step "Last step, in GitHub"
echo "  Settings > Environments > $ENVIRONMENT > add the variable SLACK=on, then deploy again (Actions > deploy-gcp > Run workflow)."
echo "  Errors: https://console.cloud.google.com/errors?project=$PROJECT"
