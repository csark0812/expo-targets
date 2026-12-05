import fs from 'node:fs';
import path from 'node:path';

import type { XcodeProject } from '@expo/config-plugins';

import type { Logger } from '../../../logger';
import type { XcodeTargetPlan } from '../../plan/types';
import {
  addFileToBuildPhase,
  hasBuildPhase,
  removeBuildPhases,
} from './buildPhases';
import { applyBuildSettings, removeBuildSetting } from './buildSettings';
import { ensureBundleReactNativePhase } from './bundleReactNative';
import { removeClipBuildNumberPhase } from './clipBuildNumber';
import { ensureCopyFrameworksIntoAppClipPhase } from './copyFrameworksIntoAppClip';
import {
  configureAppClipEmbed,
  configureAppExtensionEmbed,
  configureExtensionKitEmbed,
  configureWatchAppExtensionEmbed,
  configureWatchContentEmbed,
  removeAppExtensionFromHostEmbed,
} from './embed';
import { addExternalFileReference } from './fileRefs';
import { addTargetToVirtualGroup, ensureExpoTargetsGroup } from './groups';
import { ensureSafariWebBundlePhase } from './safariWebBundle';
import { applySwiftPackages } from './swiftPackages';
import {
  applySynchronizedFolder,
  removeExplicitReferencesInside,
  removeSynchronizedFolders,
} from './synchronizedFolder';
import {
  addTargetDependency,
  findTargetByProductName,
  findWatchCompanionTargetUuid,
  removeDuplicateTargets,
  setProductType,
} from './targetLifecycle';
import type { XcodeTarget } from './types';

/** Generated-Info.plist keys older versions wrote on SwiftUI App Clips. */
const RETIRED_CLIP_BUILD_SETTINGS = [
  'INFOPLIST_KEY_UIApplicationSceneManifest_Generation',
  'INFOPLIST_KEY_UIApplicationSupportsIndirectInputEvents',
  'INFOPLIST_KEY_UILaunchScreen_Generation',
];

interface ApplyContext {
  mainTarget: { uuid: string; target: any };
  logger: Logger;
}

/**
 * Create the native target, or reuse the one a previous prebuild left behind.
 */
function createOrReuseTarget(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  logger: Logger
): { target: XcodeTarget; reused: boolean } {
  const xcodeProject = project as any;
  const { targetProductName, targetName, targetType, bundleIdentifier } =
    plan.identity;

  removeDuplicateTargets({ project, productName: targetProductName });

  const existingTargetUuid = findTargetByProductName({
    project,
    productName: targetProductName,
  });

  if (existingTargetUuid) {
    logger.log(`Target ${targetProductName} already exists, reusing`);
    return {
      reused: true,
      target: {
        uuid: existingTargetUuid,
        target:
          xcodeProject.hash.project.objects.PBXNativeTarget[existingTargetUuid],
      },
    };
  }

  const target = xcodeProject.addTarget(
    targetProductName,
    targetType,
    targetProductName,
    bundleIdentifier
  );

  if (!target?.uuid) {
    throw new Error(`Failed to create target for ${targetName}`);
  }

  logger.log(`Created native target: ${targetProductName}`);
  return { target, reused: false };
}

/**
 * Asset-only targets must not keep the Sources/Frameworks phases Xcode adds by
 * default; every target needs a Resources phase.
 */
function ensureBuildPhases(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  target: XcodeTarget
): void {
  const xcodeProject = project as any;
  const phases = plan.requiresCode
    ? [
        'PBXSourcesBuildPhase',
        'PBXFrameworksBuildPhase',
        'PBXResourcesBuildPhase',
      ]
    : ['PBXResourcesBuildPhase'];

  for (const phaseType of phases) {
    if (hasBuildPhase({ project, targetUuid: target.uuid, phaseType })) {
      continue;
    }
    const name = phaseType.replace('PBX', '').replace('BuildPhase', '');
    xcodeProject.addBuildPhase([], phaseType, name, target.uuid);
  }
}

function referenceSwiftFiles(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  { target, groupUuid }: { target: XcodeTarget; groupUuid: string }
): void {
  const folder = plan.synchronizedFolder?.folderPath;
  for (const file of plan.swiftFiles) {
    if (folder && isInside(folder, file.sourcePath)) {
      continue;
    }
    const fileRefUuid = addExternalFileReference({
      project,
      groupUuid,
      filePath: file.referencePath,
      fileName: file.file,
    });

    addFileToBuildPhase({
      project,
      targetUuid: target.uuid,
      fileRefUuid,
      phaseType: 'PBXSourcesBuildPhase',
    });
  }
}

function isInside(folder: string, file: string): boolean {
  const relative = path.relative(folder, file);
  return !(relative.startsWith('..') || path.isAbsolute(relative));
}

/** Add or remove the target's synchronized root group to match the plan. */
function referenceSynchronizedFolder(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  { target, groupUuid }: { target: XcodeTarget; groupUuid: string }
): void {
  if (!plan.synchronizedFolder) {
    removeSynchronizedFolders({ project, target, parentGroupUuid: groupUuid });
    return;
  }
  removeExplicitReferencesInside({
    project,
    referencePath: plan.synchronizedFolder.referencePath,
    parentGroupUuid: groupUuid,
  });
  applySynchronizedFolder({
    project,
    plan: plan.synchronizedFolder,
    target,
    productName: plan.identity.targetProductName,
    parentGroupUuid: groupUuid,
  });
}

function referenceAssets(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  { target, groupUuid }: { target: XcodeTarget; groupUuid: string }
): void {
  const fileRefUuid = addExternalFileReference({
    project,
    groupUuid,
    filePath: plan.assets.referencePath,
    fileName: plan.assets.isStickers ? 'Stickers.xcassets' : 'Assets.xcassets',
    fileType: 'folder.assetcatalog',
  });

  addFileToBuildPhase({
    project,
    targetUuid: target.uuid,
    fileRefUuid,
    phaseType: 'PBXResourcesBuildPhase',
  });
}

/**
 * Safari web-extension files (manifest.json, popup, background, images) must
 * be in Copy Bundle Resources. Prefer flat file refs into the appex root —
 * a folder reference named "Resources" can break appex Info.plist loading
 * during embed on recent Xcode / iOS Simulator SDKs.
 */
function referenceSafariResources(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  { target, groupUuid }: { target: XcodeTarget; groupUuid: string }
): void {
  if (!plan.safari) return;

  const root = plan.safari.resourcesPath;
  if (!fs.existsSync(root)) return;

  for (const name of fs.readdirSync(root)) {
    if (name.startsWith('.')) continue;
    const abs = path.join(root, name);
    const isDir = fs.statSync(abs).isDirectory();
    const fileRefUuid = addExternalFileReference({
      project,
      groupUuid,
      filePath: path.join(plan.safari.referencePath, name),
      fileName: name,
      fileType: isDir ? 'folder' : undefined,
    });
    addFileToBuildPhase({
      project,
      targetUuid: target.uuid,
      fileRefUuid,
      phaseType: 'PBXResourcesBuildPhase',
    });
  }
}

function referenceBundleResources(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  { target, groupUuid }: { target: XcodeTarget; groupUuid: string }
): void {
  for (const resource of plan.bundleResources) {
    if (!fs.existsSync(resource.sourcePath)) {
      continue;
    }
    const fileRefUuid = addExternalFileReference({
      project,
      groupUuid,
      filePath: resource.referencePath,
      fileName: resource.file,
    });
    addFileToBuildPhase({
      project,
      targetUuid: target.uuid,
      fileRefUuid,
      phaseType: 'PBXResourcesBuildPhase',
    });
  }
}

/** Region names Xcode lists in the project; a new one must be added. */
function addKnownRegion(project: XcodeProject, language: string): void {
  const hash = (project as any).hash.project;
  const pbxProject = hash.objects.PBXProject[hash.rootObject];
  const regions: string[] = (pbxProject.knownRegions =
    pbxProject.knownRegions ?? []);
  const plain = (value: string) => value.replace(/^"(.*)"$/, '$1');
  if (!regions.some((region) => plain(region) === language)) {
    regions.push(/^[A-Za-z0-9_]+$/.test(language) ? language : `"${language}"`);
  }
}

function referenceLocales(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  { target, groupUuid }: { target: XcodeTarget; groupUuid: string }
): void {
  for (const locale of plan.locales) {
    const fileRefUuid = addExternalFileReference({
      project,
      groupUuid,
      filePath: locale.referencePath,
      fileName: locale.file,
      fileType: 'text.plist.strings',
    });
    addFileToBuildPhase({
      project,
      targetUuid: target.uuid,
      fileRefUuid,
      phaseType: 'PBXResourcesBuildPhase',
    });
    addKnownRegion(project, locale.language);
  }
}

function linkFrameworks(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  target: XcodeTarget
): void {
  if (!plan.requiresCode) {
    return;
  }

  const xcodeProject = project as any;
  for (const framework of plan.identity.frameworks) {
    xcodeProject.addFramework(`${framework}.framework`, {
      target: target.uuid,
      link: true,
    });
  }
}

function applyEmbed(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  { target, mainTargetUuid }: { target: XcodeTarget; mainTargetUuid: string }
): void {
  const { targetProductName } = plan.identity;

  if (plan.embed.kind === 'foundation-extension') {
    configureAppExtensionEmbed({ project, targetProductName });
    return;
  }

  if (plan.embed.kind === 'extensionkit-extension') {
    configureExtensionKitEmbed({
      project,
      mainTargetUuid,
      target,
      targetProductName,
    });
    return;
  }

  if (plan.embed.kind === 'app-clip') {
    applyAppClipEmbed(project, plan, { target, mainTargetUuid });
    return;
  }

  if (plan.embed.kind === 'watch-content') {
    configureWatchContentEmbed({
      project,
      mainTargetUuid,
      target,
      targetProductName,
    });
    return;
  }

  if (plan.embed.kind === 'watch-extension') {
    applyWatchExtensionEmbed(project, {
      target,
      mainTargetUuid,
      targetProductName,
    });
  }
  // 'none' = standalone product; nothing to embed.
}

function applyAppClipEmbed(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  { target, mainTargetUuid }: { target: XcodeTarget; mainTargetUuid: string }
): void {
  const { targetProductName } = plan.identity;
  configureAppClipEmbed({
    project,
    mainTargetUuid,
    target,
    targetProductName,
  });
  // RN App Clips need host Frameworks copied into AppClips/*.app (DYLD).
  if (plan.bundleReactNative) {
    ensureCopyFrameworksIntoAppClipPhase({
      project,
      mainTargetUuid,
      clipProductName: targetProductName,
    });
  }
}

function applyWatchExtensionEmbed(
  project: XcodeProject,
  {
    target,
    mainTargetUuid,
    targetProductName,
  }: {
    target: XcodeTarget;
    mainTargetUuid: string;
    targetProductName: string;
  }
): void {
  const watchTargetUuid = findWatchCompanionTargetUuid(project);
  if (!watchTargetUuid) {
    throw new Error(
      `watch-widget "${targetProductName}" requires a type: watch companion in the same app ` +
        '(watchOS WidgetKit must nest under a Watch .app, not the iOS host)'
    );
  }
  removeAppExtensionFromHostEmbed({
    project,
    mainTargetUuid,
    targetProductName,
  });
  configureWatchAppExtensionEmbed({
    project,
    watchTargetUuid,
    target,
    targetProductName,
  });
}

function stripBuildPhasesWhenNoCode({
  project,
  plan,
  target,
  reused,
}: {
  project: XcodeProject;
  plan: XcodeTargetPlan;
  target: XcodeTarget;
  reused: boolean;
}): void {
  if (plan.requiresCode || reused) {
    return;
  }
  for (const phaseType of ['PBXSourcesBuildPhase', 'PBXFrameworksBuildPhase']) {
    removeBuildPhases({ project, targetUuid: target.uuid, phaseType });
  }
}

function referenceTargetArtifacts({
  project,
  plan,
  target,
  groupUuid,
}: {
  project: XcodeProject;
  plan: XcodeTargetPlan;
  target: XcodeTarget;
  groupUuid: string;
}): void {
  referenceSynchronizedFolder(project, plan, { target, groupUuid });
  referenceSwiftFiles(project, plan, { target, groupUuid });
  referenceAssets(project, plan, { target, groupUuid });
  if (plan.safari) {
    referenceSafariResources(project, plan, { target, groupUuid });
  }
  referenceBundleResources(project, plan, { target, groupUuid });
  referenceLocales(project, plan, { target, groupUuid });
  linkFrameworks(project, plan, target);
  if (plan.requiresCode) {
    applySwiftPackages({ project, target, packages: plan.swiftPackages });
  }
}

function applyMainAndWatchDependencies({
  project,
  plan,
  target,
  mainTargetUuid,
}: {
  project: XcodeProject;
  plan: XcodeTargetPlan;
  target: XcodeTarget;
  mainTargetUuid: string;
}): void {
  addTargetDependency({
    project,
    mainTargetUuid,
    dependentTargetUuid: target.uuid,
  });

  if (plan.embed.kind !== 'watch-extension') {
    return;
  }
  const watchTargetUuid = findWatchCompanionTargetUuid(project);
  if (watchTargetUuid) {
    addTargetDependency({
      project,
      mainTargetUuid: watchTargetUuid,
      dependentTargetUuid: target.uuid,
    });
  }
}

function applyClipAndBundlePhases(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  { target, logger }: { target: XcodeTarget; logger: Logger }
): void {
  if (plan.identity.type === 'clip') {
    removeClipBuildNumberPhase({
      project,
      clipTargetUuid: target.uuid,
      logger,
    });
  }

  if (plan.bundleReactNative) {
    ensureBundleReactNativePhase({
      project,
      targetUuid: target.uuid,
      plan: plan.bundleReactNative,
      logger,
    });
  }

  if (plan.safariWebBundle) {
    ensureSafariWebBundlePhase({
      project,
      targetUuid: target.uuid,
      plan: plan.safariWebBundle,
      logger,
    });
  }
}

/**
 * Apply a target plan to a parsed Xcode project.
 * Idempotent: running it twice against the same project is a no-op.
 */
export function applyXcodeTargetPlan(
  project: XcodeProject,
  plan: XcodeTargetPlan,
  { mainTarget, logger }: ApplyContext
): XcodeTarget {
  const { target, reused } = createOrReuseTarget(project, plan, logger);

  setProductType({ target, productType: plan.identity.productType });
  stripBuildPhasesWhenNoCode({ project, plan, target, reused });

  applyBuildSettings({
    project,
    target,
    buildSettings: plan.buildSettings,
    logger,
  });
  removeBuildSetting({ project, target, settingKey: 'SKIP_INSTALL' });
  if (plan.identity.type === 'clip') {
    for (const settingKey of RETIRED_CLIP_BUILD_SETTINGS) {
      removeBuildSetting({ project, target, settingKey });
    }
  }

  ensureBuildPhases(project, plan, target);

  const groupUuid = addTargetToVirtualGroup({
    project,
    targetName: plan.identity.targetName,
    virtualGroupUuid: ensureExpoTargetsGroup({ project }),
  });

  referenceTargetArtifacts({ project, plan, target, groupUuid });
  applyMainAndWatchDependencies({
    project,
    plan,
    target,
    mainTargetUuid: mainTarget.uuid,
  });
  applyEmbed(project, plan, { target, mainTargetUuid: mainTarget.uuid });
  applyClipAndBundlePhases(project, plan, { target, logger });

  logger.log(`Configured target ${plan.identity.targetProductName}`);
  return target;
}
