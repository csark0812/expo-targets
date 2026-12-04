import { describe, expect, mock, test } from 'bun:test';

const store = new Map<string, unknown>();
const setMany = mock(
  (
    strings: Record<string, string>,
    numbers: Record<string, number>,
    bools: Record<string, boolean>
  ) => {
    for (const [k, v] of Object.entries({ ...strings, ...numbers, ...bools })) {
      store.set(k, v);
    }
  }
);

mock.module('expo-modules-core', () => ({
  requireNativeModule: () => ({
    setMany,
    setInt: mock(),
    setString: mock(),
    remove: (key: string) => store.delete(key),
    get: (key: string) => {
      const v = store.get(key);
      return v === undefined ? null : String(v);
    },
    getValue: (key: string) => store.get(key) ?? null,
    getAllData: () => Object.fromEntries(store),
    getAllKeys: () => [...store.keys()],
    clearAll: () => store.clear(),
    refreshTarget: mock(),
    getTargetsConfig: () => null,
  }),
}));

const { AppGroupStorage } = await import('./index');

describe('AppGroupStorage', () => {
  test('setData is one native call that keeps value types', () => {
    const storage = new AppGroupStorage('group.test');
    storage.setData({
      ratio: 3.7,
      at: 1_733_000_000_000,
      on: true,
      label: '123',
      list: [1, 2],
    });
    expect(setMany).toHaveBeenCalledTimes(1);
    expect(storage.get('ratio')).toBe(3.7);
    expect(storage.get('at')).toBe(1_733_000_000_000);
    expect(storage.get('on')).toBe(true);
    // Plain strings are not JSON-parsed back into numbers.
    expect(storage.get('label')).toBe('123');
    expect(storage.get('list')).toEqual([1, 2]);
    expect(storage.getData()).toMatchObject({ label: '123', list: [1, 2] });
  });

  test('null removes the key', () => {
    const storage = new AppGroupStorage('group.test');
    storage.set('gone', 'x');
    storage.set('gone', null);
    expect(storage.get('gone')).toBeNull();
  });
});
