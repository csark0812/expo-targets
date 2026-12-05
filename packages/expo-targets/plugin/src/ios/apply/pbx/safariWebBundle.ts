import type { XcodeProject } from '@expo/config-plugins';

import type { Logger } from '../../../logger';
import type { SafariWebBundlePlan } from '../../plan/types';
import { ensureShellScriptPhase } from './shellScriptPhase';

const PHASE_NAME = 'Export Safari Web Bundle';

/**
 * Shell phase that invokes the expo-targets Safari web export helper.
 */
export function buildSafariWebBundleShellScript(
  plan: SafariWebBundlePlan
): string {
  // Single-quoted for the shell: nothing inside expands; embedded ' is escaped.
  const quotedTarget = `'${plan.targetName.replace(/'/g, `'\\''`)}'`;
  return `if [[ -f "$PODS_ROOT/../.xcode.env" ]]; then
  source "$PODS_ROOT/../.xcode.env"
fi
if [[ -f "$PODS_ROOT/../.xcode.env.local" ]]; then
  source "$PODS_ROOT/../.xcode.env.local"
fi

export PROJECT_ROOT="$PROJECT_DIR"/..

if [[ "$SKIP_SAFARI_EXPORT" = "1" ]]; then
  echo "expo-targets: SKIP_SAFARI_EXPORT=1, skipping Safari web export"
  exit 0
fi

if [[ -z "$NODE_BINARY" ]]; then
  export NODE_BINARY=node
fi

SCRIPT="$("$NODE_BINARY" --print "require.resolve('expo-targets/package.json')")"
SCRIPT="\${SCRIPT%/package.json}/bin/expo-targets.js"

cd "$PROJECT_ROOT"
"$NODE_BINARY" "$SCRIPT" export-safari --target ${quotedTarget}
`;
}

/**
 * Ensure the target has an idempotent Safari web export shell phase.
 *
 * The phase writes `Resources/popup.js`, which Copy Bundle Resources then
 * copies into the appex. It must run before that phase: appended after it,
 * Xcode sees the copy waiting on a later phase and fails the build with
 * "Cycle inside <Target>".
 */
export function ensureSafariWebBundlePhase({
  project,
  targetUuid,
  plan,
  logger,
}: {
  project: XcodeProject;
  targetUuid: string;
  plan: SafariWebBundlePlan;
  logger?: Logger;
}): void {
  const result = ensureShellScriptPhase(project, targetUuid, {
    name: PHASE_NAME,
    script: buildSafariWebBundleShellScript(plan),
    inputPaths: [
      `"$(SRCROOT)/${plan.entryFile}"`,
      '"$(SRCROOT)/.xcode.env"',
      '"$(SRCROOT)/.xcode.env.local"',
    ],
    outputPaths: [`"$(SRCROOT)/${plan.popupJsReferencePath}"`],
    beforePhaseIsa: 'PBXResourcesBuildPhase',
  });
  logger?.log(
    `${result === 'added' ? 'Added' : 'Updated'} ${PHASE_NAME} for entry ${plan.entryFile}`
  );
}
