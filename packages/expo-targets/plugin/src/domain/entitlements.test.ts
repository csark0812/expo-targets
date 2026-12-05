import { describe, expect, test } from 'bun:test';

import { EXTENSION_TYPES } from './characteristics';
import { appClipDomains, resolveTargetEntitlements } from './entitlements';

const KEY = 'com.apple.security.application-groups';
const DOMAINS = 'com.apple.developer.associated-domains';
const host = {
  [KEY]: ['group.com.example.app'],
  [DOMAINS]: ['applinks:example.com', 'webcredentials:example.com'],
};

describe('resolveTargetEntitlements', () => {
  test('inherits host groups for types that share them', () => {
    expect(
      resolveTargetEntitlements({ type: 'share', mainEntitlements: host })[KEY]
    ).toEqual(['group.com.example.app']);
  });

  test('appGroup wins over host groups; [] means none', () => {
    expect(
      resolveTargetEntitlements({
        type: 'share',
        appGroup: 'group.other',
        mainEntitlements: host,
      })[KEY]
    ).toEqual(['group.other']);
    expect(
      resolveTargetEntitlements({
        type: 'share',
        configured: { [KEY]: [] },
        mainEntitlements: host,
      })
    ).not.toHaveProperty(KEY);
  });
});

describe('resolveTargetEntitlements per type', () => {
  test('App Clip gets parent id and appclips: domains on both paths', () => {
    for (const forEas of [false, true]) {
      const clip = resolveTargetEntitlements({
        type: 'clip',
        mainBundleIdentifier: 'com.example.app',
        mainEntitlements: host,
        forEas,
      });
      expect(clip[DOMAINS]).toEqual(['appclips:example.com']);
      expect(
        clip['com.apple.developer.parent-application-identifiers']
      ).toEqual(['$(AppIdentifierPrefix)com.example.app']);
      expect(clip).not.toHaveProperty(KEY);
    }
  });

  test('App Clip keeps its own associated domains', () => {
    const clip = resolveTargetEntitlements({
      type: 'clip',
      configured: { [DOMAINS]: ['appclips:clip.example.com'] },
      mainBundleIdentifier: 'com.example.app',
      mainEntitlements: host,
    });
    expect(clip[DOMAINS]).toEqual(['appclips:clip.example.com']);
  });

  test('payment pass provisioning is written for Xcode but never sent to EAS', () => {
    const key = 'com.apple.developer.payment-pass-provisioning';
    expect(resolveTargetEntitlements({ type: 'wallet' })[key]).toBe(true);
    expect(
      resolveTargetEntitlements({ type: 'wallet', forEas: true })
    ).not.toHaveProperty(key);
  });
});

describe('resolveTargetEntitlements EAS parity', () => {
  test.each(EXTENSION_TYPES)(
    '%s: EAS entitlements are a subset of Xcode entitlements',
    (type) => {
      const args = {
        type,
        mainBundleIdentifier: 'com.example.app',
        mainEntitlements: host,
        appGroup: undefined,
      };
      const xcode = resolveTargetEntitlements(args);
      const eas = resolveTargetEntitlements({ ...args, forEas: true });
      for (const [k, v] of Object.entries(eas)) {
        expect(xcode[k]).toEqual(v);
      }
    }
  );
});

test('appClipDomains rewrites only applinks', () => {
  expect(appClipDomains(host[DOMAINS])).toEqual(['appclips:example.com']);
  expect(appClipDomains(undefined)).toEqual([]);
});

describe('resolveTargetEntitlements keychain sharing', () => {
  const KEYCHAIN = 'keychain-access-groups';

  test('is off by default', () => {
    expect(
      resolveTargetEntitlements({
        type: 'share',
        mainBundleIdentifier: 'com.example.app',
        mainEntitlements: { [KEYCHAIN]: ['$(AppIdentifierPrefix)shared'] },
      })
    ).not.toHaveProperty(KEYCHAIN);
  });

  test('copies host groups, else joins the host app id group', () => {
    expect(
      resolveTargetEntitlements({
        type: 'share',
        keychainSharing: true,
        mainBundleIdentifier: 'com.example.app',
        mainEntitlements: { [KEYCHAIN]: ['$(AppIdentifierPrefix)shared'] },
      })[KEYCHAIN]
    ).toEqual(['$(AppIdentifierPrefix)shared']);
    expect(
      resolveTargetEntitlements({
        type: 'widget',
        keychainSharing: true,
        mainBundleIdentifier: 'com.example.app',
        forEas: true,
      })[KEYCHAIN]
    ).toEqual(['$(AppIdentifierPrefix)com.example.app']);
  });

  test('an explicit keychain-access-groups entry wins', () => {
    expect(
      resolveTargetEntitlements({
        type: 'share',
        keychainSharing: true,
        configured: { [KEYCHAIN]: ['$(AppIdentifierPrefix)mine'] },
        mainBundleIdentifier: 'com.example.app',
      })[KEYCHAIN]
    ).toEqual(['$(AppIdentifierPrefix)mine']);
  });
});
