import { describe, expect, test } from 'bun:test';

import {
  bundleIdentifierSegmentForName,
  companionBundleIdInputs,
  resolveTargetBundleIdentifier,
  resolveTargetBundleIdentifiers,
} from './bundleIds';

const APP = 'com.acme.app';

describe('resolveTargetBundleIdentifier', () => {
  test('explicit id wins', () => {
    expect(
      resolveTargetBundleIdentifier({
        mainBundleIdentifier: APP,
        type: 'share',
        name: 'Share',
        bundleIdentifier: 'com.other.share',
      })
    ).toBe('com.other.share');
  });

  test('leading dot is relative to the app id', () => {
    expect(
      resolveTargetBundleIdentifier({
        mainBundleIdentifier: APP,
        type: 'widget',
        name: 'Weather',
        bundleIdentifier: '.weather',
      })
    ).toBe('com.acme.app.weather');
  });

  test('single target of a type keeps <app>.<type>', () => {
    expect(
      resolveTargetBundleIdentifier({
        mainBundleIdentifier: APP,
        type: 'widget',
        name: 'HelloWidget',
      })
    ).toBe('com.acme.app.widget');
  });

  test('name segment strips unsafe characters', () => {
    expect(bundleIdentifierSegmentForName('Hello Expo_UI-2')).toBe(
      'helloexpoui-2'
    );
  });
});

describe('resolveTargetBundleIdentifiers', () => {
  test('one target per type is unchanged from the historic default', () => {
    expect(
      resolveTargetBundleIdentifiers(APP, [
        { type: 'share', name: 'Share' },
        { type: 'widget', name: 'Weather' },
      ])
    ).toEqual(['com.acme.app.share', 'com.acme.app.widget']);
  });

  test('same-type defaults fail instead of renaming a shipped target', () => {
    expect(() =>
      resolveTargetBundleIdentifiers(APP, [
        { type: 'widget', name: 'Weather' },
        { type: 'widget', name: 'Calendar' },
      ])
    ).toThrow(
      /2 widget targets would all get "com\.acme\.app\.widget"[\s\S]*Calendar \(widget\): set ios\.bundleIdentifier to "\.calendar"/
    );
  });

  test('suggestion falls back when the name has no id-safe characters', () => {
    expect(() =>
      resolveTargetBundleIdentifiers(APP, [
        { type: 'widget', name: 'Weather' },
        { type: 'widget', name: '天気' },
      ])
    ).toThrow(/"\.widget2"/);
  });

  test('one explicit sibling leaves the other on <app>.<type>', () => {
    expect(
      resolveTargetBundleIdentifiers(APP, [
        { type: 'widget', name: 'Weather', bundleIdentifier: `${APP}.wx` },
        { type: 'widget', name: 'Calendar' },
      ])
    ).toEqual(['com.acme.app.wx', 'com.acme.app.widget']);
  });

  test('throws on duplicates and names both targets', () => {
    expect(() =>
      resolveTargetBundleIdentifiers(APP, [
        { type: 'widget', name: 'Weather', source: 'targets/a' },
        { type: 'share', name: 'Share', bundleIdentifier: `${APP}.widget` },
      ])
    ).toThrow(
      /Duplicate iOS bundle identifier "com\.acme\.app\.widget".*Weather.*Share/
    );
  });
});

describe('companion UI targets', () => {
  test('intent with ui implies an intent-ui input named <Target>UI', () => {
    expect(
      companionBundleIdInputs(
        { type: 'intent', ios: { intents: { ui: true } } },
        'Siri'
      )
    ).toEqual([
      {
        type: 'intent-ui',
        name: 'SiriUI',
        bundleIdentifier: undefined,
        source: undefined,
        idField: 'ios.intents.ui.bundleIdentifier',
      },
    ]);
  });

  test('wallet ui object carries its name and explicit id', () => {
    expect(
      companionBundleIdInputs(
        {
          type: 'wallet',
          ios: {
            wallet: { ui: { name: 'PayUI', bundleIdentifier: '.payui' } },
          },
        },
        'Pay'
      )[0]
    ).toMatchObject({
      type: 'wallet-ui',
      name: 'PayUI',
      bundleIdentifier: '.payui',
    });
  });

  test('no ui, no companion', () => {
    expect(
      companionBundleIdInputs({ type: 'intent', ios: {} }, 'Siri')
    ).toEqual([]);
    expect(companionBundleIdInputs({ type: 'share' }, 'Share')).toEqual([]);
  });
});

describe('companion UI targets in the duplicate check', () => {
  test('two intent targets with ui fail on their companions and name the key', () => {
    const targets = [
      { type: 'intent' as const, name: 'A', bundleIdentifier: `${APP}.a` },
      { type: 'intent' as const, name: 'B', bundleIdentifier: `${APP}.b` },
    ];
    const companions = targets.flatMap((t) =>
      companionBundleIdInputs(
        { type: t.type, ios: { intents: { ui: true } } },
        t.name
      )
    );
    expect(() =>
      resolveTargetBundleIdentifiers(APP, [...targets, ...companions])
    ).toThrow(
      /2 intent-ui targets[\s\S]*BUI \(intent-ui\): set ios\.intents\.ui\.bundleIdentifier to "\.bui"/
    );
  });
});
