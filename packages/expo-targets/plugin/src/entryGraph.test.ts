import { describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { CORE_KEEP_PACKAGES, unusedAutolinkedPackages } from './entryGraph';

function makeEntry(source: string): { root: string; entry: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-targets-graph-'));
  fs.mkdirSync(path.join(root, 'targets', 'messages'), { recursive: true });
  const entry = './targets/messages/index.tsx';
  fs.writeFileSync(path.join(root, 'targets', 'messages', 'index.tsx'), source);
  return { root, entry };
}

describe('unusedAutolinkedPackages invert', () => {
  test('strips unused autolinked hosts and keeps core + entry imports', () => {
    const { root, entry } = makeEntry(
      "import { Image } from 'expo-image';\nimport { View } from 'react-native';\nexport default function App() { return null; }\n"
    );
    expect(
      unusedAutolinkedPackages({
        projectRoot: root,
        entry,
        autolinked: [
          'expo-image',
          'expo-modules-core',
          '@intercom/intercom-react-native',
          '@logrocket/react-native',
          '@sentry/react-native',
        ],
      })
    ).toEqual([
      '@intercom/intercom-react-native',
      '@logrocket/react-native',
      '@sentry/react-native',
    ]);
    expect(CORE_KEEP_PACKAGES).toContain('expo-modules-core');
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('linkedPackages stay even when the entry does not import them', () => {
    const { root, entry } = makeEntry(
      "import { View } from 'react-native';\nexport default function App() { return null; }\n"
    );
    expect(
      unusedAutolinkedPackages({
        projectRoot: root,
        entry,
        autolinked: [
          '@intercom/intercom-react-native',
          '@logrocket/react-native',
        ],
        linkedPackages: ['@intercom/intercom-react-native'],
      })
    ).toEqual(['@logrocket/react-native']);
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe('entry import scan', () => {
  test('keeps side-effect, dynamic and transitive native imports', () => {
    const { root, entry } = makeEntry(
      [
        "import 'react-native-gesture-handler';",
        "const haptics = () => import('expo-haptics');",
        "import { createNativeStackNavigator } from '@react-navigation/native-stack';",
        'export default function App() { return null; }',
      ].join('\n')
    );
    const nm = path.join(
      root,
      'node_modules',
      '@react-navigation',
      'native-stack'
    );
    fs.mkdirSync(nm, { recursive: true });
    fs.writeFileSync(
      path.join(nm, 'package.json'),
      JSON.stringify({
        name: '@react-navigation/native-stack',
        peerDependencies: { 'react-native-screens': '*' },
      })
    );
    expect(
      unusedAutolinkedPackages({
        projectRoot: root,
        entry,
        autolinked: [
          'react-native-gesture-handler',
          'expo-haptics',
          'react-native-screens',
          'expo-camera',
        ],
      })
    ).toEqual(['expo-camera']);
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe('runtime and platform imports', () => {
  test('keeps expo-asset and its native deps, which expo loads at runtime', () => {
    const { root, entry } = makeEntry(
      "import { View } from 'react-native';\nexport default function App() { return null; }\n"
    );
    const assetDir = path.join(root, 'node_modules', 'expo-asset');
    fs.mkdirSync(assetDir, { recursive: true });
    fs.writeFileSync(
      path.join(assetDir, 'package.json'),
      JSON.stringify({
        name: 'expo-asset',
        dependencies: { 'expo-constants': '*' },
      })
    );
    expect(
      unusedAutolinkedPackages({
        projectRoot: root,
        entry,
        autolinked: ['expo-asset', 'expo-constants', 'expo-image'],
      })
    ).toEqual(['expo-image']);
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('follows platform-specific local files such as Foo.ios.tsx', () => {
    const { root, entry } = makeEntry(
      "import { Ext } from './src/ShareExpoUiExtension';\nexport default Ext;\n"
    );
    const src = path.join(root, 'targets', 'messages', 'src');
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(
      path.join(src, 'ShareExpoUiExtension.ios.tsx'),
      "import { Host } from '@expo/ui/swift-ui';\nexport const Ext = Host;\n"
    );
    fs.writeFileSync(
      path.join(src, 'ShareExpoUiExtension.android.tsx'),
      "import { Host } from '@expo/ui/jetpack-compose';\nexport const Ext = Host;\n"
    );
    expect(
      unusedAutolinkedPackages({
        projectRoot: root,
        entry,
        autolinked: ['@expo/ui', 'expo-image'],
      })
    ).toEqual(['expo-image']);
    fs.rmSync(root, { recursive: true, force: true });
  });
});
