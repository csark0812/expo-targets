import { describe, expect, test } from 'bun:test';
import type { TargetConfig } from '../../config';
import { generateControlWidgetSwift } from './controlCodegen';
import {
  generateRunIntentHandlerSwift,
  swiftParamsLiteral,
} from './intentsCodegen';
import { collectPlans } from './withExpoTargetsGenerated';

const intents: TargetConfig = {
  type: 'app-intent',
  name: 'QuickActions',
  platforms: ['ios'],
  intents: [
    { name: 'LogWater', title: 'Log Water', timeoutMs: 5000 },
    { name: 'Ping', title: 'Ping', perform: { swift: 'PingPerform' } },
  ],
};

const widget = (intent: string): TargetConfig => ({
  type: 'widget',
  name: 'Home',
  platforms: ['ios'],
  ios: {
    controls: [
      {
        name: 'LogControl',
        title: 'Log',
        systemImageName: 'drop',
        intent,
        params: { amount: 1, unit: 'glass "big"', ok: true },
      },
    ],
  },
});

describe('run intent plans', () => {
  test('struct in app and widgets, handler split by target', () => {
    const plans = collectPlans([intents, widget('LogWater')]);
    const byName = Object.fromEntries(plans.map((p) => [p.fileName, p]));
    expect(byName['ExpoTargetsRunIntent.swift'].targetNames).toEqual([
      'MAIN',
      'HomeTarget',
    ]);
    expect(byName['ExpoTargetsRunIntentHandler.swift'].targetNames).toEqual([
      'MAIN',
    ]);
    expect(
      byName['ExpoTargetsRunIntentHandlerExtension.swift'].targetNames
    ).toEqual(['HomeTarget']);
    // An intent control needs no open-app intent of its own.
    expect(byName['LogControlOpenIntent.swift']).toBeUndefined();
    expect(byName['LogControl.swift'].contents).toContain(
      'ControlWidgetButton(action: ExpoTargetsRunIntent("LogWater", params: ["amount": 1, "unit": "glass \\"big\\"", "ok": true]))'
    );
  });

  test('no run intent without config intents', () => {
    const plans = collectPlans([{ ...widget('X'), ios: {} }]);
    expect(plans.some((p) => p.fileName.startsWith('ExpoTargetsRun'))).toBe(
      false
    );
  });

  test('unknown intent reference fails prebuild', () => {
    expect(() => collectPlans([intents, widget('Nope')])).toThrow(
      'runs intent "Nope"'
    );
  });
});

describe('run intent handler', () => {
  const swift = generateRunIntentHandlerSwift(intents.intents ?? []);
  test('dispatches JS intents with their timeout and calls swift hooks', () => {
    expect(swift).toContain('case "LogWater":');
    expect(swift).toContain('timeoutMs: 5000');
    expect(swift).toContain('_ = try await PingPerform.perform(params)');
    expect(swift).toContain('WidgetCenter.shared.reloadAllTimelines()');
    expect(swift).toContain('ControlCenter.shared.reloadAllControls()');
  });

  test('params literal', () => {
    expect(swiftParamsLiteral(undefined)).toBe('[:]');
  });

  test('toggle controls ignore intent', () => {
    const out = generateControlWidgetSwift({
      name: 'T',
      kind: 'toggle',
      title: 'T',
      systemImageName: 'moon',
      intent: 'LogWater',
    });
    expect(out).toContain(
      'ControlWidgetToggle(isOn: value.isOn, action: TToggleIntent())'
    );
  });
});
