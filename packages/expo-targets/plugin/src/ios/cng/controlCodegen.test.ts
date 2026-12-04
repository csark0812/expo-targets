import { describe, expect, test } from 'bun:test';

import type { TargetConfig } from '../../config';
import {
  controlIntentName,
  generateControlIntentSwift,
  generateControlWidgetSwift,
} from './controlCodegen';
import {
  type GeneratedFilePlan,
  pushControlPlans,
} from './withExpoTargetsGenerated';

const logExpense = {
  name: 'LogExpenseControl',
  title: 'Log expense',
  systemImageName: 'plus.circle',
  url: 'https://example.com/add',
};

describe('generateControlIntentSwift', () => {
  test('opens the url through OpenURLIntent and opens the app', () => {
    const src = generateControlIntentSwift(logExpense);
    expect(src).toContain('struct LogExpenseControlOpenIntent: AppIntent');
    expect(src).toContain('@available(iOS 18.0, *)');
    expect(src).toContain('static let openAppWhenRun: Bool = true');
    expect(src).toContain('some IntentResult & OpensIntent');
    expect(src).toContain(
      'OpenURLIntent(URL(string: "https://example.com/add")!)'
    );
  });

  test('without url it only opens the app', () => {
    const src = generateControlIntentSwift({ ...logExpense, url: undefined });
    expect(src).not.toContain('OpenURLIntent');
    expect(src).toContain('-> some IntentResult {');
  });

  test('escapes quotes and newlines in titles', () => {
    const src = generateControlIntentSwift({
      ...logExpense,
      title: 'Say "hi"\nnow',
    });
    expect(src).toContain('"Say \\"hi\\"\\nnow"');
  });
});

describe('generateControlWidgetSwift', () => {
  test('button reads App Group overrides keyed by the control name', () => {
    const src = generateControlWidgetSwift(logExpense, 'group.test.app');
    expect(src).toContain('struct LogExpenseControl: ControlWidget');
    expect(src).toContain('static let kind: String = "LogExpenseControl"');
    expect(src).toContain('UserDefaults(suiteName: "group.test.app")');
    expect(src).toContain('forKey: "LogExpenseControl:title"');
    expect(src).toContain('forKey: "LogExpenseControl:systemImageName"');
    expect(src).toContain(
      `ControlWidgetButton(action: ${controlIntentName(logExpense)}())`
    );
    expect(src).toContain('.displayName("Log expense")');
    expect(src).not.toContain('.description(');
  });

  test('no app group falls back to standard defaults', () => {
    const src = generateControlWidgetSwift(logExpense);
    expect(src).toContain('UserDefaults(suiteName: nil)');
  });
});

describe('pushControlPlans', () => {
  test('intent is dual-membership, control is widget-only', () => {
    const plans: GeneratedFilePlan[] = [];
    const target = {
      type: 'widget',
      name: 'HelloWidget',
      platforms: ['ios'],
      appGroup: 'group.test.app',
      ios: { controls: [logExpense] },
    } as TargetConfig;
    pushControlPlans(plans, target);
    expect(plans.map((p) => [p.fileName, p.targetNames])).toEqual([
      ['LogExpenseControlOpenIntent.swift', ['MAIN', 'HelloWidgetTarget']],
      ['LogExpenseControl.swift', ['HelloWidgetTarget']],
    ]);
  });

  test('ignores non-widget targets', () => {
    const plans: GeneratedFilePlan[] = [];
    pushControlPlans(plans, {
      type: 'share',
      name: 'Share',
      platforms: ['ios'],
    } as TargetConfig);
    expect(plans).toEqual([]);
  });
});

describe('toggle controls', () => {
  const focus = {
    name: 'FocusControl',
    title: 'Focus',
    systemImageName: 'moon',
    onSystemImageName: 'moon.fill',
    kind: 'toggle' as const,
  };

  test('intent is a SetValueIntent that stores isOn in the App Group', () => {
    expect(controlIntentName(focus)).toBe('FocusControlToggleIntent');
    const swift = generateControlIntentSwift(focus, 'group.test.app');
    expect(swift).toContain('struct FocusControlToggleIntent: SetValueIntent');
    expect(swift).toContain('UserDefaults(suiteName: "group.test.app")');
    expect(swift).toContain(
      'defaults?.set(value ? 1 : 0, forKey: "FocusControl:isOn")'
    );
    expect(swift).not.toContain('openAppWhenRun');
  });

  test('widget renders ControlWidgetToggle with the on symbol', () => {
    const swift = generateControlWidgetSwift(focus, 'group.test.app');
    expect(swift).toContain(
      'ControlWidgetToggle(isOn: value.isOn, action: FocusControlToggleIntent())'
    );
    expect(swift).toContain('defaults?.bool(forKey: "FocusControl:isOn")');
    expect(swift).toContain('value.isOn ? "moon.fill" : value.systemImageName');
    expect(swift).not.toContain('ControlWidgetButton');
  });

  test('button stays the default', () => {
    expect(controlIntentName(logExpense)).toBe('LogExpenseControlOpenIntent');
    expect(generateControlWidgetSwift(logExpense)).toContain(
      'ControlWidgetButton(action: LogExpenseControlOpenIntent())'
    );
  });
});
