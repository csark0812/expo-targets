import path from 'node:path';

import type { TargetWorkspace } from '../observe/workspace';
import type {
  BundleResourcePlan,
  IOSTargetProps,
  SwiftFilePlan,
  SynchronizedFolderPlan,
} from './types';

const MANAGED_FILE_NAMES = new Set(['Info.plist', 'pods.rb']);
const MANAGED_CATALOGS = new Set(['Assets.xcassets', 'Stickers.xcassets']);

function toPosix(file: string): string {
  return file.split(path.sep).join('/');
}

function isHidden(entry: string): boolean {
  return entry.split('/').some((part) => part.startsWith('.'));
}

/**
 * True for entries the plugin already wires up on its own (plist, entitlements,
 * pods.rb, the user asset catalog it copies, tests, the legacy build folder).
 * Letting Xcode add them as well would duplicate outputs.
 */
function isManagedEntry(entry: string, workspace: TargetWorkspace): boolean {
  const parts = entry.split('/');
  const base = parts[parts.length - 1];
  if (MANAGED_FILE_NAMES.has(base) || base.endsWith('.entitlements')) {
    return true;
  }
  if (parts.length === 1 && MANAGED_CATALOGS.has(base)) {
    return true;
  }
  if (parts[0] === 'build' || parts.includes('Tests')) {
    return true;
  }
  return workspace.type === 'safari' && parts[0] === 'Resources';
}

function isExcepted({
  entry,
  workspace,
  plannedSwift,
  explicitResources,
}: {
  entry: string;
  workspace: TargetWorkspace;
  plannedSwift: Set<string>;
  explicitResources: Set<string>;
}): boolean {
  if (entry.endsWith('.swift')) {
    return !plannedSwift.has(entry);
  }
  return (
    isHidden(entry) ||
    explicitResources.has(entry) ||
    isManagedEntry(entry, workspace)
  );
}

/** Folder-relative posix paths of the plan entries that live in `folder`. */
function relativeInside(folder: string, files: string[]): Set<string> {
  const inside = new Set<string>();
  for (const file of files) {
    const relative = path.relative(folder, file);
    if (!(relative.startsWith('..') || path.isAbsolute(relative))) {
      inside.add(toPosix(relative));
    }
  }
  return inside;
}

/**
 * Plan an Xcode 16 synchronized root group for `<target>/ios`.
 *
 * Xcode adds every file in a synchronized folder to the target, so the plan
 * lists as membership exceptions everything the plugin must keep out: Swift
 * files it does not compile (tests, user copies a generated file replaces),
 * and files it already references some other way.
 */
export function planSynchronizedFolder({
  props,
  workspace,
  swiftFiles,
  bundleResources,
  platformProjectRoot,
  requiresCode,
}: {
  props: IOSTargetProps;
  workspace: TargetWorkspace;
  swiftFiles: SwiftFilePlan[];
  bundleResources: BundleResourcePlan[];
  platformProjectRoot: string;
  requiresCode: boolean;
}): SynchronizedFolderPlan | undefined {
  if (!(props.synchronizedFolder && requiresCode)) {
    return;
  }
  const folder = workspace.targetDirectory;
  const plannedSwift = relativeInside(
    folder,
    swiftFiles.map((file) => file.sourcePath)
  );
  const explicitResources = relativeInside(
    folder,
    bundleResources.map((resource) => resource.sourcePath)
  );
  // folderEntries is already in a stable order.
  const membershipExceptions = workspace.folderEntries.filter((entry) =>
    isExcepted({ entry, workspace, plannedSwift, explicitResources })
  );

  return {
    folderPath: folder,
    referencePath: toPosix(path.relative(platformProjectRoot, folder)),
    membershipExceptions,
  };
}
