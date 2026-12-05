import { afterEach, describe, expect, test } from 'bun:test';

import { checkAppGroups } from './checks/appGroups';
import { checkBundleIds } from './checks/bundleIds';
import { warnLegacyConfigName } from './checks/configFilename';
import { checkEntries } from './checks/entries';
import { checkLiveActivitiesConfig } from './checks/liveActivitiesConfig';
import { checkLiveActivityHostApi } from './checks/liveActivityHostApi';
import { checkLiveActivityKind } from './checks/liveActivityKind';
import { checkMetro } from './checks/metro';
import { checkNameSync } from './checks/nameSync';
import { checkPlugin } from './checks/plugin';
import { warnUnusedWidgetBundle } from './checks/unusedWidgetBundle';
import { loadProject } from './project';
import {
  cleanupFixtureProjects,
  makeFixtureProject,
} from './testing/fixtureProject';

function makeProject(files: Record<string, string>): string {
  return makeFixtureProject(files, 'expo-targets-doctor-');
}

afterEach(cleanupFixtureProjects);

describe('checkPlugin', () => {
  test('passes when expo-targets plugin is present', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
    });
    expect(checkPlugin(loadProject(root))).toBeNull();
  });

  test('fails when plugin is missing', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: [] } }),
    });
    expect(checkPlugin(loadProject(root))?.message).toContain('missing');
  });
});

describe('checkMetro', () => {
  test('skips when no RN entries', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/share/target.config.json': JSON.stringify({
        type: 'share',
        name: 'Share',
        platforms: ['ios'],
      }),
    });
    expect(checkMetro(loadProject(root))).toBeNull();
  });

  test('fails when entry exists but metro lacks withTargets', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/share/target.config.json': JSON.stringify({
        type: 'share',
        name: 'Share',
        platforms: ['ios'],
        entry: './targets/share/index.tsx',
      }),
      'targets/share/index.tsx':
        'export default function App() { return null; }',
      'metro.config.js': 'module.exports = {};\n',
    });
    expect(checkMetro(loadProject(root))?.message).toContain('withTargets');
  });

  test('passes with withTargetsMetro alias', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/share/target.config.json': JSON.stringify({
        type: 'share',
        name: 'Share',
        platforms: ['ios'],
        entry: './targets/share/index.tsx',
      }),
      'targets/share/index.tsx':
        'export default function App() { return null; }',
      'metro.config.js':
        'const { withTargetsMetro } = require("expo-targets/metro");\n' +
        'module.exports = withTargetsMetro({});\n',
    });
    expect(checkMetro(loadProject(root))).toBeNull();
  });
});

describe('checkAppGroups', () => {
  test('fails when share target needs group but host has none', () => {
    const root = makeProject({
      'app.json': JSON.stringify({
        expo: {
          plugins: ['expo-targets'],
          ios: { bundleIdentifier: 'com.example.app' },
        },
      }),
      'targets/share/target.config.json': JSON.stringify({
        type: 'share',
        name: 'Share',
        platforms: ['ios'],
      }),
    });
    const errors = checkAppGroups(loadProject(root));
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]?.message).toContain('application-groups');
  });

  test('passes when host and target groups match', () => {
    const root = makeProject({
      'app.json': JSON.stringify({
        expo: {
          plugins: ['expo-targets'],
          ios: {
            bundleIdentifier: 'com.example.app',
            entitlements: {
              'com.apple.security.application-groups': [
                'group.com.example.app',
              ],
            },
          },
        },
      }),
      'targets/share/target.config.json': JSON.stringify({
        type: 'share',
        name: 'Share',
        platforms: ['ios'],
        appGroup: 'group.com.example.app',
      }),
    });
    expect(checkAppGroups(loadProject(root))).toHaveLength(0);
  });
});

describe('checkEntries', () => {
  test('fails when entry path is missing', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/share/target.config.json': JSON.stringify({
        type: 'share',
        name: 'Share',
        platforms: ['ios'],
        entry: './targets/share/index.tsx',
      }),
    });
    expect(checkEntries(loadProject(root))[0]?.message).toContain(
      'does not exist'
    );
  });
});

describe('checkNameSync', () => {
  test('fails when createTarget name mismatches config', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/share/target.config.json': JSON.stringify({
        type: 'share',
        name: 'Share',
        platforms: ['ios'],
      }),
      'targets/share/index.ts':
        "import { createTarget } from 'expo-targets';\n" +
        "export const share = createTarget('Wrong');\n",
    });
    expect(checkNameSync(loadProject(root))[0]?.message).toContain(
      'missing createTarget'
    );
  });

  test('passes when names match', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/share/target.config.json': JSON.stringify({
        type: 'share',
        name: 'Share',
        platforms: ['ios'],
      }),
      'targets/share/index.ts':
        "import { createTarget } from 'expo-targets';\n" +
        "export const share = createTarget('Share');\n",
    });
    expect(checkNameSync(loadProject(root))).toHaveLength(0);
  });

  test('passes when createTarget uses Targets.Share member', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/share/target.config.json': JSON.stringify({
        type: 'share',
        name: 'Share',
        platforms: ['ios'],
      }),
      'targets/share/index.ts':
        "import { createTarget } from 'expo-targets';\n" +
        'const Targets = { Share: "Share" } as const;\n' +
        'export const share = createTarget(Targets.Share);\n',
    });
    expect(checkNameSync(loadProject(root))).toHaveLength(0);
  });
});

describe('checkNameSync gallery kinds', () => {
  test('fails when a gallery kind has no createTarget', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/widget/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'Home',
        platforms: ['ios'],
        entry: './targets/widget/index.tsx',
        ios: {
          kinds: [
            { name: 'Home' },
            { name: 'Lock' },
            { type: 'live-activity', attributesName: 'HomeAttributes' },
          ],
        },
      }),
      'targets/widget/index.tsx':
        "import { createTarget } from 'expo-targets';\n" +
        "export const home = createTarget('Home');\n",
    });
    expect(checkNameSync(loadProject(root))[0]?.message).toContain('Lock');
  });

  test('passes when every gallery kind has createTarget', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/widget/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'Home',
        platforms: ['ios'],
        entry: './targets/widget/index.tsx',
        ios: {
          kinds: [
            { name: 'Home' },
            { name: 'Lock' },
            { type: 'live-activity', attributesName: 'HomeAttributes' },
          ],
        },
      }),
      'targets/widget/index.tsx':
        "import { createTarget } from 'expo-targets';\n" +
        "export const home = createTarget('Home');\n" +
        "export const lock = createTarget('Lock');\n",
    });
    expect(checkNameSync(loadProject(root))).toHaveLength(0);
  });
});

describe('checkNameSync gallery kinds via .widget', () => {
  test('passes when every gallery kind has .widget', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/widget/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'PoplWidgets',
        platforms: ['ios'],
        appGroup: 'group.test',
        ios: {
          kinds: [{ name: 'Home' }, { name: 'Lock' }],
        },
      }),
      'targets/widget/index.ts':
        "import { createTarget } from 'expo-targets';\n" +
        "export const popl = createTarget('PoplWidgets');\n" +
        "export const home = popl.widget('Home');\n" +
        "export const lock = popl.widget('Lock');\n",
    });
    expect(checkNameSync(loadProject(root))).toHaveLength(0);
  });
});

describe('warnUnusedWidgetBundle', () => {
  test('warns leftover Bundle.swift when expo-ui lists gallery kinds', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/widget/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'Home',
        platforms: ['ios'],
        entry: './targets/widget/index.tsx',
        ios: { kinds: [{ name: 'Home' }, { name: 'Lock' }] },
      }),
      'targets/widget/ios/HomeBundle.swift':
        'import WidgetKit\nstruct HomeBundle: WidgetBundle { var body: some Widget { Home() } }\n',
    });
    const warnings = warnUnusedWidgetBundle(loadProject(root));
    expect(warnings[0]?.message).toContain('HomeBundle.swift');
  });

  test('skips live-activity-only kinds', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/widget/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'Home',
        platforms: ['ios'],
        ios: {
          kinds: [{ type: 'live-activity', attributesName: 'HomeAttributes' }],
        },
      }),
      'targets/widget/ios/HomeBundle.swift': 'struct HomeBundle {}\n',
    });
    expect(warnUnusedWidgetBundle(loadProject(root))).toHaveLength(0);
  });
});

describe('checkLiveActivityKind', () => {
  test('fails leftover live-activity kinds', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/widget/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'Home',
        platforms: ['ios'],
        ios: {
          kinds: [{ type: 'live-activity', attributesName: 'HomeAttributes' }],
        },
      }),
    });
    const errors = checkLiveActivityKind(loadProject(root));
    expect(errors[0]?.level).toBe('error');
    expect(errors[0]?.message).toContain('ios.liveActivity');
  });

  test('skips when Live Activity is only on ios.liveActivity', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/widget/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'Home',
        platforms: ['ios'],
        ios: {
          liveActivity: {
            attributesName: 'HomeAttributes',
            contentState: { status: 'string' },
          },
        },
      }),
    });
    expect(checkLiveActivityKind(loadProject(root))).toHaveLength(0);
  });
});

describe('checkLiveActivitiesConfig', () => {
  test('fails when singular and array are both set', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/widget/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'Home',
        platforms: ['ios'],
        ios: {
          liveActivity: {
            attributesName: 'A',
            contentState: { status: 'string' },
          },
          liveActivities: [
            {
              attributesName: 'B',
              contentState: { status: 'string' },
            },
          ],
        },
      }),
    });
    const errors = checkLiveActivitiesConfig(loadProject(root));
    expect(errors[0]?.level).toBe('error');
    expect(errors[0]?.message).toContain('not both');
  });

  test('fails duplicate attributesName in liveActivities', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/widget/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'Home',
        platforms: ['ios'],
        ios: {
          liveActivities: [
            {
              attributesName: 'SameAttributes',
              contentState: { a: 'string' },
            },
            {
              attributesName: 'SameAttributes',
              contentState: { b: 'string' },
            },
          ],
        },
      }),
    });
    const errors = checkLiveActivitiesConfig(loadProject(root));
    expect(errors[0]?.message).toContain('duplicate');
  });
});

describe('checkLiveActivityHostApi', () => {
  test('warns on LiveActivity.create in target index', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/widget/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'HelloWidget',
        platforms: ['ios'],
        appGroup: 'group.test',
        ios: {
          liveActivity: {
            attributesName: 'HelloWidgetAttributes',
            contentState: { status: 'string' },
          },
        },
      }),
      'targets/widget/index.ts':
        "import { LiveActivity, createTarget } from 'expo-targets';\n" +
        "export const hello = createTarget('HelloWidget');\n" +
        "export const la = LiveActivity.create('HelloWidgetAttributes');\n",
    });
    const warnings = checkLiveActivityHostApi(loadProject(root));
    expect(warnings[0]?.level).toBe('warn');
    expect(warnings[0]?.message).toContain('.liveActivity(');
  });
});

describe('checkLiveActivityHostApi folder helper', () => {
  test('passes when target index uses folder.liveActivity()', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/widget/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'HelloWidget',
        platforms: ['ios'],
        appGroup: 'group.test',
        ios: {
          liveActivity: {
            attributesName: 'HelloWidgetAttributes',
            contentState: { status: 'string' },
          },
        },
      }),
      'targets/widget/index.ts':
        "import { createTarget } from 'expo-targets';\n" +
        "export const hello = createTarget('HelloWidget');\n" +
        'export const la = hello.liveActivity();\n',
    });
    expect(checkLiveActivityHostApi(loadProject(root))).toHaveLength(0);
  });

  test('warns when multi liveActivities missing .liveActivity(name)', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/widget/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'PoplWidgets',
        platforms: ['ios'],
        appGroup: 'group.test',
        ios: {
          liveActivities: [
            {
              attributesName: 'DynamicIslandAttributes',
              contentState: { a: 'string' },
            },
            {
              attributesName: 'MeetingLiveAttributes',
              contentState: { b: 'string' },
            },
          ],
        },
      }),
      'targets/widget/index.ts':
        "import { createTarget } from 'expo-targets';\n" +
        "export const popl = createTarget('PoplWidgets');\n" +
        "export const island = popl.liveActivity('DynamicIslandAttributes');\n",
    });
    const warnings = checkLiveActivityHostApi(loadProject(root));
    expect(warnings[0]?.message).toContain('MeetingLiveAttributes');
  });
});

describe('warnLegacyConfigName', () => {
  test('warns when expo-target.config.json is still used', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/share/expo-target.config.json': JSON.stringify({
        type: 'share',
        name: 'Share',
        platforms: ['ios'],
      }),
    });
    const warnings = warnLegacyConfigName(loadProject(root));
    expect(warnings[0]?.message).toContain('expo-target.config');
  });

  test('is quiet for target.config.json', () => {
    const root = makeProject({
      'app.json': JSON.stringify({ expo: { plugins: ['expo-targets'] } }),
      'targets/share/target.config.json': JSON.stringify({
        type: 'share',
        name: 'Share',
        platforms: ['ios'],
      }),
    });
    expect(warnLegacyConfigName(loadProject(root))).toHaveLength(0);
  });
});

describe('checkBundleIds', () => {
  test('flags an explicit id that collides with a default', () => {
    const root = makeProject({
      'app.json': JSON.stringify({
        expo: { ios: { bundleIdentifier: 'com.acme.app' } },
      }),
      'targets/a/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'A',
        platforms: ['ios'],
      }),
      'targets/b/target.config.json': JSON.stringify({
        type: 'share',
        name: 'B',
        platforms: ['ios'],
        ios: { bundleIdentifier: 'com.acme.app.widget' },
      }),
    });
    const [result] = checkBundleIds(loadProject(root));
    expect(result?.message).toContain('com.acme.app.widget');
  });

  test('fails for two same-type widgets with default ids', () => {
    const root = makeProject({
      'app.json': JSON.stringify({
        expo: { ios: { bundleIdentifier: 'com.acme.app' } },
      }),
      'targets/a/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'A',
        platforms: ['ios'],
      }),
      'targets/b/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'B',
        platforms: ['ios'],
      }),
    });
    const [result] = checkBundleIds(loadProject(root));
    expect(result?.ok).toBe(false);
    expect(result?.message).toContain('set ios.bundleIdentifier to ".b"');
  });
});

const APP_PACKAGE_JSON = JSON.stringify({ name: 'app', version: '1.0.0' });
const APP_CONFIG = {
  name: 'App',
  slug: 'app',
  plugins: ['expo-targets'],
  ios: {
    bundleIdentifier: 'com.example.app',
    entitlements: {
      'com.apple.security.application-groups': ['group.com.example.app'],
    },
  },
};

/** What doctor reads from the app config, in one comparable shape. */
function loadedConfigSummary(root: string) {
  const ctx = loadProject(root);
  return {
    configError: ctx.configError,
    plugins: ctx.plugins,
    hostAppGroups: ctx.hostAppGroups,
    bundleIdentifier: (ctx.expo.ios as { bundleIdentifier?: string })
      .bundleIdentifier,
    pluginCheck: checkPlugin(ctx),
  };
}

const EXPECTED_SUMMARY = {
  configError: undefined,
  plugins: ['expo-targets'],
  hostAppGroups: ['group.com.example.app'],
  bundleIdentifier: 'com.example.app',
  pluginCheck: null,
};

describe('loadProject ESM app config', () => {
  test('reads an ESM app.config.js (export default object)', () => {
    const root = makeProject({
      'package.json': APP_PACKAGE_JSON,
      'app.config.js': `export default ${JSON.stringify(APP_CONFIG)};\n`,
    });
    expect(loadedConfigSummary(root)).toEqual(EXPECTED_SUMMARY);
  });

  test('reads an ESM app.config.js (export default function)', () => {
    const root = makeProject({
      'package.json': APP_PACKAGE_JSON,
      'app.json': JSON.stringify({ expo: { name: 'App', slug: 'app' } }),
      'app.config.js':
        `const extra = ${JSON.stringify(APP_CONFIG)};\n` +
        'export default ({ config }) => ({ ...config, ...extra });\n',
    });
    expect(loadedConfigSummary(root)).toEqual(EXPECTED_SUMMARY);
  });
});

describe('loadProject CJS and static app config', () => {
  test('reads a CommonJS app.config.js', () => {
    const root = makeProject({
      'package.json': APP_PACKAGE_JSON,
      'app.config.js': `module.exports = () => (${JSON.stringify(APP_CONFIG)});\n`,
    });
    expect(loadedConfigSummary(root)).toEqual(EXPECTED_SUMMARY);
  });

  test('keeps plugins from a static app.json', () => {
    const root = makeProject({
      'package.json': APP_PACKAGE_JSON,
      'app.json': JSON.stringify({ expo: APP_CONFIG }),
    });
    expect(loadedConfigSummary(root)).toEqual(EXPECTED_SUMMARY);
  });

  test('reports an app config that fails to evaluate', () => {
    const root = makeProject({
      'package.json': APP_PACKAGE_JSON,
      'app.config.js': 'throw new Error("boom");\n',
    });
    expect(loadProject(root).configError).toContain('boom');
  });
});

describe('runDoctor severity', () => {
  test('error-level results from "warn*" checks fail doctor', async () => {
    const { runDoctor, printDoctorReport } = await import('./doctor');
    const root = makeProject({
      'app.json': JSON.stringify({
        expo: { plugins: ['expo-targets', 'expo-widgets'] },
      }),
      'metro.config.js':
        "const { withTargets } = require('expo-targets/metro');\nmodule.exports = withTargets({});\n",
      'targets/w/target.config.json': JSON.stringify({
        type: 'widget',
        name: 'W',
        platforms: ['ios'],
      }),
    });
    const report = runDoctor(root);
    expect(report.errors.some((r) => r.title === 'Dual widgets')).toBe(true);
    expect(report.warnings.some((r) => r.level === 'error')).toBe(false);
    const log = console.log;
    console.log = () => {};
    try {
      expect(printDoctorReport(report)).toBe(1);
    } finally {
      console.log = log;
    }
  });
});
