#!/usr/bin/env bash
# CI only: tells the Slack deployments channel how a deploy ended. Used by deploy.yml and deploy-gcp.yml.
#
#   bash tools/slack_deploy.sh <Staging|Production> <site address> <result of each job>...
#
# Needs the GitHub secret SLACK_DEPLOYMENTS_WEBHOOK; without it, nothing is sent. A nightly rebuild is only reported
# when it fails. A production release also lists its release notes (tools/release_notes.py, needs GH_TOKEN). A problem
# with Slack or the notes never fails the deploy.
set -euo pipefail
where=$1 site=$2; shift 2
[ -n "${SLACK_DEPLOYMENTS_WEBHOOK:-}" ] || { echo "SLACK_DEPLOYMENTS_WEBHOOK is not set: nothing sent"; exit 0; }

case " $* " in
  *" failure "*)   head=":x: *$where deploy failed*" ;;
  *" cancelled "*) head=":warning: *$where deploy cancelled*" ;;
  *)               head=":rocket: *$where deployed*"
                   [ "${GITHUB_EVENT_NAME:-}" != schedule ] || { echo "the nightly rebuild went well: nothing sent"; exit 0; } ;;
esac
# a merged pull request is named by its title, which is the first line of the merge commit's body
head="$head · v$(bash "$(dirname "$0")/version.sh")"
what=$(git log -1 --format=%s); title=$(git log -1 --format=%b | sed -n 1p)
if [[ "$what" =~ ^Merge\ pull\ request\ (#[0-9]+) ]] && [ -n "$title" ]; then what="$title (${BASH_REMATCH[1]})"; fi
notes=
if [ "$where" = Production ] && [ "${GITHUB_EVENT_NAME:-}" = push ] && [[ "$head" == :rocket:* && "$what" =~ \(#([0-9]+)\)$ ]]; then
  notes=$(python3 "$(dirname "$0")/release_notes.py" slack "${BASH_REMATCH[1]}") || { notes=; echo "::warning::The release notes could not be read."; }
fi

message=$(HEAD_LINE=$head WHAT=$what SITE=$site NOTES=$notes python3 - <<'PY'
import html, json, os
e = os.environ
notes = "\n*What’s new*\n%s\n" % e["NOTES"] if e["NOTES"] else ""
text = "%s\n%s, by %s\n%s<%s|Open the site> · <%s/%s/actions/runs/%s|Details>" % (
    e["HEAD_LINE"], html.escape(e["WHAT"], quote=False), html.escape(e.get("GITHUB_ACTOR", "?")), notes, e["SITE"],
    e["GITHUB_SERVER_URL"], e["GITHUB_REPOSITORY"], e["GITHUB_RUN_ID"])
print(json.dumps({"text": text, "unfurl_links": False}))
PY
)
curl -fsS -m 10 -o /dev/null -H "Content-Type: application/json" --data-binary "$message" "$SLACK_DEPLOYMENTS_WEBHOOK" \
  || echo "::warning::Slack was not told about this deploy."
