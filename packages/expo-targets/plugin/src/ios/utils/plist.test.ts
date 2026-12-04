import { describe, expect, test } from 'bun:test';
import { shouldUseAppGroups } from './plist';

describe('shouldUseAppGroups', () => {
  test('share, widget, messages, action, and bg-download default to true', () => {
    expect(shouldUseAppGroups('share')).toBe(true);
    expect(shouldUseAppGroups('clip')).toBe(false);
    expect(shouldUseAppGroups('widget')).toBe(true);
    expect(shouldUseAppGroups('messages')).toBe(true);
    expect(shouldUseAppGroups('action')).toBe(true);
    expect(shouldUseAppGroups('bg-download')).toBe(true);
  });

  test('stickers default to false', () => {
    expect(shouldUseAppGroups('stickers')).toBe(false);
  });
});
