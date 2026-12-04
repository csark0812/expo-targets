import type { XcodeProject } from '@expo/config-plugins';

import type { SynchronizedFolderPlan } from '../../plan/types';
import type { XcodeTarget } from './types';

/**
 * Xcode 16 synchronized root groups (PBXFileSystemSynchronizedRootGroup).
 * The folder's files join the target without explicit file references; a
 * PBXFileSystemSynchronizedBuildFileExceptionSet keeps the listed ones out.
 */

const ROOT_GROUP = 'PBXFileSystemSynchronizedRootGroup';
const EXCEPTION_SET = 'PBXFileSystemSynchronizedBuildFileExceptionSet';
/** First objectVersion that knows synchronized groups (Xcode 16). */
export const SYNCHRONIZED_OBJECT_VERSION = 77;

type Objects = Record<string, any>;
type Ref = { value: string; comment?: string };

function objectsOf(project: XcodeProject): Objects {
  return (project as any).hash.project.objects;
}

function section(objects: Objects, isa: string): Record<string, any> {
  if (!objects[isa]) {
    objects[isa] = {};
  }
  return objects[isa];
}

/** Quote a pbxproj string unless it is a plain identifier or path. */
function quote(value: string): string {
  return /^[A-Za-z0-9_$./]+$/.test(value)
    ? value
    : `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function unquote(value: unknown): string {
  return typeof value === 'string' ? value.replace(/^"(.*)"$/, '$1') : '';
}

function folderName(referencePath: string): string {
  return referencePath.split('/').filter(Boolean).pop() ?? referencePath;
}

function findRootGroup(
  objects: Objects,
  referencePath: string
): string | undefined {
  const groups = objects[ROOT_GROUP] ?? {};
  return Object.keys(groups).find(
    (key) =>
      !key.endsWith('_comment') && unquote(groups[key].path) === referencePath
  );
}

function nativeTarget(objects: Objects, target: XcodeTarget): any {
  return objects.PBXNativeTarget[target.uuid];
}

function deleteObject(objects: Objects, isa: string, uuid: string): void {
  if (!objects[isa]) return;
  delete objects[isa][uuid];
  delete objects[isa][`${uuid}_comment`];
}

/** Xcode leaves `exceptions` out of a group that has none. */
function setExceptions(group: any, refs: Ref[]): void {
  if (refs.length > 0) {
    group.exceptions = refs;
  } else {
    delete group.exceptions;
  }
}

/** Write (or drop, when empty) the target's exception set for the group. */
function applyExceptionSet({
  objects,
  group,
  plan,
  target,
  productName,
  generateUuid,
}: {
  objects: Objects;
  group: any;
  plan: SynchronizedFolderPlan;
  target: XcodeTarget;
  productName: string;
  generateUuid: () => string;
}): void {
  const sets = objects[EXCEPTION_SET] ?? {};
  const existing = (group.exceptions ?? []).find(
    (ref: Ref) => sets[ref.value]?.target === target.uuid
  ) as Ref | undefined;
  const others = (group.exceptions ?? []).filter(
    (ref: Ref) => ref !== existing
  );

  if (plan.membershipExceptions.length === 0) {
    if (existing) deleteObject(objects, EXCEPTION_SET, existing.value);
    setExceptions(group, others);
    return;
  }

  const uuid = existing?.value ?? generateUuid();
  const comment = `Exceptions for "${folderName(plan.referencePath)}" folder in "${productName}" target`;
  section(objects, EXCEPTION_SET)[uuid] = {
    isa: EXCEPTION_SET,
    membershipExceptions: plan.membershipExceptions.map(quote),
    target: target.uuid,
    target_comment: productName,
  };
  objects[EXCEPTION_SET][`${uuid}_comment`] = comment;
  setExceptions(group, [...others, { value: uuid, comment }]);
}

function ensureRootGroup({
  objects,
  plan,
  parentGroupUuid,
  generateUuid,
}: {
  objects: Objects;
  plan: SynchronizedFolderPlan;
  parentGroupUuid: string;
  generateUuid: () => string;
}): string {
  const groups = section(objects, ROOT_GROUP);
  const name = folderName(plan.referencePath);
  const existing = findRootGroup(objects, plan.referencePath);
  const uuid = existing ?? generateUuid();
  if (!existing) {
    groups[uuid] = {
      isa: ROOT_GROUP,
      explicitFileTypes: {},
      explicitFolders: [],
      name: quote(name),
      path: quote(plan.referencePath),
      sourceTree: '"<group>"',
    };
    groups[`${uuid}_comment`] = name;
  }

  const parent = objects.PBXGroup[parentGroupUuid];
  parent.children = parent.children ?? [];
  if (!parent.children.some((child: Ref) => child.value === uuid)) {
    parent.children.push({ value: uuid, comment: name });
  }
  return uuid;
}

function raiseObjectVersion(project: XcodeProject): void {
  const hash = (project as any).hash.project;
  if (Number(hash.objectVersion) < SYNCHRONIZED_OBJECT_VERSION) {
    hash.objectVersion = String(SYNCHRONIZED_OBJECT_VERSION);
  }
}

/**
 * Point the target at a synchronized root group for the plan's folder,
 * reusing the group a previous prebuild (or another target) created.
 */
export function applySynchronizedFolder({
  project,
  plan,
  target,
  productName,
  parentGroupUuid,
}: {
  project: XcodeProject;
  plan: SynchronizedFolderPlan;
  target: XcodeTarget;
  productName: string;
  parentGroupUuid: string;
}): string {
  const objects = objectsOf(project);
  const generateUuid = () => (project as any).generateUuid();
  const groupUuid = ensureRootGroup({
    objects,
    plan,
    parentGroupUuid,
    generateUuid,
  });
  applyExceptionSet({
    objects,
    group: objects[ROOT_GROUP][groupUuid],
    plan,
    target,
    productName,
    generateUuid,
  });

  const native = nativeTarget(objects, target);
  native.fileSystemSynchronizedGroups =
    native.fileSystemSynchronizedGroups ?? [];
  if (
    !native.fileSystemSynchronizedGroups.some(
      (ref: Ref) => ref.value === groupUuid
    )
  ) {
    native.fileSystemSynchronizedGroups.push({
      value: groupUuid,
      comment: objects[ROOT_GROUP][`${groupUuid}_comment`],
    });
  }
  raiseObjectVersion(project);
  return groupUuid;
}

function isReferencedByAnotherTarget(
  objects: Objects,
  groupUuid: string
): boolean {
  const targets = objects.PBXNativeTarget ?? {};
  return Object.keys(targets).some(
    (key) =>
      !key.endsWith('_comment') &&
      (targets[key].fileSystemSynchronizedGroups ?? []).some(
        (ref: Ref) => ref.value === groupUuid
      )
  );
}

function detachGroupFromTarget(
  objects: Objects,
  groupUuid: string,
  target: XcodeTarget
): void {
  const group = objects[ROOT_GROUP]?.[groupUuid];
  if (!group) return;
  const sets = objects[EXCEPTION_SET] ?? {};
  for (const ref of group.exceptions ?? []) {
    if (sets[ref.value]?.target === target.uuid) {
      deleteObject(objects, EXCEPTION_SET, ref.value);
    }
  }
  setExceptions(
    group,
    (group.exceptions ?? []).filter((ref: Ref) => sets[ref.value] !== undefined)
  );
}

function deleteOrphanGroup(
  objects: Objects,
  groupUuid: string,
  parentGroupUuid: string
): void {
  if (isReferencedByAnotherTarget(objects, groupUuid)) return;
  deleteObject(objects, ROOT_GROUP, groupUuid);
  const parent = objects.PBXGroup?.[parentGroupUuid];
  if (parent?.children) {
    parent.children = parent.children.filter(
      (child: Ref) => child.value !== groupUuid
    );
  }
}

/**
 * Undo `applySynchronizedFolder` for a target that turned the option off:
 * drop its group refs and exception sets, and groups nothing else uses.
 */
export function removeSynchronizedFolders({
  project,
  target,
  parentGroupUuid,
}: {
  project: XcodeProject;
  target: XcodeTarget;
  parentGroupUuid: string;
}): void {
  const objects = objectsOf(project);
  const native = nativeTarget(objects, target);
  const refs: Ref[] = native?.fileSystemSynchronizedGroups ?? [];
  if (refs.length === 0) return;
  delete native.fileSystemSynchronizedGroups;
  for (const ref of refs) {
    detachGroupFromTarget(objects, ref.value, target);
    deleteOrphanGroup(objects, ref.value, parentGroupUuid);
  }
}

const PHASE_SECTIONS = [
  'PBXSourcesBuildPhase',
  'PBXResourcesBuildPhase',
  'PBXFrameworksBuildPhase',
];

function removeBuildFilesFor(objects: Objects, fileRefs: Set<string>): void {
  const buildFiles = objects.PBXBuildFile ?? {};
  const removed = new Set(
    Object.keys(buildFiles).filter(
      (key) =>
        !key.endsWith('_comment') && fileRefs.has(buildFiles[key].fileRef)
    )
  );
  for (const key of removed) {
    deleteObject(objects, 'PBXBuildFile', key);
  }
  const phases = PHASE_SECTIONS.flatMap(
    (isa) => Object.values(objects[isa] ?? {}) as any[]
  );
  for (const phase of phases) {
    if (Array.isArray(phase?.files)) {
      phase.files = phase.files.filter((ref: Ref) => !removed.has(ref.value));
    }
  }
}

/**
 * Drop explicit file references a previous prebuild added for files inside
 * the synchronized folder; Xcode would otherwise compile them twice.
 */
export function removeExplicitReferencesInside({
  project,
  referencePath,
  parentGroupUuid,
}: {
  project: XcodeProject;
  referencePath: string;
  parentGroupUuid: string;
}): void {
  const objects = objectsOf(project);
  const parent = objects.PBXGroup?.[parentGroupUuid];
  const fileRefs = objects.PBXFileReference ?? {};
  const prefix = `${referencePath}/`;
  const stale = new Set<string>(
    (parent?.children ?? [])
      .map((child: Ref) => child.value)
      .filter((uuid: string) =>
        unquote(fileRefs[uuid]?.path).startsWith(prefix)
      )
  );
  if (stale.size === 0) return;
  parent.children = parent.children.filter(
    (child: Ref) => !stale.has(child.value)
  );
  removeBuildFilesFor(objects, stale);
  for (const uuid of stale) {
    deleteObject(objects, 'PBXFileReference', uuid);
  }
}
