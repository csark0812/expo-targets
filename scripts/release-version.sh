#!/usr/bin/env bash
# Computes and applies the expo-targets publish version.
#
# Inputs (env):
#   EVENT_NAME   github.event_name
#   VERSION      explicit version (workflow_dispatch), may be empty
#   BUMP_TYPE    patch|minor|major (workflow_dispatch fallback)
#   PR_LABELS    JSON array of PR label names (pull_request merge)
#   PR_TITLE     merged PR title (CHANGELOG fallback entry), may be empty
#   PR_NUMBER    merged PR number, may be empty
# Output: NEW_VERSION=<x.y.z> appended to $GITHUB_OUTPUT (or stdout).
set -euo pipefail

PKG_DIR="packages/expo-targets"

bump_from_labels() {
  # Exact label match only: "minor-docs" must not count as "minor".
  local labels="$1"
  if printf '%s' "$labels" | node -e 'const l=JSON.parse(require("fs").readFileSync(0,"utf8"));process.exit(l.includes("major")?0:1)'; then
    echo major
  elif printf '%s' "$labels" | node -e 'const l=JSON.parse(require("fs").readFileSync(0,"utf8"));process.exit(l.includes("minor")?0:1)'; then
    echo minor
  else
    echo patch
  fi
}

if [ "${EVENT_NAME:-}" = "workflow_dispatch" ] && [ -n "${VERSION:-}" ]; then
  npm version "$VERSION" --no-git-tag-version --allow-same-version --prefix "$PKG_DIR" >/dev/null
else
  if [ "${EVENT_NAME:-}" = "workflow_dispatch" ]; then
    bump="${BUMP_TYPE:-patch}"
  else
    bump="$(bump_from_labels "${PR_LABELS:-[]}")"
  fi
  case "$bump" in patch|minor|major) ;; *) echo "invalid bump type: $bump" >&2; exit 1 ;; esac
  npm version "$bump" --no-git-tag-version --prefix "$PKG_DIR" >/dev/null
fi

NEW_VERSION="$(node -p "require('./$PKG_DIR/package.json').version")"
echo "NEW_VERSION=$NEW_VERSION" >> "${GITHUB_OUTPUT:-/dev/stdout}"

# Cut the CHANGELOG release section (PR_TITLE / PR_NUMBER feed the fallback entry).
bun scripts/release-changelog.ts "$NEW_VERSION"

git add "$PKG_DIR/package.json" CHANGELOG.md
if git diff --cached --quiet; then
  echo "Version already at $NEW_VERSION; skipping release commit"
else
  git commit -m "chore: release v$NEW_VERSION [skip ci]"
fi
if git rev-parse "v$NEW_VERSION" >/dev/null 2>&1; then
  echo "Tag v$NEW_VERSION already exists"
else
  git tag "v$NEW_VERSION"
fi
