import { describe, expect, mock, test } from 'bun:test';
import type { TargetConfig } from '../config';

const withAndroidWidgets = mock((config: object, props: object) => ({
  ...config,
  delegated: props,
}));
mock.module('expo-widgets/plugin/build/android/withAndroidWidgets', () => ({
  default: withAndroidWidgets,
}));

const {
  isExpoUiAndroidWidget,
  toExpoWidgetsAndroidWidgets,
  withExpoUiAndroidWidgets,
} = await import('./withExpoUiAndroidWidgets');

const compose: TargetConfig = {
  type: 'widget',
  name: 'HelloCompose',
  displayName: 'Hello Compose',
  platforms: ['android'],
  entry: './targets/hello-compose/index.tsx',
  android: {
    widgetType: 'expo-ui',
    description: 'desc',
    minWidth: '180dp',
    minHeight: '110dp',
    resizeMode: 'horizontal|vertical',
  },
} as TargetConfig;

describe('isExpoUiAndroidWidget', () => {
  test('needs widget type, android platform, entry and widgetType expo-ui', () => {
    expect(isExpoUiAndroidWidget(compose)).toBe(true);
    expect(isExpoUiAndroidWidget({ ...compose, entry: undefined })).toBe(false);
    expect(
      isExpoUiAndroidWidget({ ...compose, android: { widgetType: 'glance' } })
    ).toBe(false);
    expect(isExpoUiAndroidWidget({ ...compose, platforms: ['ios'] })).toBe(
      false
    );
  });
});

describe('toExpoWidgetsAndroidWidgets', () => {
  test('maps scalar android fields to expo-widgets numbers and resizeMode', () => {
    expect(toExpoWidgetsAndroidWidgets(compose)).toEqual([
      {
        name: 'HelloCompose',
        displayName: 'Hello Compose',
        description: 'desc',
        ios: null,
        android: { minWidth: 180, minHeight: 110, resizeMode: 'both' },
      },
    ]);
  });

  test('uses iOS kinds as widget names when no providers are listed', () => {
    const rows = toExpoWidgetsAndroidWidgets({
      ...compose,
      ios: { kinds: [{ name: 'A', displayName: 'Kind A' }, { name: 'B' }] },
      android: { widgetType: 'expo-ui', resizeMode: 'none' },
    } as TargetConfig);
    expect(rows.map((row) => [row.name, row.displayName])).toEqual([
      ['A', 'Kind A'],
      ['B', 'Hello Compose'],
    ]);
    expect(rows[0]?.android.resizeMode).toBe('none');
  });

  test('provider rows win and must be Kotlin identifiers', () => {
    expect(
      toExpoWidgetsAndroidWidgets({
        ...compose,
        android: {
          widgetType: 'expo-ui',
          providers: [{ name: 'Big', targetCellWidth: 4, minWidth: '250dp' }],
        },
      } as TargetConfig)[0]?.android
    ).toEqual({ minWidth: 250, targetCellWidth: 4 });
    expect(() =>
      toExpoWidgetsAndroidWidgets({ ...compose, name: 'hello-compose' })
    ).toThrow(/Kotlin identifier/);
  });
});

describe('withExpoUiAndroidWidgets', () => {
  test('delegates all expo-ui widgets in one call and skips the rest', () => {
    const glance = { ...compose, name: 'G', android: { widgetType: 'glance' } };
    const out = withExpoUiAndroidWidgets({ name: 'app' } as never, {
      targets: [compose, glance as TargetConfig],
    }) as unknown as { delegated: { widgets: { name: string }[] } };
    expect(withAndroidWidgets).toHaveBeenCalledTimes(1);
    expect(out.delegated.widgets.map((w) => w.name)).toEqual(['HelloCompose']);
  });

  test('no expo-ui widgets leaves the config untouched', () => {
    withAndroidWidgets.mockClear();
    const config = { name: 'app' } as never;
    expect(withExpoUiAndroidWidgets(config, { targets: [] })).toBe(config);
    expect(withAndroidWidgets).not.toHaveBeenCalled();
  });

  test('duplicate names across targets throw', () => {
    expect(() =>
      withExpoUiAndroidWidgets({ name: 'app' } as never, {
        targets: [compose, { ...compose }],
      })
    ).toThrow(/Two Android expo-ui widgets/);
  });
});
