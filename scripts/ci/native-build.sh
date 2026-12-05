#!/usr/bin/env bash
# Prebuild an example app and compile it, to prove generated native output builds.
# Usage: scripts/ci/native-build.sh <ios|android> <example-dir> [targets-only]
# Compile check only: no Simulator boot, no signing, no device run.
# targets-only (iOS): skip pods and the host app; build every extension target
# for device in Release, then check each appex Info.plist the way installd does.
set -euo pipefail

platform="$1"
example="$2"
mode="${3:-full}"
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
blocking="$(echo "$changed" | sed '/^$/d')"
if [ -n "$blocking" ]; then
  echo "::error::A second prebuild changed files in $example (prebuild is not idempotent):"
  echo "$blocking"
  exit 1
fi

if [ "$platform" = "ios" ] && [ "$mode" = "targets-only" ]; then
  # Native-only extension targets don't link Pods, so they build on their own.
  project="$(ls -d ios/*.xcodeproj | head -n1)"
  host="$(basename "$project" .xcodeproj)"
  log="$root/xcodebuild-$(basename "$example").log"
  : > "$log"
  targets="$(xcodebuild -list -json -project "$project" |
    python3 -c 'import json,sys; [print(t) for t in json.load(sys.stdin)["project"]["targets"]]' |
    grep -vx "$host")"
  if [ -z "$targets" ]; then
    echo "::error::No extension targets in $project"
    exit 1
  fi
  for target in $targets; do
    echo "::group::xcodebuild $target"
    xcodebuild \
      -project "$project" \
      -target "$target" \
      -configuration Release \
      -sdk iphoneos \
      SYMROOT="$PWD/ios/build" \
      CODE_SIGNING_ALLOWED=NO \
      COMPILER_INDEX_STORE_ENABLE=NO \
      build | tee -a "$log" | grep -E 'error:|\*\* BUILD' || true
    echo "::endgroup::"
  done
  failed="$(grep -c '\*\* BUILD FAILED \*\*' "$log" || true)"
  if [ "$failed" != "0" ]; then
    echo "::error::$failed extension target(s) failed to build in $example"
    exit 1
  fi
  for appex in ios/build/Release-iphoneos/*.appex; do
    python3 "$root/scripts/ci/check-appex-plist.py" "$appex"
  done
  exit 0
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
  log="$root/xcodebuild-$(basename "$example").log"
  if ! grep -q '\*\* BUILD SUCCEEDED \*\*' "$log"; then
    # The filtered stream above can hide the cause (e.g. multi-line cycle
    # reports). Show the log's tail without xcodebuild's stack-frame noise.
    echo "::group::xcodebuild log tail"
    grep -vE '^ +[0-9]+ +[-+]\[' "$log" | tail -n 150 || true
    echo "::endgroup::"
    exit 1
  fi
else
  (cd android && ./gradlew :app:assembleDebug --no-daemon --stacktrace)
fi
