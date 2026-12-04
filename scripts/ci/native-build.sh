#!/usr/bin/env bash
# Prebuild an example app and compile it, to prove generated native output builds.
# Usage: scripts/ci/native-build.sh <ios|android> <example-dir>
# Compile check only: no Simulator boot, no signing, no device run.
set -euo pipefail

platform="$1"
example="$2"
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root/$example"

hash_tree() {
  find "$1" -type f \
    -not -path '*/Pods/*' -not -path '*/build/*' -not -path '*/.gradle/*' \
    -not -name 'Podfile.lock' -not -name '*.xcworkspace*' \
    -print0 | sort -z | xargs -0 shasum | shasum | cut -d' ' -f1
}

echo "::group::prebuild $platform ($example)"
bunx expo prebuild -p "$platform" --no-install --clean
echo "::endgroup::"

# A second prebuild over the first must not change any generated file.
first="$(hash_tree "$platform")"
bunx expo prebuild -p "$platform" --no-install
second="$(hash_tree "$platform")"
if [ "$first" != "$second" ]; then
  echo "::error::A second prebuild changed files under $example/$platform (prebuild is not idempotent)."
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
