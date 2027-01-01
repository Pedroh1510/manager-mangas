#!/usr/bin/env bash
# Runs the same SAST as the CI: the sast-rules commit comes from ci.yml.
set -euo pipefail
cd "$(dirname "$0")/.."

sha=$(sed -nE 's|.*Pedroh1510/sast-rules/\.github/workflows/sast\.yml@([0-9a-f]{40}).*|\1|p' .github/workflows/ci.yml)
if [ -z "$sha" ]; then echo "no pinned sast-rules commit in .github/workflows/ci.yml" >&2; exit 1; fi

dir="${XDG_CACHE_HOME:-$HOME/.cache}/sast-rules/$sha"
if [ ! -d "$dir" ]; then
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  git clone --quiet https://github.com/Pedroh1510/sast-rules "$tmp/repo"
  git -C "$tmp/repo" checkout --quiet "$sha"
  mkdir -p "$(dirname "$dir")"
  mv "$tmp/repo" "$dir"
fi
node "$dir/bin/sast.mjs" "$@"
