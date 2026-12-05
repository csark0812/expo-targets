import { beforeEach, describe, expect, mock, test } from 'bun:test';
import type { TargetConfig } from '../../../plugin/src/config';

const trickWidget: TargetConfig = {
  type: 'widget',
  name: 'TrickWidget',
  platforms: ['ios'],
  appGroup: 'group.test.trick',
  ios: {
    liveActivity: {
      attributesName: 'TrickActivityAttributes',
      contentState: { status: 'string' },
    },
  },
};

const nativeStart = mock(async () => 'act-99');
const nativeStartWithOptions = mock(async () => 'act-opts');
const nativeUpdate = mock(async () => true);
const nativeUpdateWithOptions = mock(async () => true);
const nativeEnd = mock(async () => {});
const nativeEndWithOptions = mock(async () => {});
const nativeObserve = mock(async () => true);
const nativeObserveActions = mock(async () => true);
const listeners: Record<string, (event: unknown) => void> = {};
const nativeAddListener = mock(
  (name: string, listener: (event: unknown) => void) => {
    listeners[name] = listener;
    return { remove: mock() };
  }
);
const nativeEndAll = mock(async () => {});
const nativeEndAllForAttributes = mock(async () => {});

mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
}));

mock.module('expo', () => ({
  requireNativeModule: () => ({
    start: nativeStart,
    startWithOptions: nativeStartWithOptions,
    update: nativeUpdate,
    updateWithOptions: nativeUpdateWithOptions,
    end: nativeEnd,
    endWithOptions: nativeEndWithOptions,
    getPushToken: mock(async () => 'abcd'),
    observe: nativeObserve,
    observeActions: nativeObserveActions,
    getPendingActions: mock(async () => []),
    addListener: nativeAddListener,
    endAll: nativeEndAll,
    endAllForAttributes: nativeEndAllForAttributes,
    areActivitiesEnabled: mock(async () => true),
  }),
}));

mock.module('../targetsConfig', () => ({
  listTargets: () => [trickWidget],
}));

mock.module('../../liveActivityLayout', () => ({
  getExpoUiLiveActivityByAttributes: mock(),
  getExpoUiLiveActivityInstance: mock(),
  registerExpoUiLiveActivityAttributes: mock(),
}));

const liveActivityModule = await import('./index');
const {
  buildLiveActivityHandle,
  encodeOptions,
  createLiveActivity,
  endAllLiveActivities,
  LiveActivity,
} = liveActivityModule;

describe('liveActivity module start', () => {
  beforeEach(() => {
    nativeStart.mockClear();
    nativeEndAll.mockClear();
    nativeEndAllForAttributes.mockClear();
  });

  test('buildLiveActivityHandle starts via native bridge', async () => {
    const handle = buildLiveActivityHandle('TrickActivityAttributes');
    const id = await handle.start({
      attributes: { title: 'Trick' },
      contentState: { status: 'live' },
    });
    expect(id).toBe('act-99');
    expect(handle.attributesName).toBe('TrickActivityAttributes');
  });

  test('deprecated createLiveActivity matches buildLiveActivityHandle', async () => {
    const handle = createLiveActivity('TrickActivityAttributes');
    await handle.start({
      attributes: {},
      contentState: { status: 'x' },
    });
    expect(nativeStart).toHaveBeenCalled();
    expect(nativeEndAllForAttributes).toHaveBeenCalledWith(
      'TrickActivityAttributes'
    );
  });

  test('start default replaceExisting ends that attributesName only', async () => {
    const handle = buildLiveActivityHandle('TrickActivityAttributes');
    await handle.start({
      attributes: {},
      contentState: { status: 'x' },
    });
    expect(nativeEndAllForAttributes).toHaveBeenCalledWith(
      'TrickActivityAttributes'
    );
    expect(nativeEndAll).not.toHaveBeenCalled();
    expect(nativeStart).toHaveBeenCalled();
  });

  test('start replaceExisting false skips end', async () => {
    const handle = buildLiveActivityHandle('TrickActivityAttributes');
    await handle.start({
      attributes: {},
      contentState: { status: 'x' },
      replaceExisting: false,
    });
    expect(nativeEndAllForAttributes).not.toHaveBeenCalled();
    expect(nativeStart).toHaveBeenCalled();
  });
});

describe('liveActivity module endAll', () => {
  beforeEach(() => {
    nativeStart.mockClear();
    nativeEndAll.mockClear();
    nativeEndAllForAttributes.mockClear();
  });

  test('LiveActivity.endAll delegates to native module', async () => {
    await endAllLiveActivities();
    expect(nativeEndAll).toHaveBeenCalled();
    await LiveActivity.endAll();
    expect(nativeEndAll).toHaveBeenCalledTimes(2);
  });

  test('unknown attributesName throws with folder.liveActivity hint', () => {
    expect(() => buildLiveActivityHandle('MissingAttributes')).toThrow(
      /createTarget\('Folder'\)\.liveActivity/
    );
  });
});

describe('liveActivity start options', () => {
  test('start without extras keeps the plain native call', async () => {
    nativeStart.mockClear();
    nativeStartWithOptions.mockClear();
    const handle = buildLiveActivityHandle('TrickActivityAttributes');
    await handle.start({
      attributes: {},
      contentState: { status: 'x' },
      replaceExisting: false,
    });
    expect(nativeStart).toHaveBeenCalled();
    expect(nativeStartWithOptions).not.toHaveBeenCalled();
  });

  test('start with staleDate routes to startWithOptions in ms', async () => {
    const handle = buildLiveActivityHandle('TrickActivityAttributes');
    const id = await handle.start({
      attributes: {},
      contentState: { status: 'x' },
      replaceExisting: false,
      staleDate: new Date(5000),
      relevanceScore: 50,
    });
    expect(id).toBe('act-opts');
    const call = nativeStartWithOptions.mock.calls.at(
      -1
    ) as unknown as string[];
    expect(JSON.parse(call[3]!)).toEqual({
      staleDate: 5000,
      relevanceScore: 50,
    });
  });
});

describe('liveActivity update and end options', () => {
  test('update with alert routes to updateWithOptions', async () => {
    const handle = buildLiveActivityHandle('TrickActivityAttributes');
    await handle.update(
      'a1',
      { status: 'y' },
      { alert: { title: 'Hi', body: 'There' } }
    );
    const call = nativeUpdateWithOptions.mock.calls.at(
      -1
    ) as unknown as string[];
    expect(call[0]).toBe('a1');
    expect(JSON.parse(call[2]!)).toEqual({
      alert: { title: 'Hi', body: 'There' },
    });
  });

  test('end with final state and dismissal date', async () => {
    const handle = buildLiveActivityHandle('TrickActivityAttributes');
    await handle.end('a1', {
      contentState: { status: 'done' },
      dismissalPolicy: 9000,
    });
    const call = nativeEndWithOptions.mock.calls.at(-1) as unknown as string[];
    expect(JSON.parse(call[1]!)).toEqual({
      contentStateJson: JSON.stringify({ status: 'done' }),
      dismissalPolicy: 9000,
    });
    nativeEnd.mockClear();
    await handle.end('a2');
    expect(nativeEnd).toHaveBeenCalledWith('a2');
  });
});

describe('liveActivity push tokens', () => {
  test('encodeOptions returns null when nothing is set', () => {
    expect(encodeOptions({})).toBeNull();
    expect(encodeOptions({ dismissalPolicy: 'default' })).toBe(
      '{"dismissalPolicy":"default"}'
    );
  });

  test('push token listener observes and filters by attributesName', async () => {
    const handle = buildLiveActivityHandle('TrickActivityAttributes');
    expect(await handle.getPushToken('a1')).toBe('abcd');
    const seen: string[] = [];
    handle.addPushTokenListener((event) => seen.push(event.token));
    expect(nativeObserve).toHaveBeenCalledWith('TrickActivityAttributes');
    listeners.onPushToken?.({
      activityId: 'a1',
      attributesName: 'TrickActivityAttributes',
      token: 't1',
    });
    listeners.onPushToken?.({
      activityId: 'b1',
      attributesName: 'OtherAttributes',
      token: 't2',
    });
    expect(seen).toEqual(['t1']);
  });
});

describe('liveActivity Android Live Updates', () => {
  test('androidPayload is undefined on iOS', () => {
    const { androidPayload } = liveActivityModule;
    expect(androidPayload({ progress: 'pct' }, { chipText: 'x' }, 'ios')).toBe(
      undefined
    );
    expect(androidPayload(undefined, undefined, 'android')).toBe(undefined);
  });

  test('androidPayload sends mapping and values with countdown in ms', () => {
    const { androidPayload } = liveActivityModule;
    expect(
      androidPayload(
        { progress: 'pct', chipText: 'eta' },
        { countdownTo: new Date(7000), progress: 40 },
        'android'
      )
    ).toEqual({
      mapping: { progress: 'pct', chipText: 'eta' },
      values: { countdownTo: 7000, progress: 40 },
    });
  });

  test('encodeOptions carries android payload', () => {
    expect(
      JSON.parse(
        liveActivityModule.encodeOptions({
          android: { values: { chipText: '5m' } },
        })!
      )
    ).toEqual({ android: { values: { chipText: '5m' } } });
  });

  test('canPostLiveUpdates is false off Android', async () => {
    expect(await LiveActivity.canPostLiveUpdates()).toBe(false);
  });
});

describe('liveActivity scheduled start and actions', () => {
  test('startAt, style and alert route to startWithOptions', async () => {
    const handle = buildLiveActivityHandle('TrickActivityAttributes');
    await handle.start({
      attributes: {},
      contentState: { status: 'soon' },
      replaceExisting: false,
      startAt: new Date(60_000),
      style: 'transient',
      alert: { title: 'Kickoff', body: 'Game starts' },
    });
    const call = nativeStartWithOptions.mock.calls.at(
      -1
    ) as unknown as string[];
    expect(JSON.parse(call[3]!)).toEqual({
      startAt: 60_000,
      style: 'transient',
      alert: { title: 'Kickoff', body: 'Game starts' },
    });
  });

  test('action listener filters by attributesName and binds delivery', () => {
    const handle = buildLiveActivityHandle('TrickActivityAttributes');
    const seen: string[] = [];
    handle.addActionListener((event) => seen.push(event.action));
    expect(nativeObserveActions).toHaveBeenCalled();
    const base = { activityId: 'a1', params: {}, timestamp: 1 };
    listeners.onAction?.({
      ...base,
      action: 'pause',
      attributesName: 'TrickActivityAttributes',
    });
    listeners.onAction?.({ ...base, action: 'other', attributesName: 'X' });
    listeners.onAction?.({ ...base, action: 'any', attributesName: '' });
    expect(seen).toEqual(['pause', 'any']);
  });
});
