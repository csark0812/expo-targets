import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import * as path from 'node:path';

import { loadPbx } from '../../../../test-utils/loadPbx';
import type { SwiftPackagePlan } from '../../plan/types';
import { findTargetByProductName } from './index';
import { applySwiftPackages } from './swiftPackages';

const fixturePath = path.join(
  __dirname,
  '../../../../__fixtures__/pbx/minimal-app/project.pbxproj'
);

const remote: SwiftPackagePlan = {
  kind: 'remote',
  url: 'https://github.com/apple/swift-collections',
  requirement: { kind: 'upToNextMajorVersion', minimumVersion: '1.1.0' },
  products: ['Collections', 'DequeModule'],
};
const local: SwiftPackagePlan = {
  kind: 'local',
  relativePath: '../packages/Kit',
  products: ['Kit'],
};

function setup() {
  const project = loadPbx(fixturePath);
  const objects = project.hash.project.objects;
  const uuid = findTargetByProductName({ project, productName: 'App' })!;
  const native = objects.PBXNativeTarget[uuid];
  const apply = (packages: SwiftPackagePlan[]) =>
    applySwiftPackages({ project, target: { uuid }, packages });
  const pbxProject = objects.PBXProject[project.hash.project.rootObject];
  return { project, objects, native, apply, pbxProject };
}

function linkedProducts(objects: any, native: any): string[] {
  return (native.packageProductDependencies ?? []).map(
    (dep: any) => objects.XCSwiftPackageProductDependency[dep.value].productName
  );
}

describe('applySwiftPackages', () => {
  test('adds references, product dependencies and framework build files', () => {
    const { objects, native, apply, pbxProject } = setup();
    apply([remote, local]);

    expect(pbxProject.packageReferences).toHaveLength(2);
    expect(linkedProducts(objects, native)).toEqual([
      'Collections',
      'DequeModule',
      'Kit',
    ]);
    const productRefs = Object.entries(objects.PBXBuildFile)
      .filter(([key]) => !key.endsWith('_comment'))
      .map(([, file]: [string, any]) => file.productRef)
      .filter(Boolean);
    expect(productRefs).toHaveLength(3);
    const ref = Object.values(objects.XCRemoteSwiftPackageReference)[0] as any;
    expect(ref.requirement).toEqual({
      kind: 'upToNextMajorVersion',
      minimumVersion: '1.1.0',
    });
  });

  test('is idempotent and survives a write/parse round trip', () => {
    const { project, apply } = setup();
    apply([remote, local]);
    const text = project.writeSync();
    apply([remote, local]);
    expect(project.writeSync()).toBe(text);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spm-'));
    const file = path.join(dir, 'project.pbxproj');
    fs.writeFileSync(file, text);
    expect(loadPbx(file).writeSync()).toBe(text);
    expect(text).toContain('isa = XCLocalSwiftPackageReference;');
    expect(text).toContain('Collections in Frameworks');
  });

  test('removes products and references dropped from the config', () => {
    const { objects, native, apply, pbxProject } = setup();
    apply([remote, local]);
    apply([{ ...remote, products: ['Collections'] }]);

    expect(linkedProducts(objects, native)).toEqual(['Collections']);
    expect(pbxProject.packageReferences).toHaveLength(1);
    expect(Object.keys(objects.XCLocalSwiftPackageReference)).toHaveLength(0);

    apply([]);
    expect(native.packageProductDependencies).toBeUndefined();
    expect(pbxProject.packageReferences).toHaveLength(0);
  });
});
