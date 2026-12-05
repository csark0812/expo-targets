import { describe, expect, test } from 'bun:test';

import {
  generateExpoUiWidgetBundleSwift,
  generateExpoUiWidgetSwift,
  generateNativeWidgetBundleSwift,
} from './expoUiWidgetSwift';

describe('generateExpoUiWidgetSwift', () => {
  test('static configuration by default', () => {
    const src = generateExpoUiWidgetSwift({
      name: 'HelloExpoUi',
      displayName: 'Hello Expo UI',
    });
    expect(src).toContain('StaticConfiguration');
    expect(src).toContain('WidgetsTimelineProvider');
    expect(src).not.toContain('AppIntentConfiguration');
  });

  test('AppIntentConfiguration when configuration set', () => {
    const src = generateExpoUiWidgetSwift({
      name: 'HelloExpoUi',
      displayName: 'Hello Expo UI',
      configuration: {
        title: 'Config',
        parameters: {
          listId: { title: 'List', type: 'string', default: 'default' },
        },
      },
    });
    expect(src).toContain('AppIntentConfiguration');
    expect(src).toContain('HelloExpoUiConfigurationAppIntent');
    expect(src).toContain('env["configuration"]');
    expect(src).toContain('"listId"');
  });
});

describe('generateExpoUiWidgetBundleSwift', () => {
  test('lists every gallery kind plus WidgetLiveActivity', () => {
    const src = generateExpoUiWidgetBundleSwift({
      name: 'HomescreenWidgets',
      widgets: [{ name: 'HomescreenWidgets' }, { name: 'LockScreenWidgets' }],
      includeLiveActivity: true,
    });
    expect(src).toContain('HomescreenWidgets()');
    expect(src).toContain('LockScreenWidgets()');
    expect(src).toContain('WidgetLiveActivity()');
  });
});

describe('generateNativeWidgetBundleSwift', () => {
  test('lists gallery kinds and the native Live Activity type without ExpoWidgets', () => {
    const src = generateNativeWidgetBundleSwift({
      name: 'PoplWidgets',
      widgets: [
        { name: 'HomescreenWidgets' },
        { name: 'LockScreenWidgets' },
        { name: 'LockScreenScanWidget' },
      ],
      includeLiveActivity: true,
    });
    expect(src).toContain('@main');
    expect(src).toContain('struct PoplWidgetsBundle: WidgetBundle');
    expect(src).toContain('HomescreenWidgets()');
    expect(src).toContain('LockScreenWidgets()');
    expect(src).toContain('LockScreenScanWidget()');
    expect(src).toContain('PoplWidgetsLiveActivity()');
    expect(src).not.toContain('WidgetLiveActivity()');
    expect(src).not.toContain('ExpoWidgets');
  });
});

describe('widget bundles with controls', () => {
  test('native bundle wraps controls in iOS 18 availability', () => {
    const src = generateNativeWidgetBundleSwift({
      name: 'PoplWidgets',
      widgets: [{ name: 'HomescreenWidgets' }],
      controls: ['LogExpenseControl'],
    });
    expect(src).toContain(`    if #available(iOS 18.0, *) {
      LogExpenseControl()
    }`);
  });

  test('expo-ui bundle lists controls after the Live Activity', () => {
    const src = generateExpoUiWidgetBundleSwift({
      name: 'HelloExpoUi',
      includeLiveActivity: true,
      controls: ['LogExpenseControl'],
    });
    const live = src.indexOf('WidgetLiveActivity()');
    const control = src.indexOf('LogExpenseControl()');
    expect(live).toBeGreaterThan(-1);
    expect(control).toBeGreaterThan(live);
  });

  test('no controls leaves the bundle unchanged', () => {
    const src = generateNativeWidgetBundleSwift({ name: 'PoplWidgets' });
    expect(src).not.toContain('iOS 18.0');
  });
});

describe('expo-ui widget platform options', () => {
  test('extra-large portrait is added behind iOS 27', () => {
    const swift = generateExpoUiWidgetSwift({
      name: 'Big',
      supportedFamilies: ['systemLarge', 'systemExtraLargePortrait'],
    });
    expect(swift).toContain(
      '.supportedFamilies(expoTargetsSupportedFamilies())'
    );
    expect(swift).toContain('var families: [WidgetFamily] = [.systemLarge]');
    expect(swift).toContain(
      'if #available(iOS 27.0, *) {\n    families.append(.systemExtraLargePortrait)'
    );
  });

  test('plain families stay a literal', () => {
    const swift = generateExpoUiWidgetSwift({
      name: 'Small',
      supportedFamilies: ['systemSmall'],
    });
    expect(swift).toContain('.supportedFamilies([.systemSmall])');
    expect(swift).not.toContain('expoTargetsSupportedFamilies');
  });

  test('mounting styles use the iOS 26 modifier behind #available', () => {
    const swift = generateExpoUiWidgetSwift({
      name: 'Wall',
      mountingStyles: ['recessed'],
      configuration: {
        parameters: {
          label: { type: 'string', title: 'Label', default: 'Hi' },
        },
      },
    });
    expect(swift).toContain('.expoTargetsMountingStyles()');
    expect(swift).toContain('return self.supportedMountingStyles([.recessed])');
  });
});
