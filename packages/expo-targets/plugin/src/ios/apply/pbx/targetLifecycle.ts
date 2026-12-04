import type { XcodeProject } from '@expo/config-plugins';
import { IOSConfig } from '@expo/config-plugins';

import type { XcodeTarget } from './types';

/**
 * Finding, de-duplicating and relating native targets in a PBX project.
 */

export const { getProjectName, getApplicationNativeTarget } =
  IOSConfig.XcodeUtils;

/**
 * Native target names are stored quoted in the pbxproj (`"MyTarget"`), so
 * comparisons have to be made on the unquoted value — otherwise a target
 * created by a previous prebuild is never recognized and gets duplicated.
 */
function unquoteName(name: unknown): string | undefined {
  if (typeof name !== 'string') {
    return;
  }
  return name.replace(/^"|"$/g, '');
}

const unquoteSetting = unquoteName;

function isWatchOsApplicationTarget(
  configs: Record<string, { buildSettings?: Record<string, unknown> }>,
  buildConfigs: { value: string }[]
): boolean {
  return buildConfigs.some((entry) => {
    const settings = configs[entry.value]?.buildSettings || {};
    const sdk = unquoteSetting(settings.SDKROOT);
    return (
      sdk === 'watchos' ||
      typeof settings.WATCHOS_DEPLOYMENT_TARGET === 'string'
    );
  });
}

function isWatchApplicationProduct(target: { productType?: unknown }): boolean {
  return (
    unquoteSetting(target?.productType) === 'com.apple.product-type.application'
  );
}

/**
 * Find the watchOS companion application target UUID (not the iOS host).
 * Identified by application product type + watchos SDK / WATCHOS_DEPLOYMENT_TARGET.
 */
export function findWatchCompanionTargetUuid(
  project: XcodeProject
): string | undefined {
  const xcodeProject = project as any;
  const nativeTargets = xcodeProject.hash.project.objects.PBXNativeTarget || {};
  const configLists = xcodeProject.pbxXCConfigurationList?.() || {};
  const configs = xcodeProject.pbxXCBuildConfigurationSection?.() || {};

  for (const key in nativeTargets) {
    if (
      key.endsWith('_comment') ||
      !isWatchApplicationProduct(nativeTargets[key])
    ) {
      continue;
    }

    const list = configLists[nativeTargets[key]?.buildConfigurationList];
    const buildConfigs = list?.buildConfigurations || [];
    if (isWatchOsApplicationTarget(configs, buildConfigs)) {
      return key;
    }
  }
}

/**
 * Find a target UUID by its product name.
 */
export function findTargetByProductName({
  project,
  productName,
}: {
  project: XcodeProject;
  productName: string;
}): string | undefined {
  const xcodeProject = project as any;
  const pbxNativeTargetSection =
    xcodeProject.hash.project.objects.PBXNativeTarget || {};

  for (const key in pbxNativeTargetSection) {
    if (key.endsWith('_comment')) {
      continue;
    }
    const target = pbxNativeTargetSection[key];
    if (unquoteName(target?.name) === productName) {
      return key;
    }
  }
}

/**
 * Find all target UUIDs with a given product name (detects duplicates)
 */
export function findAllTargetsByProductName({
  project,
  productName,
}: {
  project: XcodeProject;
  productName: string;
}): string[] {
  const xcodeProject = project as any;
  const pbxNativeTargetSection =
    xcodeProject.hash.project.objects.PBXNativeTarget || {};
  const matchingTargets: string[] = [];

  for (const key in pbxNativeTargetSection) {
    if (key.endsWith('_comment')) {
      continue;
    }
    const target = pbxNativeTargetSection[key];
    if (unquoteName(target?.name) === productName) {
      matchingTargets.push(key);
    }
  }

  return matchingTargets;
}

/**
 * Remove duplicate targets with the same product name, keeping only the first one
 */
export function removeDuplicateTargets({
  project,
  productName,
}: {
  project: XcodeProject;
  productName: string;
}): number {
  const allTargets = findAllTargetsByProductName({ project, productName });

  if (allTargets.length <= 1) {
    return 0;
  }

  const [_keepTarget, ...duplicates] = allTargets;

  for (const targetUuid of duplicates) {
    removeTarget(project, targetUuid);
  }

  return duplicates.length;
}

function deleteObject(
  objects: Record<string, any>,
  section: string,
  uuid: string | undefined
): void {
  if (!(uuid && objects[section])) {
    return;
  }
  delete objects[section][uuid];
  delete objects[section][`${uuid}_comment`];
}

/**
 * Remove a native target and the objects only it owns: build phases, the
 * configuration list and its configurations, and dependencies pointing at it.
 * Read everything off the target before deleting it (deleting first used to
 * leave the configuration list orphaned).
 */
function removeTarget(project: XcodeProject, targetUuid: string): void {
  const objects = (project as any).hash.project.objects;
  const target = objects.PBXNativeTarget?.[targetUuid];
  const phaseSections = Object.keys(objects).filter((section) =>
    section.endsWith('BuildPhase')
  );
  for (const phase of target?.buildPhases ?? []) {
    for (const section of phaseSections) {
      deleteObject(objects, section, phase.value);
    }
  }

  const configListUuid = target?.buildConfigurationList;
  const configList = objects.XCConfigurationList?.[configListUuid];
  for (const config of configList?.buildConfigurations ?? []) {
    deleteObject(objects, 'XCBuildConfiguration', config.value);
  }
  deleteObject(objects, 'XCConfigurationList', configListUuid);

  removeDependenciesOn(objects, targetUuid);
  deleteObject(objects, 'PBXNativeTarget', targetUuid);
  detachTargetFromProject(objects.PBXProject, targetUuid);
}

/** Drop PBXTargetDependency entries (and their proxies) that point at `targetUuid`. */
function removeDependenciesOn(
  objects: Record<string, any>,
  targetUuid: string
): void {
  const deps = objects.PBXTargetDependency ?? {};
  const doomed = new Set(
    Object.keys(deps).filter(
      (key) => !key.endsWith('_comment') && deps[key]?.target === targetUuid
    )
  );
  if (doomed.size === 0) {
    return;
  }
  for (const depUuid of doomed) {
    deleteObject(objects, 'PBXContainerItemProxy', deps[depUuid]?.targetProxy);
    deleteObject(objects, 'PBXTargetDependency', depUuid);
  }
  for (const [key, native] of Object.entries<any>(
    objects.PBXNativeTarget ?? {}
  )) {
    if (!key.endsWith('_comment') && Array.isArray(native?.dependencies)) {
      native.dependencies = native.dependencies.filter(
        (dep: { value: string }) => !doomed.has(dep.value)
      );
    }
  }
}

function detachTargetFromProject(
  projectSection: Record<string, any> | undefined,
  targetUuid: string
): void {
  for (const projectKey in projectSection) {
    if (projectKey.endsWith('_comment')) {
      continue;
    }
    const projectObj = projectSection[projectKey];
    if (projectObj?.targets) {
      projectObj.targets = projectObj.targets.filter(
        (t: any) => t.value !== targetUuid
      );
    }
  }
}

/**
 * Set product type for a native target.
 * Useful for App Clips which need special product type after creation.
 */
export function setProductType({
  target,
  productType,
}: {
  target: XcodeTarget;
  productType: string;
}): void {
  const nativeTarget = target.pbxNativeTarget || target.target;
  if (nativeTarget) {
    nativeTarget.productType = productType;
  }
}

/**
 * Check if target dependency already exists
 */
export function hasTargetDependency({
  project,
  mainTargetUuid,
  dependentTargetUuid,
}: {
  project: XcodeProject;
  mainTargetUuid: string;
  dependentTargetUuid: string;
}): boolean {
  const xcodeProject = project as any;
  const mainTarget =
    xcodeProject.hash.project.objects.PBXNativeTarget[mainTargetUuid];

  if (!mainTarget?.dependencies) {
    return false;
  }

  const dependencies = xcodeProject.hash.project.objects.PBXTargetDependency;
  if (!dependencies) {
    return false;
  }

  return mainTarget.dependencies.some((dep: any) => {
    const depUuid = dep.value;
    const dependency = dependencies[depUuid];
    return dependency && dependency.target === dependentTargetUuid;
  });
}

/**
 * Add target dependency from main app to extension/clip target.
 * Ensures PBXTargetDependency and PBXContainerItemProxy sections exist.
 */
export function addTargetDependency({
  project,
  mainTargetUuid,
  dependentTargetUuid,
}: {
  project: XcodeProject;
  mainTargetUuid: string;
  dependentTargetUuid: string;
}): void {
  // Check if dependency already exists
  if (hasTargetDependency({ project, mainTargetUuid, dependentTargetUuid })) {
    return;
  }

  const xcodeProject = project as any;

  // Ensure required sections exist
  if (!xcodeProject.hash.project.objects.PBXTargetDependency) {
    xcodeProject.hash.project.objects.PBXTargetDependency = {};
  }
  if (!xcodeProject.hash.project.objects.PBXContainerItemProxy) {
    xcodeProject.hash.project.objects.PBXContainerItemProxy = {};
  }

  xcodeProject.addTargetDependency(mainTargetUuid, [dependentTargetUuid]);
}
