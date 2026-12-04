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

\`"$NODE_BINARY" --print "require('path').dirname(require.resolve('react-native/package.json')) + '/scripts/react-native-xcode.sh'"\`

# App Clip / appex: export:embed often leaves main.jsbundle in
# CONFIGURATION_BUILD_DIR; Xcode's later "Create .app" can also drop an
# in-wrapper copy. Persist a stable sidecar for the host embed phase.
for candidate in \\
  "$CONFIGURATION_BUILD_DIR/main.jsbundle" \\
  "$TARGET_BUILD_DIR/main.jsbundle" \\
  "$TARGET_BUILD_DIR/$WRAPPER_NAME/main.jsbundle"
do
  if [[ -f "$candidate" ]]; then
    WRAPPER="\${TARGET_BUILD_DIR}/\${WRAPPER_NAME}"
    mkdir -p "$WRAPPER"
    cp "$candidate" "$WRAPPER/main.jsbundle" || true
    # Sidecar next to the .app so host post-embed can re-copy after Create.
    cp "$candidate" "\${CONFIGURATION_BUILD_DIR}/\${PRODUCT_NAME}-main.jsbundle"
    echo "expo-targets: placed main.jsbundle ($candidate → wrapper + sidecar)"
    break
  fi
done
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
