#!/usr/bin/env bash
# Publishes the app. GitHub Pages serves the `main` branch, which holds a
# single-folder ("flat") copy of the app; the source lives on `source`.
# Usage: tools/publish.sh "commit message"      (run from a checkout of `source`)
set -euo pipefail
cd "$(dirname "$0")/.."
msg="${1:?usage: tools/publish.sh \"commit message\"}"
npm test
tmp="$(mktemp -d)"
node tools/flat.mjs "$tmp/site"
node tools/dev/checkflat.mjs "$tmp/site"
git fetch --depth 20 origin main
git worktree add --detach "$tmp/main" origin/main
find "$tmp/main" -maxdepth 1 -type f ! -name README.md ! -name .git -delete     # files dropped from the app go away too
cp "$tmp/site"/* "$tmp/main"/
git -C "$tmp/main" add -A
if git -C "$tmp/main" diff --cached --quiet; then echo "nothing to publish"
else git -C "$tmp/main" commit -q -m "$msg"; git -C "$tmp/main" -c push.negotiate=true push origin HEAD:main; echo "published"; fi
git worktree remove --force "$tmp/main"
