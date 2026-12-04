import { expect, test } from 'bun:test';

import {
  DEFAULT_TARGETS_ROOT,
  resolveTargetsRoot,
  targetsRootFromPlugins,
} from './targetsRoot';

test('reads targetsRoot from plugin tuple', () => {
  expect(
    targetsRootFromPlugins([
      'expo-router',
      ['expo-targets', { targetsRoot: './ext' }],
    ])
  ).toBe('./ext');
});

test('ignores bare plugin string and other plugins', () => {
  expect(
    targetsRootFromPlugins(['expo-targets', ['other', { targetsRoot: 'x' }]])
  ).toBeUndefined();
});

test('explicit beats plugin option beats default', () => {
  const plugins = [['expo-targets', { targetsRoot: './ext' }]];
  expect(resolveTargetsRoot('./cli', { plugins })).toBe('./cli');
  expect(resolveTargetsRoot(undefined, { plugins })).toBe('./ext');
  expect(resolveTargetsRoot(undefined, {})).toBe(DEFAULT_TARGETS_ROOT);
});
