#!/usr/bin/env python3
"""CI only: the release notes of a pull request from staging into main (deploy-gcp.yml, docs/OPERATIONS.md).

  python3 tools/release_notes.py draft <number>   the pull request's description with its "## Release notes" section
                                                  filled in; prints nothing if someone wrote that section by hand
  python3 tools/release_notes.py slack <number>   the notes, formatted for Slack (used by tools/slack_deploy.sh)

Drafted notes are the titles of the pull requests in the release. Reads GitHub through the gh command (GH_TOKEN).
"""
import json, os, re, subprocess, sys

AUTO = "<!-- Drafted from the pull request titles, again at each push to staging. To write your own notes, delete this line. -->"
# from the heading to the next "## " heading, the attribution line or the end
SECTION = re.compile(r"^## Release notes[ \t]*\n(.*?)(?=^## |^🤖|\Z)", re.M | re.S | re.I)


def gh(path, *more):
    repo = os.environ.get("GITHUB_REPOSITORY", "ArchangX/archangx-website")
    return json.loads(subprocess.run(["gh", "api", f"repos/{repo}/{path}", *more], check=True, capture_output=True, encoding="utf-8").stdout)


def titles(commits):
    """One line per pull request merged into staging: its title is the first line of the merge commit's body."""
    found = {}
    for c in commits:
        subject, _, rest = c["commit"]["message"].partition("\n")
        m = re.match(r"Merge pull request #(\d+) from [^/\s]+/(\S+)", subject)
        if m and m[2] not in ("main", "staging"):
            found[m[1]] = rest.strip().split("\n")[0] or m[2]
        elif not m and (m := re.match(r"(.+) \(#(\d+)\)$", subject)):  # squash merge
            found[m[2]] = m[1]
    return [f"- {t} (#{n})" for n, t in found.items()]


def draft(body, commits):
    old = SECTION.search(body)
    if old and old[1].strip() and AUTO not in old[1]:
        return None
    new = "\n".join(["## Release notes", AUTO, "", *(titles(commits) or ["- Small changes"])]) + "\n\n"
    text = body[:old.start()] + new + body[old.end():] if old else (body.rstrip() + "\n\n" + new).lstrip()
    return None if text.strip() == body.strip() else text.rstrip() + "\n"


def slack(body, commits):
    m = SECTION.search(body)
    text = re.sub(r"<!--.*?-->", "", m[1], flags=re.S).strip() if m else ""
    text = text or "\n".join(titles(commits))
    for a, b in (("&", "&amp;"), ("<", "&lt;"), (">", "&gt;")):  # so that no text can ping the channel
        text = text.replace(a, b)
    text = re.sub(r"\[([^\]\n]+)\]\((https?://[^)\s|]+)\)", r"<\2|\1>", text)
    text = re.sub(r"^#{1,6} +(.+)$", r"*\1*", text, flags=re.M)
    text = re.sub(r"\*\*(.+?)\*\*", r"*\1*", text)
    text = re.sub(r"^(\s*)[-*] +", r"\1• ", text, flags=re.M)
    if len(text) > 2500:
        text = text[:2500].rsplit("\n", 1)[0] + "\n…"
    return text


if __name__ == "__main__":
    what, number = sys.argv[1], int(sys.argv[2])
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    body = (gh(f"pulls/{number}")["body"] or "").replace("\r\n", "\n")
    commits = [c for page in gh(f"pulls/{number}/commits?per_page=100", "--paginate", "--slurp") for c in page]
    print({"draft": draft, "slack": slack}[what](body, commits) or "", end="")
