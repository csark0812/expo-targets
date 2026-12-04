import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  DEFAULT_TARGETS_ROOT,
  loadAppConfig,
  readTargetsRoot,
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

test('loadAppConfig reads plugins declared only in app.config.js', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'et-dyn-config-'));
  try {
    fs.writeFileSync(
      path.join(root, 'package.json'),
      JSON.stringify({ name: 'dyn', version: '1.0.0' })
    );
    fs.writeFileSync(
      path.join(root, 'app.config.js'),
      "module.exports = () => ({ name: 'dyn', slug: 'dyn', plugins: [['expo-targets', { targetsRoot: './extensions' }]] });\n"
    );
    expect(loadAppConfig(root).plugins).toEqual([
      ['expo-targets', { targetsRoot: './extensions' }],
    ]);
    expect(readTargetsRoot(root)).toBe('./extensions');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
