import { expect, test } from 'bun:test';

import { appGroupFromTargets } from './appGroup';

test('first target group is the app group', () => {
  expect(
    appGroupFromTargets([
      { name: 'Stickers' },
      { name: 'Share', appGroup: 'group.com.example.app' },
    ])
  ).toBe('group.com.example.app');
});

test('host group wins over a target with its own group', () => {
  expect(
    appGroupFromTargets([
      { name: 'A', appGroup: 'group.other', hostAppGroup: 'group.app' },
    ])
  ).toBe('group.app');
});

test('throws a clear error when no target has a group', () => {
  expect(() => appGroupFromTargets([{ name: 'Stickers' }])).toThrow(
    /No App Group found/
  );
});
