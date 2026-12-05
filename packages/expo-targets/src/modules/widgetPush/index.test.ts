import { describe, expect, mock, test } from 'bun:test';
import type { TargetConfig } from '../../../plugin/src/config';

const store: Record<string, unknown> = {};
const appStateListeners: ((state: string) => void)[] = [];

mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: {
    addEventListener: (_: string, fn: (state: string) => void) => {
      appStateListeners.push(fn);
      return { remove: () => appStateListeners.splice(0) };
    },
  },
}));

mock.module('../storage', () => ({
  AppGroupStorage: class {
    constructor(
      readonly group: string,
      readonly name: string
    ) {}
    get(key: string) {
      return store[`${this.name}:${key}`] ?? null;
    }
  },
}));

const { addWidgetPushTokenListener, getWidgetPushInfo } = await import(
  './index'
);

const widget: TargetConfig = {
  type: 'widget',
  name: 'HelloWidget',
  platforms: ['ios'],
  appGroup: 'group.test',
  ios: { widgetPush: true },
};

describe('widget push token', () => {
  test('null until the extension stores a token, and when widgetPush is off', () => {
    expect(getWidgetPushInfo(widget)).toBeNull();
    store['HelloWidget:__widgetPushToken'] = 'abcd';
    store['HelloWidget:__widgetPushWidgets'] =
      '[{"kind":"HelloWidget","family":"systemSmall"}]';
    expect(getWidgetPushInfo(widget)).toEqual({
      token: 'abcd',
      widgets: [{ kind: 'HelloWidget', family: 'systemSmall' }],
    });
    expect(getWidgetPushInfo({ ...widget, ios: {} })).toBeNull();
  });

  test('listener fires now and on foreground when the token changes', () => {
    store['HelloWidget:__widgetPushToken'] = 't1';
    const seen: string[] = [];
    const sub = addWidgetPushTokenListener(widget, (info) =>
      seen.push(info.token)
    );
    expect(seen).toEqual(['t1']);
    // Another file's react-native mock may win (no AppState); only assert
    // the foreground path when ours is the one loaded.
    if (appStateListeners.length > 0) {
      appStateListeners[0]?.('active');
      store['HelloWidget:__widgetPushToken'] = 't2';
      appStateListeners[0]?.('active');
      expect(seen).toEqual(['t1', 't2']);
    }
    sub.remove();
  });
});
