import { afterEach, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  scanTargetsDirectory,
  withTargets,
  // biome-ignore lint/suspicious/noDeprecatedImports: alias coverage
  withTargetsMetro,
} from './withTargets';

const tempRoots: string[] = [];

function writeScriptProject(opts: {
  dir: string;
  configFile: string;
  source: string;
  entryFile: string;
}): { root: string; entryPath: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-targets-metro-'));
  tempRoots.push(root);
  const targetDir = path.join(root, 'targets', opts.dir);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, opts.configFile), opts.source);
  const entryPath = path.join(root, opts.entryFile);
  fs.mkdirSync(path.dirname(entryPath), { recursive: true });
  fs.writeFileSync(entryPath, 'export default function App() { return null }');
  return { root, entryPath };
}

function makeTempProject(
  entries: {
    dir: string;
    config: Record<string, unknown>;
    entryFile?: string;
  }[]
): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-targets-metro-'));
  for (const item of entries) {
    const targetDir = path.join(root, 'targets', item.dir);
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(
      path.join(targetDir, 'target.config.json'),
      JSON.stringify(item.config, null, 2)
    );
    if (item.entryFile) {
      const entryPath = path.join(root, item.entryFile);
      fs.mkdirSync(path.dirname(entryPath), { recursive: true });
      fs.writeFileSync(
        entryPath,
        'export default function App() { return null }'
      );
    }
  }
  return root;
}

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

describe('scanTargetsDirectory', () => {
  test('maps valid entry paths to absolute files', () => {
    const root = makeTempProject([
      {
        dir: 'share-content',
        config: {
          type: 'share',
          name: 'ShareContent',
          entry: './targets/share-content/index.tsx',
        },
        entryFile: 'targets/share-content/index.tsx',
      },
    ]);
    tempRoots.push(root);

    const { entryMap, warnings } = scanTargetsDirectory(root);
    expect(warnings).toEqual([]);
    expect(entryMap.get('targets/share-content/index')).toBe(
      path.join(root, 'targets/share-content/index.tsx')
    );
  });

  test('warns when entry file is missing', () => {
    const root = makeTempProject([
      {
        dir: 'broken',
        config: {
          type: 'share',
          name: 'Broken',
          entry: './targets/broken/missing.tsx',
        },
      },
    ]);
    tempRoots.push(root);

    const { entryMap, warnings } = scanTargetsDirectory(root);
    expect(entryMap.size).toBe(0);
    expect(warnings.some((w) => w.includes('does not exist'))).toBe(true);
  });

  test('skips targets without entry', () => {
    const root = makeTempProject([
      {
        dir: 'stickers',
        config: { type: 'stickers', name: 'Stickers' },
      },
    ]);
    tempRoots.push(root);

    const { entryMap, warnings } = scanTargetsDirectory(root);
    expect(entryMap.size).toBe(0);
    expect(warnings).toEqual([]);
  });
});

test('scanTargetsDirectory maps entry from target.config.ts', () => {
  const { root, entryPath } = writeScriptProject({
    dir: 'messages',
    configFile: 'target.config.ts',
    source: `export default {
  type: 'messages',
  name: 'Messages',
  entry: './targets/messages/index.tsx',
  platforms: ['ios'],
} satisfies import('expo-targets').TargetConfig;
`,
    entryFile: 'targets/messages/index.tsx',
  });

  const { entryMap, warnings } = scanTargetsDirectory(root);
  expect(warnings).toEqual([]);
  expect(entryMap.get('targets/messages/index')).toBe(entryPath);
});

test('scanTargetsDirectory maps entry from target.config.js module.exports', () => {
  const { root, entryPath } = writeScriptProject({
    dir: 'messages',
    configFile: 'target.config.js',
    source: `module.exports = {
  type: 'messages',
  name: 'Messages',
  entry: './targets/messages/index.tsx',
  platforms: ['ios'],
};
`,
    entryFile: 'targets/messages/index.tsx',
  });

  const { entryMap, warnings } = scanTargetsDirectory(root);
  expect(warnings).toEqual([]);
  expect(entryMap.get('targets/messages/index')).toBe(entryPath);
});

test('scanTargetsDirectory maps entry from target.config.js function export', () => {
  const { root, entryPath } = writeScriptProject({
    dir: 'share',
    configFile: 'target.config.js',
    source: `module.exports = function () {
  return {
    type: 'share',
    name: 'Share',
    entry: './targets/share/index.tsx',
  };
};
`,
    entryFile: 'targets/share/index.tsx',
  });

  const { entryMap, warnings } = scanTargetsDirectory(root);
  expect(warnings).toEqual([]);
  expect(entryMap.get('targets/share/index')).toBe(entryPath);
});

test('scanTargetsDirectory maps entry from target.config.js export default', () => {
  const { root, entryPath } = writeScriptProject({
    dir: 'action',
    configFile: 'target.config.js',
    source: `export default {
  type: 'action',
  name: 'Action',
  entry: './targets/action/index.tsx',
};
`,
    entryFile: 'targets/action/index.tsx',
  });

  const { entryMap, warnings } = scanTargetsDirectory(root);
  expect(warnings).toEqual([]);
  expect(entryMap.get('targets/action/index')).toBe(entryPath);
});

test('scanTargetsDirectory falls back to expo-target.config.json', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-targets-metro-'));
  tempRoots.push(root);
  const targetDir = path.join(root, 'targets', 'share-content');
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(
    path.join(targetDir, 'expo-target.config.json'),
    JSON.stringify({
      type: 'share',
      name: 'ShareContent',
      entry: './targets/share-content/index.tsx',
    })
  );
  const entryPath = path.join(root, 'targets/share-content/index.tsx');
  fs.writeFileSync(entryPath, 'export default function App() { return null }');

  const { entryMap, warnings } = scanTargetsDirectory(root);
  expect(warnings).toEqual([]);
  expect(entryMap.get('targets/share-content/index')).toBe(entryPath);
});

function buildWithTargetsConfig(root: string) {
  return withTargets({ resolver: { assetExts: ['png', 'jpg'] } } as any, {
    projectRoot: root,
    silent: true,
  });
}

function shareContentProject() {
  return makeTempProject([
    {
      dir: 'share-content',
      config: {
        type: 'share',
        name: 'ShareContent',
        entry: './targets/share-content/index.tsx',
      },
      entryFile: 'targets/share-content/index.tsx',
    },
  ]);
}

const packagedExtensionBundleAssetsStub = path.join(
  import.meta.dir,
  '..',
  '..',
  'extension-bundle-assets.js'
);

test('withTargets resolveRequest uses packaged stub when host assets are missing', () => {
  const root = shareContentProject();
  tempRoots.push(root);
  const config = buildWithTargetsConfig(root);
  const assetsResult = config.resolver!.resolveRequest!(
    {
      resolveRequest: () => ({ type: 'sourceFile', filePath: '/fallback' }),
    } as any,
    'expo-targets/extension-bundle-assets',
    'ios'
  );
  expect(assetsResult).toEqual({
    type: 'sourceFile',
    filePath: packagedExtensionBundleAssetsStub,
  });
  expect(
    fs.existsSync(
      path.join(root, '.expo', 'expo-targets-extension-bundle-assets.js')
    )
  ).toBe(false);
});

test('withTargets resolveRequest prefers exported extensionBundleModules.js', () => {
  const root = shareContentProject();
  tempRoots.push(root);
  const generated = path.join(
    root,
    'assets',
    'expo-targets',
    'extensionBundleModules.js'
  );
  fs.mkdirSync(path.dirname(generated), { recursive: true });
  fs.writeFileSync(generated, 'module.exports = { Share: 1 };\n');
  const config = buildWithTargetsConfig(root);
  const assetsResult = config.resolver!.resolveRequest!(
    {
      resolveRequest: () => ({ type: 'sourceFile', filePath: '/fallback' }),
    } as any,
    'expo-targets/extension-bundle-assets',
    'ios'
  );
  expect(assetsResult).toEqual({
    type: 'sourceFile',
    filePath: generated,
  });
});

test('withTargets resolveRequest returns mapped entry files', () => {
  const root = shareContentProject();
  tempRoots.push(root);
  const config = buildWithTargetsConfig(root);
  const result = config.resolver!.resolveRequest!(
    {
      resolveRequest: () => ({ type: 'sourceFile', filePath: '/fallback' }),
    } as any,
    'targets/share-content/index',
    'ios'
  );
  expect(result).toEqual({
    type: 'sourceFile',
    filePath: path.join(root, 'targets/share-content/index.tsx'),
  });
});

test('withTargets defaults projectRoot to metroConfig.projectRoot', () => {
  const root = shareContentProject();
  tempRoots.push(root);
  const config = withTargets(
    { projectRoot: root, resolver: { assetExts: [] } } as any,
    { silent: true }
  );
  const result = config.resolver!.resolveRequest!(
    {
      resolveRequest: () => ({ type: 'sourceFile', filePath: '/fallback' }),
    } as any,
    'targets/share-content/index',
    'ios'
  );
  expect(result).toEqual({
    type: 'sourceFile',
    filePath: path.join(root, 'targets/share-content/index.tsx'),
  });
});

test('withTargets reads targetsRoot from the app config plugin options', () => {
  const root = shareContentProject();
  tempRoots.push(root);
  fs.renameSync(path.join(root, 'targets'), path.join(root, 'extensions'));
  const configPath = path.join(
    root,
    'extensions/share-content/target.config.json'
  );
  const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  cfg.entry = './extensions/share-content/index.tsx';
  fs.writeFileSync(configPath, JSON.stringify(cfg));
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ name: 'fixture', version: '1.0.0' })
  );
  fs.writeFileSync(
    path.join(root, 'app.json'),
    JSON.stringify({
      expo: { plugins: [['expo-targets', { targetsRoot: './extensions' }]] },
    })
  );
  const { entryMap } = scanTargetsDirectory(root);
  expect([...entryMap.values()]).toEqual([
    path.join(root, 'extensions/share-content/index.tsx'),
  ]);
});

describe('withTargetsMetro', () => {
  test('deprecated alias behaves like withTargets', () => {
    const root = makeTempProject([
      {
        dir: 'share-content',
        config: {
          type: 'share',
          name: 'ShareContent',
          entry: './targets/share-content/index.tsx',
        },
        entryFile: 'targets/share-content/index.tsx',
      },
    ]);
    tempRoots.push(root);

    const config = withTargetsMetro({ resolver: {} } as any, {
      projectRoot: root,
      silent: true,
    });

    const result = config.resolver!.resolveRequest!(
      {
        resolveRequest: () => ({ type: 'sourceFile', filePath: '/fallback' }),
      } as any,
      'targets/share-content/index',
      'ios'
    );

    expect(result).toEqual({
      type: 'sourceFile',
      filePath: path.join(root, 'targets/share-content/index.tsx'),
    });
  });
});
