import { describe, expect, test } from 'bun:test';

import type { TargetConfig } from '../../config';
import { generateLiveActivityBridgeSwift } from './liveActivityCodegen';
import { collectPlans } from './withExpoTargetsGenerated';

const liveWidget: TargetConfig = {
  type: 'widget',
  name: 'OrderWidget',
  platforms: ['ios'],
  appGroup: 'group.test',
  ios: {
    liveActivity: {
      attributesName: 'OrderAttributes',
      contentState: { status: 'string' },
    },
  },
};

describe('Live Activity action intent', () => {
  test('intent in app + widget, real handler in app, stub in widget', () => {
    const plans = collectPlans([liveWidget]);
    const byName = Object.fromEntries(plans.map((p) => [p.fileName, p]));
    expect(byName['ExpoTargetsLiveActivityAction.swift']?.targetNames).toEqual([
      'MAIN',
      'OrderWidgetTarget',
    ]);
    expect(
      byName['ExpoTargetsLiveActivityActionHandler.swift']?.targetNames
    ).toEqual(['MAIN']);
    expect(
      byName['ExpoTargetsLiveActivityActionHandlerExtension.swift']?.targetNames
    ).toEqual(['OrderWidgetTarget']);
    expect(byName['ExpoTargetsLiveActivityAction.swift']?.contents).toContain(
      'struct ExpoTargetsLiveActivityAction: LiveActivityIntent'
    );
  });

  test('no action files without a native Live Activity', () => {
    const names = collectPlans([{ ...liveWidget, entry: './index.tsx' }]).map(
      (p) => p.fileName
    );
    expect(names).not.toContain('ExpoTargetsLiveActivityAction.swift');
  });
});

describe('Live Activity scheduled start', () => {
  test('bridge requests with start date on iOS 26 and style on iOS 18', () => {
    const swift = generateLiveActivityBridgeSwift({
      attributesName: 'OrderAttributes',
      contentState: { status: 'string' },
    });
    expect(swift).toContain(
      'ExpoTargetsLiveActivityOptions.startDate(options)'
    );
    expect(swift).toContain('guard #available(iOS 26.0, *)');
    expect(swift).toContain('alertConfiguration: alert, start: start');
    expect(swift).toContain(
      'try OrderAttributesRequest(attributes, OrderAttributesContent(state, options), options)'
    );
  });
});
