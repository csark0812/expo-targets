import { describe, expect, test } from 'bun:test';
import { appGroupFromTargets } from '../../../src/modules/storage/appGroup';
import { withAndroidHostAppGroup } from './appGroups';

describe('withAndroidHostAppGroup', () => {
  test('fills a missing host group from android.package', () => {
    const out = withAndroidHostAppGroup(
      [{ name: 'W', type: 'widget' }],
      'com.acme.app'
    );
    expect(out).toEqual([
      { name: 'W', type: 'widget', hostAppGroup: 'group.com.acme.app' },
    ]);
    // JS storage now resolves the same group the widget provider reads.
    expect(appGroupFromTargets(out)).toBe('group.com.acme.app');
  });

  test('keeps a recorded host group', () => {
    const entries = [{ name: 'W', hostAppGroup: 'group.custom' }];
    expect(withAndroidHostAppGroup(entries, 'com.acme.app')).toEqual(entries);
  });

  test('no package, no change', () => {
    const entries = [{ name: 'W' }];
    expect(withAndroidHostAppGroup(entries, undefined)).toBe(entries);
  });
});
