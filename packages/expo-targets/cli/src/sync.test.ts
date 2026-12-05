import { afterEach, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { findOrphans } from './orphans';
import { loadProject } from './project';
import { runSync } from './sync';
import {
  cleanupFixtureProjects,
  makeFixtureProject,
} from './testing/fixtureProject';

const FIXTURE_PBXPROJ = path.join(
  __dirname,
  '../../plugin/__fixtures__/pbx/prebuild-stripped/project.pbxproj'
);
const FIXTURE_PODFILE = path.join(
  __dirname,
  '../../plugin/__fixtures__/podfile/plain.Podfile'
);

function makeProject(files: Record<string, string>): string {
  return makeFixtureProject(files, 'expo-targets-sync-');
}

function scaffoldBareProject(extra: Record<string, string> = {}): string {
  return makeProject({
    'app.json': JSON.stringify({
      expo: {
        name: 'App',
        slug: 'app',
        plugins: ['expo-targets'],
        ios: {
          bundleIdentifier: 'com.example.app',
          entitlements: {
            'com.apple.security.application-groups': ['group.com.example.app'],
          },
        },
      },
    }),
    'package.json': JSON.stringify({ name: 'app', version: '1.0.0' }),
    'ios/App.xcodeproj/project.pbxproj': fs.readFileSync(
      FIXTURE_PBXPROJ,
      'utf8'
    ),
    'ios/App/AppDelegate.swift': '// AppDelegate\n',
    'ios/App/Info.plist': `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>com.example.app</string>
</dict></plist>
`,
    'ios/Podfile': fs.readFileSync(FIXTURE_PODFILE, 'utf8'),
    'targets/share-minimal/target.config.json': JSON.stringify({
      type: 'share',
      name: 'ShareMinimal',
      platforms: ['ios'],
    }),
    ...extra,
  });
}

afterEach(cleanupFixtureProjects);

describe('runSync', () => {
  test('rejects missing ios/', async () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { name: 'App', slug: 'app' } }),
    });

    await expect(runSync({}, root)).rejects.toThrow('No ios/ directory found');
  });

  test('dry-run does not write pbxproj or sealed artifacts', async () => {
    const root = scaffoldBareProject();
    const pbxprojPath = path.join(root, 'ios/App.xcodeproj/project.pbxproj');
    const before = fs.readFileSync(pbxprojPath, 'utf8');
    const beforeMtime = fs.statSync(pbxprojPath).mtimeMs;

    const code = await runSync({ dryRun: true }, root);

    expect(code).toBe(0);
    expect(fs.readFileSync(pbxprojPath, 'utf8')).toBe(before);
    expect(fs.statSync(pbxprojPath).mtimeMs).toBe(beforeMtime);
    expect(fs.existsSync(path.join(root, 'ios/App/ExpoTargetsGenerated'))).toBe(
      false
    );
  });

  test('sync writes sealed ExpoTargetsGenerated artifacts', async () => {
    const root = scaffoldBareProject();
    const code = await runSync({}, root);

    expect(code).toBe(0);
    expect(
      fs.existsSync(
        path.join(
          root,
          'ios/App/ExpoTargetsGenerated/ShareMinimalTarget/Info.plist'
        )
      )
    ).toBe(true);
  });
});

describe('targetsRoot', () => {
  test('loadProject reads targetsRoot from the plugin options', () => {
    const root = makeProject({
      'app.json': JSON.stringify({
        expo: {
          name: 'App',
          slug: 'app',
          plugins: [['expo-targets', { targetsRoot: './extensions' }]],
        },
      }),
      'extensions/share/target.config.json': JSON.stringify({
        type: 'share',
        name: 'Share',
        platforms: ['ios'],
      }),
    });

    const ctx = loadProject(root);

    expect(ctx.targetsRoot).toBe('./extensions');
    expect(ctx.targets.map((t) => t.config.name)).toEqual(['Share']);
  });

  test('explicit targetsRoot beats the plugin option', () => {
    const root = scaffoldBareProject({
      'other/share/target.config.json': JSON.stringify({
        type: 'share',
        name: 'Other',
        platforms: ['ios'],
      }),
    });
    expect(
      loadProject(root, { targetsRoot: './other' }).targets.map(
        (t) => t.config.name
      )
    ).toEqual(['Other']);
  });

  test('sync --clean refuses when the targets folder does not exist', async () => {
    const root = scaffoldBareProject();
    const sealedDir = path.join(
      root,
      'ios/App/ExpoTargetsGenerated/ShareMinimalTarget'
    );
    fs.mkdirSync(sealedDir, { recursive: true });
    fs.writeFileSync(path.join(sealedDir, 'Info.plist'), '<plist/>');

    const code = await runSync({ clean: true, targetsRoot: './typo' }, root);

    expect(code).toBe(1);
    expect(fs.existsSync(sealedDir)).toBe(true);
  });
});

describe('findOrphans', () => {
  test('reports sealed products without matching config', () => {
    const root = scaffoldBareProject();
    const sealedDir = path.join(
      root,
      'ios/App/ExpoTargetsGenerated/OldShareTarget'
    );
    fs.mkdirSync(sealedDir, { recursive: true });
    fs.writeFileSync(path.join(sealedDir, 'Info.plist'), '<plist/>');

    const report = findOrphans(root, loadProject(root));

    expect(report.sealedProducts).toContain('OldShareTarget');
  });
});
