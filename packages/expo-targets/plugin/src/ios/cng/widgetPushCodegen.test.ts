import { describe, expect, test } from 'bun:test';

import type { TargetConfig } from '../../config';
import { resolveTargetEntitlements } from '../../domain';
import { generateNativeWidgetBundleSwift } from '../utils/expoUiWidgetSwift';
import { collectPlans } from './withExpoTargetsGenerated';
import { generateWidgetPushSwift } from './widgetPushCodegen';

const widget: TargetConfig = {
  type: 'widget',
  name: 'HelloWidget',
  platforms: ['ios'],
  appGroup: 'group.test.hello',
  ios: { widgetPush: true },
};

describe('widget push codegen', () => {
  test('handler stores the token under the target namespace', () => {
    const swift = generateWidgetPushSwift({
      targetName: 'HelloWidget',
      appGroup: 'group.test.hello',
    });
    expect(swift).toContain(
      'struct ExpoTargetsWidgetPushHandler: WidgetPushHandler'
    );
    expect(swift).toContain('UserDefaults(suiteName: "group.test.hello")');
    expect(swift).toContain('"HelloWidget:__widgetPushToken"');
    expect(swift).toContain('.supportedFamilies([])');
    expect(swift).toContain(
      'func expoTargetsWidgetPush() -> some WidgetConfiguration'
    );
    expect(swift).toContain('.pushHandler(ExpoTargetsWidgetPushHandler.self)');
  });

  test('plans the file for the widget extension only', () => {
    const plan = collectPlans([widget]).find((p) =>
      p.fileName.endsWith('WidgetPush.swift')
    );
    expect(plan?.targetNames).toEqual(['HelloWidgetTarget']);
    expect(collectPlans([{ ...widget, ios: {} }])).toEqual([]);
  });

  test('requires an appGroup', () => {
    expect(() => collectPlans([{ ...widget, appGroup: undefined }])).toThrow(
      /appGroup/
    );
  });
});

describe('widget push bundle and entitlements', () => {
  test('sealed bundle adds the helper behind iOS 26', () => {
    const swift = generateNativeWidgetBundleSwift({
      name: 'HelloWidget',
      widgets: [{ name: 'HelloWidget' }],
      widgetPush: true,
    });
    expect(swift).toContain(
      'if #available(iOS 26.0, *) {\n      ExpoTargetsWidgetPushWidget()'
    );
    expect(
      generateNativeWidgetBundleSwift({ name: 'HelloWidget' })
    ).not.toContain('ExpoTargetsWidgetPushWidget');
  });

  test('aps-environment comes from the target, then the host, then development', () => {
    const base = { type: 'widget' as const, widgetPush: true };
    expect(resolveTargetEntitlements(base)['aps-environment']).toBe(
      'development'
    );
    expect(
      resolveTargetEntitlements({
        ...base,
        mainEntitlements: { 'aps-environment': 'production' },
      })['aps-environment']
    ).toBe('production');
    expect(
      resolveTargetEntitlements({
        ...base,
        configured: { 'aps-environment': 'production' },
      })['aps-environment']
    ).toBe('production');
    expect(
      resolveTargetEntitlements({ type: 'widget' })['aps-environment']
    ).toBeUndefined();
  });
});
