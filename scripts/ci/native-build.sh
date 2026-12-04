#!/usr/bin/env bash
# Prebuild an example app and compile it, to prove generated native output builds.
# Usage: scripts/ci/native-build.sh <ios|android> <example-dir>
# Compile check only: no Simulator boot, no signing, no device run.
set -euo pipefail

platform="$1"
example="$2"
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root/$example"

hash_list() {
  find "$1" -type f \
    -not -path '*/Pods/*' -not -path '*/build/*' -not -path '*/.gradle/*' \
    -not -name 'Podfile.lock' -not -path '*.xcworkspace/*' \
    -print0 | sort -z | xargs -0 shasum
}

echo "::group::prebuild $platform ($example)"
bunx expo prebuild -p "$platform" --no-install --clean
echo "::endgroup::"

# A second prebuild over the first must not change any generated file.
hash_list "$platform" > "$RUNNER_TEMP/prebuild-1.txt"
bunx expo prebuild -p "$platform" --no-install
hash_list "$platform" > "$RUNNER_TEMP/prebuild-2.txt"
changed="$(diff "$RUNNER_TEMP/prebuild-1.txt" "$RUNNER_TEMP/prebuild-2.txt" | grep '^>' | awk '{print $3}' || true)"
# Known: project.pbxproj object IDs are random on every run (xcode generateUuid).
# Report it without failing until IDs are deterministic; fail on anything else.
blocking="$(echo "$changed" | grep -v '/project.pbxproj$' | sed '/^$/d' || true)"
if echo "$changed" | grep -q '/project.pbxproj$'; then
  echo "::warning::A second prebuild rewrote project.pbxproj in $example (random object IDs; known issue)."
fi
if [ -n "$blocking" ]; then
  echo "::error::A second prebuild changed files in $example (prebuild is not idempotent):"
  echo "$blocking"
  exit 1
fi

if [ "$platform" = "ios" ]; then
  echo "::group::pod install"
  (cd ios && pod install)
  echo "::endgroup::"
  workspace="$(ls -d ios/*.xcworkspace | head -n1)"
  scheme="$(basename "$workspace" .xcworkspace)"
  set -o pipefail
  xcodebuild \
    -workspace "$workspace" \
    -scheme "$scheme" \
    -configuration Debug \
    -sdk iphonesimulator \
    -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath ios/build \
    CODE_SIGNING_ALLOWED=NO \
    COMPILER_INDEX_STORE_ENABLE=NO \
    build | tee "$root/xcodebuild-$(basename "$example").log" | grep -E 'error:|warning: .*ExpoTargets|\*\* BUILD' || true
  grep -q '\*\* BUILD SUCCEEDED \*\*' "$root/xcodebuild-$(basename "$example").log"
else
  (cd android && ./gradlew :app:assembleDebug --no-daemon --stacktrace)
fi
