import { afterEach, expect, test } from 'bun:test';
import { loadProject } from '../project';
import {
  cleanupFixtureProjects,
  makeFixtureProject,
} from '../testing/fixtureProject';
import { nativeUnlinkSummaries, warnHeavyExclusions } from './heavyExclusions';

function makeProject(files: Record<string, string>): string {
  return makeFixtureProject(files, 'expo-targets-heavy-');
}

afterEach(cleanupFixtureProjects);

test('warnHeavyExclusions is quiet after invert default', () => {
  const root = makeProject({
    'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
    'package.json': JSON.stringify({
      dependencies: { 'react-native-reanimated': '3.0.0' },
    }),
    'targets/share/target.config.json': JSON.stringify({
      type: 'share',
      name: 'Share',
      platforms: ['ios'],
      entry: './targets/share/index.tsx',
    }),
    'targets/share/index.tsx':
      "import { View } from 'react-native';\nexport default function App() { return null; }\n",
  });
  expect(warnHeavyExclusions(loadProject(root))).toEqual([]);
});

test('nativeUnlinkSummaries reports unlink count for RN entry targets', () => {
  const root = makeProject({
    'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
    'package.json': JSON.stringify({ dependencies: {} }),
    'targets/share/target.config.json': JSON.stringify({
      type: 'share',
      name: 'Share',
      platforms: ['ios'],
      entry: './targets/share/index.tsx',
    }),
    'targets/share/index.tsx':
      "import { View } from 'react-native';\nexport default function App() { return null; }\n",
  });
  expect(nativeUnlinkSummaries(loadProject(root))).toEqual([
    'Native unlink (Share): 4 packages',
  ]);
});
