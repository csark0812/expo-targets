import { describe, expect, test } from 'bun:test';
import * as path from 'node:path';

import { Logger } from '../../logger';
import { formatInfoPlistStrings, localeStrings } from '../apply/fs/locales';
import type { TargetWorkspace } from '../observe/workspace';
import { planLocales } from './locales';
import type { IOSTargetProps } from './types';

const ROOT = '/tmp/project';
const BUILD = path.join(ROOT, 'ios/App/ExpoTargetsGenerated/MyWidget');

function plan(locales: IOSTargetProps['locales']) {
  return planLocales({
    props: {
      type: 'widget',
      name: 'MyWidget',
      directory: 'targets/my-widget',
      configPath: '',
      logger: new Logger(false),
      locales,
    } as IOSTargetProps,
    workspace: { targetBuildPath: BUILD } as TargetWorkspace,
    paths: {
      projectRoot: ROOT,
      platformProjectRoot: path.join(ROOT, 'ios'),
      projectName: 'App',
    },
  });
}

describe('planLocales', () => {
  test('plans one sorted InfoPlist.strings per language', () => {
    const plans = plan({
      ja: { CFBundleDisplayName: 'ウィジェット' },
      de: './locales/de.json',
    });

    expect(plans.map((p) => p.file)).toEqual([
      'de.lproj/InfoPlist.strings',
      'ja.lproj/InfoPlist.strings',
    ]);
    expect(plans[0].source).toEqual({
      jsonPath: path.join(ROOT, 'targets/my-widget/locales/de.json'),
    });
    expect(plans[1].referencePath).toBe(
      'App/ExpoTargetsGenerated/MyWidget/ja.lproj/InfoPlist.strings'
    );
  });

  test('rejects keys that are not language codes', () => {
    expect(() => plan({ '../x': {} })).toThrow('not a language code');
    expect(plan({ 'pt-BR': {}, 'zh-Hans': {} })).toHaveLength(2);
  });
});

describe('InfoPlist.strings output', () => {
  test('reads Expo locale JSON, ios strings win', () => {
    expect(
      localeStrings({
        CFBundleDisplayName: 'Top',
        nested: { skip: true },
        ios: { CFBundleDisplayName: 'iOS', NSCameraUsageDescription: 'Cam' },
      })
    ).toEqual({ CFBundleDisplayName: 'iOS', NSCameraUsageDescription: 'Cam' });
  });

  test('escapes and sorts entries', () => {
    expect(formatInfoPlistStrings({ B: 'say "hi"\nnow', A: 'a\\b' })).toBe(
      '"A" = "a\\\\b";\n"B" = "say \\"hi\\"\\nnow";\n'
    );
  });
});
