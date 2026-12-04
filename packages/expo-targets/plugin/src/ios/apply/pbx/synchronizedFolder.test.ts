import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import * as path from 'node:path';

import { loadPbx } from '../../../../test-utils/loadPbx';
import type { SynchronizedFolderPlan } from '../../plan/types';
import { findTargetByProductName } from './index';
import {
  applySynchronizedFolder,
  removeExplicitReferencesInside,
  removeSynchronizedFolders,
} from './synchronizedFolder';

const fixturePath = path.join(
  __dirname,
  '../../../../__fixtures__/pbx/minimal-app/project.pbxproj'
);

const folder: SynchronizedFolderPlan = {
  folderPath: '/tmp/project/targets/my-widget/ios',
  referencePath: '../targets/my-widget/ios',
  membershipExceptions: ['Info.plist', 'My Tests.swift'],
};

function setup() {
  const project = loadPbx(fixturePath);
  const objects = project.hash.project.objects;
  const uuid = findTargetByProductName({ project, productName: 'App' })!;
  const target = { uuid };
  const parentGroupUuid = project.hash.project.objects.PBXProject[
    project.hash.project.rootObject
  ].mainGroup as string;
  const apply = (plan = folder) =>
    applySynchronizedFolder({
      project,
      plan,
      target,
      productName: 'App',
      parentGroupUuid,
    });
  return { project, objects, uuid, target, parentGroupUuid, apply };
}

/** Write the project to disk and parse it again, like the next prebuild. */
function roundTrip(project: any): any {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-folder-'));
  const file = path.join(dir, 'project.pbxproj');
  fs.writeFileSync(file, project.writeSync());
  return loadPbx(file);
}

describe('applySynchronizedFolder: group', () => {
  test('adds a root group, links it to the target and raises objectVersion', () => {
    const { project, objects, uuid, parentGroupUuid, apply } = setup();
    const groupUuid = apply();

    const group =
      objects.PBXFileSystemSynchronizedRootGroup[groupUuid] ?? undefined;
    expect(group.path).toBe('"../targets/my-widget/ios"');
    expect(objects.PBXNativeTarget[uuid].fileSystemSynchronizedGroups).toEqual([
      { value: groupUuid, comment: 'ios' },
    ]);
    expect(
      objects.PBXGroup[parentGroupUuid].children.map((c: any) => c.value)
    ).toContain(groupUuid);
    expect(project.hash.project.objectVersion).toBe('77');
  });

  test('is idempotent and survives a write/parse round trip', () => {
    const { project, apply } = setup();
    const first = apply();
    expect(apply()).toBe(first);

    const text = project.writeSync();
    const reparsed = roundTrip(project);
    expect(reparsed.writeSync()).toBe(text);
    expect(text).toContain('isa = PBXFileSystemSynchronizedRootGroup;');
    expect(text).toContain('"My Tests.swift",');
  });
});

describe('applySynchronizedFolder: exceptions', () => {
  test('writes one exception set per target with quoted paths', () => {
    const { objects, uuid, apply } = setup();
    const groupUuid = apply();
    const group = objects.PBXFileSystemSynchronizedRootGroup[groupUuid];

    expect(group.exceptions).toHaveLength(1);
    const set =
      objects.PBXFileSystemSynchronizedBuildFileExceptionSet[
        group.exceptions[0].value
      ];
    expect(set.target).toBe(uuid);
    expect(set.membershipExceptions).toEqual([
      'Info.plist',
      '"My Tests.swift"',
    ]);
  });

  test('drops the exception set once nothing needs excluding', () => {
    const { objects, apply } = setup();
    apply();
    const groupUuid = apply({ ...folder, membershipExceptions: [] });
    const group = objects.PBXFileSystemSynchronizedRootGroup[groupUuid];

    expect(group.exceptions).toBeUndefined();
    const sets = objects.PBXFileSystemSynchronizedBuildFileExceptionSet;
    expect(Object.keys(sets)).toHaveLength(0);
  });
});

describe('removeSynchronizedFolders', () => {
  test('removes the group, its exception set and the target link', () => {
    const { project, objects, uuid, target, parentGroupUuid, apply } = setup();
    const groupUuid = apply();

    removeSynchronizedFolders({ project, target, parentGroupUuid });

    expect(
      objects.PBXNativeTarget[uuid].fileSystemSynchronizedGroups
    ).toBeUndefined();
    expect(
      objects.PBXFileSystemSynchronizedRootGroup[groupUuid]
    ).toBeUndefined();
    expect(
      Object.keys(objects.PBXFileSystemSynchronizedBuildFileExceptionSet)
    ).toHaveLength(0);
    expect(
      objects.PBXGroup[parentGroupUuid].children.map((c: any) => c.value)
    ).not.toContain(groupUuid);
  });
});

describe('removeExplicitReferencesInside', () => {
  test('drops file refs and build files inside the folder only', () => {
    const { project, objects, parentGroupUuid } = setup();
    const inside = project.generateUuid();
    const outside = project.generateUuid();
    const buildFile = project.generateUuid();
    objects.PBXFileReference[inside] = {
      isa: 'PBXFileReference',
      path: '"../targets/my-widget/ios/Widget.swift"',
    };
    objects.PBXFileReference[outside] = {
      isa: 'PBXFileReference',
      path: '"App/ExpoTargetsGenerated/My/Bundle.swift"',
    };
    objects.PBXBuildFile[buildFile] = { isa: 'PBXBuildFile', fileRef: inside };
    const parent = objects.PBXGroup[parentGroupUuid];
    parent.children.push({ value: inside }, { value: outside });

    removeExplicitReferencesInside({
      project,
      referencePath: folder.referencePath,
      parentGroupUuid,
    });

    expect(objects.PBXFileReference[inside]).toBeUndefined();
    expect(objects.PBXBuildFile[buildFile]).toBeUndefined();
    expect(objects.PBXFileReference[outside]).toBeDefined();
    expect(parent.children.map((c: any) => c.value)).toContain(outside);
  });
});
