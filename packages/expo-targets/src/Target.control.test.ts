import { beforeEach, describe, expect, mock, test } from 'bun:test';
import type { TargetConfig } from '../plugin/src/config';

const setDataCalls: { name?: string; data: Record<string, unknown> }[] = [];
const refreshCalls: string[] = [];

const controlWidgets: TargetConfig = {
  type: 'widget',
  name: 'ControlWidgets',
  platforms: ['ios'],
  appGroup: 'group.test.controls',
  ios: {
    kinds: [{ name: 'HomeWidget' }, { name: 'LockWidget' }],
    controls: [
      {
        name: 'LogExpenseControl',
        title: 'Log expense',
        systemImageName: 'plus.circle',
        url: 'https://example.com/add',
      },
    ],
  },
};

mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
  AppRegistry: { registerComponent: mock() },
}));

mock.module('expo-modules-core', () => ({
  requireNativeModule: () => ({
    setInt: mock(),
    setString: mock(),
    remove: mock(),
    get: mock(),
    getAllData: mock(() => ({})),
    getAllKeys: mock(() => []),
    clearAll: mock(),
    refreshTarget: mock(),
    getTargetsConfig: mock(() => [controlWidgets]),
  }),
}));

mock.module('./modules/storage/index', () => ({
  AppGroupStorage: class {
    constructor(
      _appGroup: string,
      private readonly targetName?: string
    ) {}
    setData(data: Record<string, unknown>) {
      setDataCalls.push({ name: this.targetName, data });
    }
    getData() {
      return {};
    }
    refresh(name?: string) {
      refreshCalls.push(name ?? this.targetName ?? '');
    }
  },
}));

mock.module('./modules/targetsConfig', () => ({
  listTargets: () => [controlWidgets],
  findTargetsByType: mock(),
  resolveUniqueTarget: mock(),
  assertMatchesConfig: mock(),
}));

const { createTarget } = await import('./Target');

describe('createTarget().control()', () => {
  beforeEach(() => {
    setDataCalls.length = 0;
    refreshCalls.length = 0;
  });

  test('setData writes under the control name and reloads that kind', () => {
    const control = createTarget('ControlWidgets').control('LogExpenseControl');
    control.setData({ title: 'Coffee', systemImageName: 'cup.and.saucer' });
    expect(setDataCalls).toEqual([
      {
        name: 'LogExpenseControl',
        data: { title: 'Coffee', systemImageName: 'cup.and.saucer' },
      },
    ]);
    expect(refreshCalls).toEqual(['LogExpenseControl']);
  });

  test('refresh reloads only the control kind', () => {
    createTarget('ControlWidgets').control('LogExpenseControl').refresh();
    expect(refreshCalls).toEqual(['LogExpenseControl']);
  });

  test('unknown control names throw with the configured list', () => {
    expect(() => createTarget('ControlWidgets').control('Nope')).toThrow(
      /Unknown control "Nope".*LogExpenseControl/
    );
  });
});
