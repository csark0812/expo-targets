/**
 * Reading target blocks back out of a Podfile.
 *
 * The plugin has to post-process the Podfile it just wrote (framework search
 * paths for React Native extensions, deployment targets for standalone ones),
 * which means re-discovering every extension target already in the file.
 */

import { listTargetBlocks } from './rubyBlocks';

export interface PodfileTargetRef {
  targetName: string;
  deploymentTarget: string;
}

export interface ExcludedPackagesTargetRef {
  targetName: string;
  packages: string[];
  linkerTokens: string[];
}

const PLATFORM_LINE = /platform\s+:ios,\s+'([^']+)'/;
/** Keep in sync with EXCLUDED_PACKAGES_MARKER in podfile.ts */
const EXCLUDED_PACKAGES_LINE =
  /# \[expo-targets-excluded-packages-list\]\s*(.+)/;
const EXCLUDED_LINKER_LINE = /# \[expo-targets-excluded-linker-list\]\s*(.+)/;

/** Target blocks nested anywhere inside the main target. */
function nestedTargetBlocks(
  podfile: string,
  mainTargetName: string
): { name: string; block: string }[] {
  const blocks = listTargetBlocks(podfile);
  const main = blocks.find((b) => b.name === mainTargetName);
  if (!main) {
    return [];
  }
  return blocks
    .filter((b) => b !== main && b.start > main.start && b.end <= main.end)
    .map((b) => ({ name: b.name, block: podfile.slice(b.start, b.end) }));
}

/**
 * React Native extension targets nested in the main target. They use
 * `inherit! :search_paths` so they don't pull in incompatible pods like Expo,
 * which is also why they need extra framework search paths afterwards.
 */
export function findReactNativeExtensionTargets(
  podfile: string,
  {
    mainTargetName,
    fallbackDeploymentTarget,
  }: { mainTargetName: string; fallbackDeploymentTarget: string }
): PodfileTargetRef[] {
  return nestedTargetBlocks(podfile, mainTargetName)
    .filter(({ block }) => block.includes('inherit! :search_paths'))
    .map(({ name, block }) => ({
      targetName: name,
      deploymentTarget:
        block.match(PLATFORM_LINE)?.[1] || fallbackDeploymentTarget,
    }));
}

/**
 * Nested RN targets that declare `excludedPackages` via the marker comment.
 * Used to rebuild the `post_integrate` strip hook after each target apply.
 */
export function findExcludedPackagesTargets(
  podfile: string,
  mainTargetName: string
): ExcludedPackagesTargetRef[] {
  return nestedTargetBlocks(podfile, mainTargetName)
    .filter(({ block }) => block.includes('inherit! :search_paths'))
    .map(({ name, block }) => {
      const match = block.match(EXCLUDED_PACKAGES_LINE);
      const packages = (match?.[1] ?? '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const linkerMatch = block.match(EXCLUDED_LINKER_LINE);
      const linkerTokens = (linkerMatch?.[1] ?? '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      return { targetName: name, packages, linkerTokens };
    })
    .filter((t) => t.packages.length > 0 || t.linkerTokens.length > 0);
}

/**
 * Standalone extension targets: top-level siblings of the main target that
 * declare their own `platform :ios`.
 */
export function findStandaloneExtensionTargets(
  podfile: string,
  mainTargetName: string
): PodfileTargetRef[] {
  return listTargetBlocks(podfile).flatMap((block) => {
    if (block.depth !== 0 || block.name === mainTargetName) {
      return [];
    }
    const platform = podfile
      .slice(block.bodyStart, block.bodyEnd)
      .match(PLATFORM_LINE)?.[1];
    return platform
      ? [{ targetName: block.name, deploymentTarget: platform }]
      : [];
  });
}

/**
 * Highest deployment target among the given targets, so the Podfile platform
 * line can be raised to match and avoid linker errors.
 */
export function highestDeploymentTarget(
  targets: PodfileTargetRef[]
): string | undefined {
  if (targets.length === 0) {
    return;
  }

  return targets.reduce((highest, target) =>
    Number.parseFloat(target.deploymentTarget) >
    Number.parseFloat(highest.deploymentTarget)
      ? target
      : highest
  ).deploymentTarget;
}
