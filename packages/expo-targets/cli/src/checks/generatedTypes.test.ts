import { afterEach, describe, expect, test } from 'bun:test';

import { writeTargetsTypesFile } from '../../../plugin/src/codegen/typedTargets';
import { loadProject } from '../project';
import {
  cleanupFixtureProjects,
  makeFixtureProject,
} from '../testing/fixtureProject';
import { checkGeneratedTypes } from './generatedTypes';

function makeProject(files: Record<string, string>): string {
  return makeFixtureProject(files, 'expo-targets-types-');
}

afterEach(cleanupFixtureProjects);

const shareTarget = {
  'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
  'targets/share/target.config.json': JSON.stringify({
    type: 'share',
    name: 'Share',
    platforms: ['ios'],
  }),
};

describe('checkGeneratedTypes', () => {
  test('errors when .d.ts is missing', () => {
    const root = makeProject(shareTarget);
    const results = checkGeneratedTypes(loadProject(root));
    expect(results).toHaveLength(1);
    expect(results[0]?.message).toContain('Missing');
    expect(results[0]?.fix).toContain('expo-targets generate');
  });

  test('errors when .d.ts is stale', () => {
    const root = makeProject(shareTarget);
    writeTargetsTypesFile(root, [{ name: 'OldShare' }]);
    const results = checkGeneratedTypes(loadProject(root));
    expect(results[0]?.message).toContain('stale');
  });

  test('passes after generate-equivalent write', () => {
    const root = makeProject(shareTarget);
    writeTargetsTypesFile(root, [{ name: 'Share', type: 'share' }]);
    expect(checkGeneratedTypes(loadProject(root))).toEqual([]);
  });
});
