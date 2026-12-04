import { describe, expect, test } from 'bun:test';

import { decodeStoredValue, splitEntries } from './codec';

describe('storage codec', () => {
  test('splits values by type so native keeps them typed', () => {
    expect(
      splitEntries({
        ratio: 3.7,
        at: 1_733_000_000_000,
        on: true,
        label: '123',
        list: [1, 2],
        gone: null,
      })
    ).toEqual({
      numbers: { ratio: 3.7, at: 1_733_000_000_000 },
      bools: { on: true },
      strings: { label: '123', list: '[1,2]' },
      removed: ['gone'],
    });
  });

  test('only JSON objects/arrays are parsed back', () => {
    expect(decodeStoredValue('123')).toBe('123');
    expect(decodeStoredValue('true')).toBe('true');
    expect(decodeStoredValue('[1,2]')).toEqual([1, 2]);
    expect(decodeStoredValue('{"a":1}')).toEqual({ a: 1 });
    expect(decodeStoredValue('{not json')).toBe('{not json');
    expect(decodeStoredValue(5)).toBe(5);
  });
});
