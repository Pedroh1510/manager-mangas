#!/usr/bin/env bash
# Looks for secrets in the staged changes. Without gitleaks in the PATH, mise runs the CI version.
set -euo pipefail
cd "$(dirname "$0")/.."

scan=(gitleaks git --staged --redact --verbose --no-banner .)

# Running it, not just finding it: a mise shim with no active version is in the PATH but fails.
if gitleaks version >/dev/null 2>&1; then exec "${scan[@]}"; fi

version=$(sed -nE 's|.*zricethezav/gitleaks:v([0-9.]+)@.*|\1|p' .github/workflows/ci.yml)
if [ -z "$version" ]; then echo "no pinned gitleaks version in .github/workflows/ci.yml" >&2; exit 1; fi

if ! command -v mise >/dev/null; then
  echo "gitleaks not found: install gitleaks $version (https://github.com/gitleaks/gitleaks/releases)" >&2
  echo "or mise (https://mise.jdx.dev), which downloads it by itself" >&2
  exit 1
fi
exec mise exec "gitleaks@$version" -- "${scan[@]}"
