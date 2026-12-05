import { describe, expect, test } from 'bun:test';
import * as path from 'node:path';

import { loadPbx } from '../../../../test-utils/loadPbx';
import {
  buildSafariWebBundleShellScript,
  ensureSafariWebBundlePhase,
} from './safariWebBundle';
import { findTargetByProductName } from './targetLifecycle';

const fixturePath = path.join(
  __dirname,
  '../../../../__fixtures__/pbx/minimal-app/project.pbxproj'
);

describe('buildSafariWebBundleShellScript', () => {
  test('invokes the main CLI export-safari for the target', () => {
    const script = buildSafariWebBundleShellScript({
      targetName: 'MySafari',
      entryFile: 'targets/safari/index.tsx',
      popupJsPath: '/tmp/popup.js',
      popupJsReferencePath: path.join(
        'App',
        'ExpoTargetsGenerated',
        'MySafariTarget',
        'Resources',
        'popup.js'
      ),
    });

    expect(script).toContain('SKIP_SAFARI_EXPORT=1');
    expect(script).toContain('bin/expo-targets.js');
    expect(script).toContain("export-safari --target 'MySafari'");
  });
});

const plan = {
  targetName: 'MySafari',
  entryFile: 'targets/safari/index.tsx',
  popupJsPath: '/tmp/popup.js',
  popupJsReferencePath:
    'App/ExpoTargetsGenerated/MySafariTarget/Resources/popup.js',
};

function loadApp() {
  const project = loadPbx(fixturePath);
  const targetUuid = findTargetByProductName({ project, productName: 'App' })!;
  return { project, targetUuid };
}

describe('ensureSafariWebBundlePhase', () => {
  test('adds an idempotent Export Safari Web Bundle shell phase', () => {
    const { project, targetUuid } = loadApp();

    ensureSafariWebBundlePhase({ project, targetUuid, plan });
    ensureSafariWebBundlePhase({ project, targetUuid, plan });

    const target = (project as any).hash.project.objects.PBXNativeTarget[
      targetUuid
    ];
    const section = (project as any).hash.project.objects
      .PBXShellScriptBuildPhase;
    const phases = target.buildPhases
      .map((ref: { value: string }) => section[ref.value])
      .filter(Boolean)
      .filter(
        (phase: { name?: string }) =>
          phase.name === 'Export Safari Web Bundle' ||
          phase.name === '"Export Safari Web Bundle"'
      );

    expect(phases).toHaveLength(1);
    expect(phases[0].alwaysOutOfDate).toBe(1);
    expect(phases[0].shellScript).toContain('export-safari --target');
    expect(phases[0].shellScript).toContain('MySafari');
  });
});

describe('ensureSafariWebBundlePhase ordering', () => {
  test('runs before Copy Bundle Resources so popup.js has no build cycle', () => {
    const { project, targetUuid } = loadApp();

    // Second run covers a project where an older version appended it last.
    ensureSafariWebBundlePhase({ project, targetUuid, plan });
    const objects = (project as any).hash.project.objects;
    const refs: { value: string }[] =
      objects.PBXNativeTarget[targetUuid].buildPhases;
    const exportIdx = () =>
      refs.findIndex((r) => objects.PBXShellScriptBuildPhase?.[r.value]);
    const [moved] = refs.splice(exportIdx(), 1);
    refs.push(moved!);
    ensureSafariWebBundlePhase({ project, targetUuid, plan });

    const resourcesIdx = refs.findIndex(
      (r) => objects.PBXResourcesBuildPhase?.[r.value]
    );
    expect(resourcesIdx).toBeGreaterThanOrEqual(0);
    expect(exportIdx()).toBe(resourcesIdx - 1);
  });
});
