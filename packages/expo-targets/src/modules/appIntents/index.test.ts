import { beforeEach, describe, expect, mock, test } from 'bun:test';

let listener: ((event: unknown) => void) | null = null;
const registerHandler = mock(async (_name: string) => {});
const unregisterHandler = mock(async (_name: string) => {});
const resolve = mock(async (..._args: (string | null)[]) => {});
const getPending = mock(async () =>
  JSON.stringify([{ id: 'p1', name: 'Greet', params: '{"who":"Ada"}', at: 1 }])
);
const clearPending = mock(async (_ids: string[] | null) => {});
const setEntities = mock(async (_kind: string, _json: string) => {});
const getEntities = mock(
  async (_kind: string) => '[{"id":"1","title":"Soup"}]'
);

let focusJson: string | null = null;

const fakeNative = {
  getFocusFilter: () => focusJson,
  registerHandler,
  unregisterHandler,
  resolve,
  getPending,
  clearPending,
  setEntities,
  getEntities,
  addListener: (_name: string, fn: (event: unknown) => void) => {
    listener = fn;
    return { remove: () => {} };
  },
};

mock.module('expo', () => ({
  requireOptionalNativeModule: () => null,
}));

mock.module('react', () => ({
  useEffect: (fn: () => void) => {
    fn();
  },
  useRef: (v: unknown) => ({ current: v }),
}));

const { AppIntents, useAppSearch, useFocusFilter, __resetAppIntentsForTests } =
  await import('./index');

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('AppIntents', () => {
  beforeEach(() => {
    __resetAppIntentsForTests(fakeNative);
    listener = null;
    registerHandler.mockClear();
    unregisterHandler.mockClear();
    resolve.mockClear();
  });

  test('registers a handler and resolves with its result', async () => {
    AppIntents.setHandler('Greet', ({ who }) => ({
      dialog: `Hi ${who}`,
      value: 'ok',
    }));
    expect(registerHandler).toHaveBeenCalledWith('Greet');
    listener?.({ callId: 'c1', name: 'Greet', params: '{"who":"Ada"}' });
    await flush();
    expect(resolve).toHaveBeenCalledWith('c1', 'Hi Ada', 'ok', null);
  });

  test('handler errors become intent failures', async () => {
    AppIntents.setHandler('Fail', async () => {
      throw new Error('nope');
    });
    listener?.({ callId: 'c2', name: 'Fail', params: '{}' });
    await flush();
    expect(resolve).toHaveBeenCalledWith('c2', null, null, 'nope');
  });

  test('a handler returning nothing resolves empty', async () => {
    AppIntents.setHandler('Quiet', () => {});
    listener?.({ callId: 'c3', name: 'Quiet', params: 'not json' });
    await flush();
    expect(resolve).toHaveBeenCalledWith('c3', null, null, null);
  });

  test('unsubscribe unregisters only its own handler', () => {
    const off = AppIntents.setHandler('Greet', () => {});
    AppIntents.setHandler('Greet', () => {});
    off();
    expect(unregisterHandler).not.toHaveBeenCalled();
  });

  test('pending calls are parsed', async () => {
    expect(await AppIntents.getPending()).toEqual([
      { id: 'p1', name: 'Greet', params: { who: 'Ada' }, at: 1 },
    ]);
    await AppIntents.clearPending(['p1']);
    expect(clearPending).toHaveBeenCalledWith(['p1']);
  });
});

describe('AppIntents entities', () => {
  beforeEach(() => __resetAppIntentsForTests(fakeNative));

  test('entities are validated and stored as JSON', async () => {
    await AppIntents.setEntities('Dish', [{ id: '1', title: 'Soup' }]);
    expect(setEntities).toHaveBeenCalledWith(
      'Dish',
      '[{"id":"1","title":"Soup"}]'
    );
    expect(await AppIntents.getEntities('Dish')).toEqual([
      { id: '1', title: 'Soup' },
    ]);
    expect(
      AppIntents.setEntities('Dish', [
        { id: '1', title: 'A' },
        { id: '1', title: 'B' },
      ])
    ).rejects.toThrow('duplicate entity id "1"');
    expect(
      AppIntents.setEntities('Dish', [{ id: '', title: 'A' }])
    ).rejects.toThrow('needs an id and a title');
  });
});

describe('Focus filter', () => {
  beforeEach(() => {
    __resetAppIntentsForTests(fakeNative);
    listener = null;
    focusJson = null;
  });

  test('reads null before any Focus applied the filter', () => {
    expect(AppIntents.getFocusFilter()).toBeNull();
  });

  test('useFocusFilter gets current values, then changes', () => {
    focusJson = '{"project":"work"}';
    const seen: unknown[] = [];
    useFocusFilter((params) => seen.push(params));
    listener?.({ params: '{"project":"home"}' });
    expect(seen).toEqual([{ project: 'work' }, { project: 'home' }]);
  });
});

describe('useAppSearch', () => {
  test('passes the search term to the handler', async () => {
    __resetAppIntentsForTests(fakeNative);
    const terms: string[] = [];
    useAppSearch((term) => terms.push(term));
    expect(registerHandler).toHaveBeenCalledWith('ExpoTargetsAppSearch');
    listener?.({
      callId: 's1',
      name: 'ExpoTargetsAppSearch',
      params: '{"term":"soup"}',
    });
    await flush();
    expect(terms).toEqual(['soup']);
  });
});
