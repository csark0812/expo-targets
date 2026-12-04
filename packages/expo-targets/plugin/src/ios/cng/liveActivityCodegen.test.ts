import { describe, expect, test } from 'bun:test';

import {
  generateLiveActivityAttributesSwift,
  generateLiveActivityBridgeSwift,
} from './liveActivityCodegen';

describe('liveActivityCodegen multi-target rows', () => {
  test('generates distinct attribute structs and bridge registrars per name', () => {
    const configs = [
      {
        attributesName: 'DynamicIslandAttributes',
        contentState: { views: 'string' as const },
      },
      {
        attributesName: 'MeetingLiveAttributes',
        static: { meetingId: 'string' as const },
        contentState: { status: 'string' as const },
      },
    ];

    const files = configs.map((config) => ({
      attributes: generateLiveActivityAttributesSwift(config),
      bridge: generateLiveActivityBridgeSwift(config),
    }));

    expect(files[0]?.attributes).toContain('struct DynamicIslandAttributes');
    expect(files[1]?.attributes).toContain('struct MeetingLiveAttributes');
    expect(files[0]?.bridge).toContain(
      'expo_targets_la_bootstrap_DynamicIslandAttributes'
    );
    expect(files[1]?.bridge).toContain(
      'expo_targets_la_bootstrap_MeetingLiveAttributes'
    );
    expect(files[0]?.bridge).not.toContain('MeetingLiveAttributes');
  });
});

const tokenBridge = generateLiveActivityBridgeSwift({
  attributesName: 'DeliveryAttributes',
  contentState: { eta: 'int' },
  pushType: 'token',
});
const plainBridge = generateLiveActivityBridgeSwift({
  attributesName: 'TimerAttributes',
  contentState: { seconds: 'int' },
});

describe('liveActivityCodegen push type', () => {
  test('pushType token requests .token; otherwise nil unless a channel is given', () => {
    expect(tokenBridge).toMatch(
      /DeliveryAttributesPushType[\s\S]*?\.channel\(channel\)[\s\S]*?return \.token/
    );
    expect(plainBridge).toMatch(
      /TimerAttributesPushType[\s\S]*?\.channel\(channel\)[\s\S]*?return nil/
    );
  });
});

describe('liveActivityCodegen observer and options', () => {
  test('observer emits push token, push-to-start and state events', () => {
    expect(tokenBridge).toContain('activity.pushTokenUpdates');
    expect(tokenBridge).toContain(
      'Activity<DeliveryAttributes>.pushToStartTokenUpdates'
    );
    expect(tokenBridge).toContain('activity.activityStateUpdates');
    expect(tokenBridge).toContain(
      'Activity<DeliveryAttributes>.activityUpdates'
    );
    // Swift string interpolation must survive the TS template literal.
    expect(tokenBridge).toContain('"state": "\\(state)"');
    for (const event of [
      'onPushToken',
      'onPushToStartToken',
      'onStateChange',
    ]) {
      expect(tokenBridge).toContain(`"${event}"`);
    }
  });
});

describe('liveActivityCodegen closures', () => {
  test('registers every options-aware closure', () => {
    for (const closure of [
      'startWithOptions:',
      'updateWithOptions:',
      'endWithOptions:',
      'pushToken:',
      'observe:',
    ]) {
      expect(tokenBridge).toContain(closure);
    }
    expect(tokenBridge).toContain('alertConfiguration: alert');
    expect(tokenBridge).toContain('DeliveryAttributesDismissalPolicy(options)');
  });

  test('plain end keeps the immediate dismissal it always had', () => {
    expect(plainBridge).toContain(
      'await activity.end(nil, dismissalPolicy: .immediate)'
    );
  });
});

describe('liveActivityCodegen update guard', () => {
  test('update returns false for a dismissed or ended activity', () => {
    expect(plainBridge).toContain(
      'activity.activityState == .active || activity.activityState == .stale'
    );
    expect(plainBridge).toMatch(
      /update: \{ activityId, contentStateJson in\n.*\n\s*guard let activity = TimerAttributesVisibleActivity\(activityId\)/
    );
    expect(plainBridge).toMatch(
      /updateWithOptions: \{ activityId, contentStateJson, optionsJson in\n.*\n\s*guard let activity = TimerAttributesVisibleActivity\(activityId\)/
    );
  });
});
