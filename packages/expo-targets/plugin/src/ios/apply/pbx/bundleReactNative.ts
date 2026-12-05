import type { XcodeProject } from '@expo/config-plugins';
import type { Logger } from '../../../logger';
import type { BundleReactNativePlan } from '../../plan/types';
import { ensureShellScriptPhase } from './shellScriptPhase';

const PHASE_NAME = 'Bundle React Native code and images';

/**
 * Shell phase for RN extension/clip targets. Mirrors the Expo host script, but
 * pins `ENTRY_FILE` to this target's entry so Release embeds the correct
 * `main.jsbundle` into the appex (not the host app entry).
 */
export function buildExtensionBundleShellScript(entryFile: string): string {
  // entryFile is project-root relative; keep it free of shell metacharacters.
  const safeEntry = entryFile.replace(/"/g, '');
  return `if [[ -f "$PODS_ROOT/../.xcode.env" ]]; then
  source "$PODS_ROOT/../.xcode.env"
fi
if [[ -f "$PODS_ROOT/../.xcode.env.local" ]]; then
  source "$PODS_ROOT/../.xcode.env.local"
fi

# The project root by default is one level up from the ios directory
export PROJECT_ROOT="$PROJECT_DIR"/..

# Pin this target's JS entry (not the host app entry).
export ENTRY_FILE="$PROJECT_ROOT/${safeEntry}"

if [[ "$CONFIGURATION" = *Debug* ]]; then
  export SKIP_BUNDLING=1
fi

if [[ -z "$CLI_PATH" ]]; then
  # Use Expo CLI
  export CLI_PATH="$("$NODE_BINARY" --print "require.resolve('@expo/cli', { paths: [require.resolve('expo/package.json')] })")"
fi
if [[ -z "$BUNDLE_COMMAND" ]]; then
  # Default Expo CLI command for bundling
  export BUNDLE_COMMAND="export:embed"
fi

# Source .xcode.env.updates if it exists to allow
# SKIP_BUNDLING to be unset if needed
if [[ -f "$PODS_ROOT/../.xcode.env.updates" ]]; then
  source "$PODS_ROOT/../.xcode.env.updates"
fi
# Source local changes to allow overrides
# if needed
if [[ -f "$PODS_ROOT/../.xcode.env.local" ]]; then
  source "$PODS_ROOT/../.xcode.env.local"
fi

# Bundle into a per-target staging dir. react-native-xcode.sh writes its
# intermediate bundle to $CONFIGURATION_BUILD_DIR/main.jsbundle, a path every
# RN target and the host share; parallel target builds race on it and an appex
# can embed another target's JS. Stage per target, then copy into the product.
ET_RN_OUT="$CONFIGURATION_BUILD_DIR"
ET_RN_STAGE="$TARGET_TEMP_DIR/expo-targets-rn"
rm -rf "$ET_RN_STAGE"
mkdir -p "$ET_RN_STAGE/$UNLOCALIZED_RESOURCES_FOLDER_PATH"
ET_RN_XCODE_SH=\`"$NODE_BINARY" --print "require('path').dirname(require.resolve('react-native/package.json')) + '/scripts/react-native-xcode.sh'"\`
CONFIGURATION_BUILD_DIR="$ET_RN_STAGE" "$ET_RN_XCODE_SH" || exit $?

# Copy this target's own bundle and assets into its product (and into
# TARGET_BUILD_DIR when it differs, e.g. archives), plus a stable sidecar for
# the host post-embed phase (App Clip).
ET_RN_RES="$ET_RN_STAGE/$UNLOCALIZED_RESOURCES_FOLDER_PATH"
if [[ -f "$ET_RN_RES/main.jsbundle" ]]; then
  for dest in \\
    "$ET_RN_OUT/$UNLOCALIZED_RESOURCES_FOLDER_PATH" \\
    "$TARGET_BUILD_DIR/$WRAPPER_NAME"
  do
    mkdir -p "$dest"
    ditto "$ET_RN_RES" "$dest"
  done
  cp "$ET_RN_RES/main.jsbundle" "\${ET_RN_OUT}/\${PRODUCT_NAME}-main.jsbundle"
  echo "expo-targets: placed $PRODUCT_NAME main.jsbundle (staged → wrapper + sidecar)"
fi
`;
}

/**
 * Ensure the target has an idempotent Bundle RN shell phase for `plan`.
 */
export function ensureBundleReactNativePhase({
  project,
  targetUuid,
  plan,
  logger,
}: {
  project: XcodeProject;
  targetUuid: string;
  plan: BundleReactNativePlan;
  logger?: Logger;
}): void {
  const result = ensureShellScriptPhase(project, targetUuid, {
    name: PHASE_NAME,
    script: buildExtensionBundleShellScript(plan.entryFile),
    inputPaths: ['"$(SRCROOT)/.xcode.env"', '"$(SRCROOT)/.xcode.env.local"'],
  });
  logger?.log(
    `${result === 'added' ? 'Added' : 'Updated'} ${PHASE_NAME} for entry ${plan.entryFile}`
  );
}
