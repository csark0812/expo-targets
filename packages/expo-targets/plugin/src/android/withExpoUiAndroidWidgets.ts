import type { ConfigPlugin } from '@expo/config-plugins';
import type { AndroidWidgetProviderConfig, TargetConfig } from '../config';

/** Shape expo-widgets' Android config plugin reads (`WidgetConfig`, Android half). */
export type ExpoWidgetsAndroidWidget = {
  name: string;
  displayName: string;
  description: string;
  ios: null;
  android: {
    minWidth?: number;
    minHeight?: number;
    targetCellWidth?: number;
    targetCellHeight?: number;
    resizeMode?: 'none' | 'horizontal' | 'vertical' | 'both';
    initialLayout?: string;
  };
};

type WithAndroidWidgets = ConfigPlugin<{
  widgets: ExpoWidgetsAndroidWidget[];
  enablePushNotifications?: boolean;
}>;

/**
 * True when an expo-ui widget renders on Android through expo-widgets' own
 * Hermes runtime (`android.widgetType: "expo-ui"`), instead of a Glance or
 * RemoteViews provider that expo-targets generates.
 */
export function isExpoUiAndroidWidget(
  config: Pick<TargetConfig, 'type' | 'platforms' | 'entry' | 'android'>
): boolean {
  return (
    config.type === 'widget' &&
    Boolean(config.platforms?.includes('android')) &&
    Boolean(config.entry) &&
    config.android?.widgetType === 'expo-ui'
  );
}

function dp(value: string | undefined): number | undefined {
  if (value === undefined) {
    return;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function resizeMode(
  value: string | undefined
): ExpoWidgetsAndroidWidget['android']['resizeMode'] {
  if (!value) {
    return;
  }
  const parts = new Set(value.split('|').map((part) => part.trim()));
  if (parts.has('none')) {
    return 'none';
  }
  if (parts.has('horizontal') && parts.has('vertical')) {
    return 'both';
  }
  if (parts.has('horizontal')) {
    return 'horizontal';
  }
  if (parts.has('vertical')) {
    return 'vertical';
  }
}

function dropUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined)
  ) as T;
}

/**
 * Android widget names for one target: `android.providers[].name`, else the
 * iOS `kinds` names, else the target name. These are the names the entry
 * passes to `createTarget(name, Layout)` / `.widget(name, Layout)`.
 */
function androidWidgetRows(config: TargetConfig): {
  name: string;
  row?: AndroidWidgetProviderConfig;
  ios?: { displayName?: string; description?: string };
}[] {
  const providers = (config.android?.providers ?? []).filter((p) => p.name);
  if (providers.length > 0) {
    return providers.map((row) => ({ name: row.name, row }));
  }
  const kinds = (config.ios?.kinds ?? []).filter((kind) => kind.name);
  if (kinds.length > 0) {
    return kinds.map((kind) => ({ name: kind.name, ios: kind }));
  }
  return [{ name: config.name }];
}

export function toExpoWidgetsAndroidWidgets(
  config: TargetConfig
): ExpoWidgetsAndroidWidget[] {
  const android = config.android ?? {};
  return androidWidgetRows(config).map(({ name, row, ios }) => {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
      throw new Error(
        `[expo-targets] Android expo-ui widget "${name}" (target ${config.name}) ` +
          'must be a Kotlin identifier: letters, digits and underscores.'
      );
    }
    return {
      name,
      displayName:
        row?.displayName ??
        ios?.displayName ??
        config.displayName ??
        config.name,
      description:
        row?.description ?? android.description ?? ios?.description ?? '',
      ios: null,
      android: dropUndefined({
        minWidth: dp(row?.minWidth ?? android.minWidth),
        minHeight: dp(row?.minHeight ?? android.minHeight),
        targetCellWidth: row?.targetCellWidth ?? android.targetCellWidth,
        targetCellHeight: row?.targetCellHeight ?? android.targetCellHeight,
        resizeMode: resizeMode(row?.resizeMode ?? android.resizeMode),
      }),
    };
  });
}

function loadWithAndroidWidgets(): WithAndroidWidgets {
  try {
    const mod = require('expo-widgets/plugin/build/android/withAndroidWidgets');
    return (mod.default ?? mod) as WithAndroidWidgets;
  } catch (error) {
    throw new Error(
      '[expo-targets] android.widgetType "expo-ui" needs expo-widgets 58 or newer ' +
        `installed in the app. Underlying error: ${error}`
    );
  }
}

/**
 * Hands every `android.widgetType: "expo-ui"` widget to expo-widgets' Android
 * plugin in one call (it rewrites one shared strings file and layout registry,
 * so it must see all widgets together). expo-targets emits no Glance provider
 * for these targets: one generator per widget (AGENTS.md).
 */
export const withExpoUiAndroidWidgets: ConfigPlugin<{
  targets: TargetConfig[];
}> = (config, { targets }) => {
  const widgets = targets
    .filter(isExpoUiAndroidWidget)
    .flatMap(toExpoWidgetsAndroidWidgets);
  if (widgets.length === 0) {
    return config;
  }
  const seen = new Set<string>();
  for (const widget of widgets) {
    if (seen.has(widget.name)) {
      throw new Error(
        `[expo-targets] Two Android expo-ui widgets are named "${widget.name}". ` +
          'Names must be unique across targets.'
      );
    }
    seen.add(widget.name);
  }
  return loadWithAndroidWidgets()(config, { widgets });
};
