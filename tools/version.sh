#!/usr/bin/env bash
# Prints the version of the checked-out code: the day of its commit (Toronto time) and the commit's short id, e.g.
# 2026.12.17-2bb70ee. Nothing to bump by hand, and the same code always has the same version. Shown at the bottom right
# of every page, by /api/health, in error reports and in the #deployments messages.
set -euo pipefail
TZ=America/Toronto git log -1 --date=format-local:%Y.%m.%d --format=%cd-%h --abbrev=7
