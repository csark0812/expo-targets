import type { XcodeProject } from '@expo/config-plugins';

import type { Logger } from '../../../logger';
import { ensureShellScriptPhase } from './shellScriptPhase';

const PHASE_NAME = '[expo-targets] Copy Frameworks into App Clip';

/**
 * Host post-embed script: RN App Clips link Expo/RN via @rpath but CocoaPods
 * only embeds frameworks into the host (`inherit! :search_paths` on the clip).
 * App Clips are separate processes, so copy host Frameworks into the nested
 * AppClips/*.app after both products exist.
 */
export function buildCopyFrameworksIntoAppClipScript(
  clipProductName: string
): string {
  const safe = clipProductName.replace(/"/g, '').replace(/\.app$/i, '');
  return `set -euo pipefail
HOST_APP="\${TARGET_BUILD_DIR}/\${FULL_PRODUCT_NAME}"
CLIP_APP="\${HOST_APP}/AppClips/${safe}.app"
HOST_FW="\${HOST_APP}/Frameworks"
CLIP_FW="\${CLIP_APP}/Frameworks"

# CocoaPods may schedule [CP] Embed Pods Frameworks after this phase — run
# the host embed script first so Frameworks exist before we copy.
EMBED_SH=$(ls "$PODS_ROOT/Target Support Files"/Pods-*/Pods-*-frameworks.sh 2>/dev/null | grep -v '${safe}' | head -1 || true)
if [[ -n "\${EMBED_SH:-}" && -f "$EMBED_SH" ]]; then
  export FRAMEWORKS_FOLDER_PATH="\${FULL_PRODUCT_NAME}/Frameworks"
  /bin/sh "$EMBED_SH" || true
fi

if [[ ! -d "$HOST_FW" ]]; then
  echo "note: no host Frameworks at $HOST_FW — skip App Clip framework copy"
  exit 0
fi
if [[ ! -d "$CLIP_APP" ]]; then
  echo "warning: App Clip missing at $CLIP_APP — skip framework copy"
  exit 0
fi
mkdir -p "$CLIP_FW"
rsync -a "$HOST_FW/" "$CLIP_FW/"
echo "Copied host Frameworks into $CLIP_FW"

# Sibling product (BUILT_PRODUCTS_DIR/${safe}.app) is what Xcode/simctl
# install when launching the App Clip scheme — keep it in sync too.
SIBLING_APP="\${BUILT_PRODUCTS_DIR}/${safe}.app"
if [[ -d "$SIBLING_APP" && "$SIBLING_APP" != "$CLIP_APP" ]]; then
  mkdir -p "$SIBLING_APP/Frameworks"
  rsync -a "$HOST_FW/" "$SIBLING_APP/Frameworks/"
  echo "Copied host Frameworks into $SIBLING_APP/Frameworks"
fi

# Re-apply JS bundle after Embed App Clips (Create .app can drop it).
copy_jsbundle() {
  local dest="$1"
  if [[ -f "$dest/main.jsbundle" ]]; then
    return 0
  fi
  for candidate in \\
    "\${CONFIGURATION_BUILD_DIR}/${safe}-main.jsbundle" \\
    "\${BUILT_PRODUCTS_DIR}/${safe}-main.jsbundle" \\
    "\${TARGET_BUILD_DIR}/${safe}.app/main.jsbundle" \\
    "\${BUILT_PRODUCTS_DIR}/${safe}.app/main.jsbundle" \\
    "$CLIP_APP/main.jsbundle"
  do
    if [[ -f "$candidate" ]]; then
      cp "$candidate" "$dest/main.jsbundle"
      echo "Copied JS bundle from $candidate → $dest"
      return 0
    fi
  done
  return 1
}
copy_jsbundle "$CLIP_APP" || echo "warning: no main.jsbundle for nested App Clip"
if [[ -d "\${SIBLING_APP:-}" ]]; then
  copy_jsbundle "$SIBLING_APP" || true
fi
`;
}

/**
 * Idempotent host shell phase: copy Frameworks into AppClips/<clip>.app.
 * Only needed for React Native App Clips (dynamic @rpath Expo/RN frameworks).
 */
export function ensureCopyFrameworksIntoAppClipPhase({
  project,
  mainTargetUuid,
  clipProductName,
  logger,
}: {
  project: XcodeProject;
  mainTargetUuid: string;
  clipProductName: string;
  logger?: Logger;
}): void {
  const result = ensureShellScriptPhase(project, mainTargetUuid, {
    name: PHASE_NAME,
    script: buildCopyFrameworksIntoAppClipScript(clipProductName),
    // Must run after CocoaPods embeds frameworks into the host .app.
    moveToEnd: true,
  });
  logger?.log(
    `${result === 'added' ? 'Added' : 'Updated'} ${PHASE_NAME} for ${clipProductName}`
  );
}
