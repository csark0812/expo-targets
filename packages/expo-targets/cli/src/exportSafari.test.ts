import { afterEach, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { runExportSafari } from './exportSafari';
import {
  cleanupFixtureProjects,
  makeFixtureProject,
} from './testing/fixtureProject';

const POPUP = 'ios/App/ExpoTargetsGenerated/MySafariTarget/Resources/popup.js';

function makeSafariProject(): string {
  return makeFixtureProject(
    {
      'app.json': JSON.stringify({
        expo: { name: 'App', slug: 'app', plugins: ['expo-targets'] },
      }),
      'targets/safari/target.config.json': JSON.stringify({
        type: 'safari',
        name: 'MySafari',
        platforms: ['ios'],
        entry: './targets/safari/index.tsx',
      }),
      'targets/safari/index.tsx': 'export {};\n',
      'ios/App/AppDelegate.swift': '// AppDelegate\n',
      [POPUP]: '// exported\n',
    },
    'expo-targets-export-safari-'
  );
}

afterEach(cleanupFixtureProjects);

describe('runExportSafari', () => {
  test('resolves the Xcode project name from the project root', () => {
    const root = makeSafariProject();
    // popup.js newer than the entry: the export is skipped, no Expo CLI run.
    const later = new Date(Date.now() + 60_000);
    fs.utimesSync(path.join(root, POPUP), later, later);

    const log = console.log;
    console.log = () => {};
    try {
      expect(runExportSafari(root, { target: 'MySafari' })).toBe(0);
    } finally {
      console.log = log;
    }
  });
});
