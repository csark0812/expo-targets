import type { EventSubscription } from 'expo';
// Namespace import: test mocks of react-native often omit AppState.
import * as ReactNative from 'react-native';
import type { TargetConfig } from '../../../plugin/src/config';
import { AppGroupStorage } from '../storage';

/** App Group keys the generated `ExpoTargetsWidgetPushHandler` writes. */
const TOKEN_KEY = '__widgetPushToken';
const WIDGETS_KEY = '__widgetPushWidgets';

export type WidgetPushWidget = {
  /** Widget kind (the Swift struct name). */
  kind: string;
  /** WidgetKit family, e.g. `systemSmall`. */
  family: string;
};

export type WidgetPushInfo = {
  /** Hex APNs token. Send pushes with `apns-push-type: widgets`. */
  token: string;
  /** Widgets the person has installed, as of the last token change. */
  widgets: WidgetPushWidget[];
};

function storageFor(config: TargetConfig): AppGroupStorage | null {
  if (
    ReactNative.Platform.OS !== 'ios' ||
    config.type !== 'widget' ||
    config.ios?.widgetPush !== true ||
    !config.appGroup
  ) {
    return null;
  }
  return new AppGroupStorage(config.appGroup, config.name);
}

function parseWidgets(raw: unknown): WidgetPushWidget[] {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(
    (row): row is WidgetPushWidget =>
      Boolean(row) &&
      typeof row.kind === 'string' &&
      typeof row.family === 'string'
  );
}

/**
 * Token and installed widgets for a target with `ios.widgetPush`, or null
 * (Android, iOS before 26, not issued yet, or widgetPush off).
 */
export function getWidgetPushInfo(config: TargetConfig): WidgetPushInfo | null {
  const storage = storageFor(config);
  if (!storage) {
    return null;
  }
  const token = storage.get<unknown>(TOKEN_KEY);
  if (typeof token !== 'string' || token.length === 0) {
    return null;
  }
  return { token, widgets: parseWidgets(storage.get<unknown>(WIDGETS_KEY)) };
}

/**
 * WidgetKit hands the token to the widget extension, not the app, so the app
 * sees it in the App Group. The listener fires now when a token exists, then
 * whenever the app comes to the foreground with a different token.
 */
export function addWidgetPushTokenListener(
  config: TargetConfig,
  listener: (info: WidgetPushInfo) => void
): EventSubscription {
  if (!storageFor(config)) {
    return { remove: () => {} };
  }
  let last: string | null = null;
  const check = () => {
    const info = getWidgetPushInfo(config);
    if (!info) {
      return;
    }
    const key = `${info.token}|${JSON.stringify(info.widgets)}`;
    if (key !== last) {
      last = key;
      listener(info);
    }
  };
  check();
  const sub = ReactNative.AppState?.addEventListener('change', (state) => {
    if (state === 'active') {
      check();
    }
  });
  return { remove: () => sub?.remove() };
}
