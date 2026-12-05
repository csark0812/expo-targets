import { describe, expect, test } from 'bun:test';
import type { IntentConfig } from '../config';
import {
  activityClassName,
  resolveAndroidShortcuts,
  shortcutStringsXml,
  shortcutsXml,
} from './appIntentShortcuts';

const phrases = [{ phrases: ['Log water in app'], shortTitle: "Log 'water'" }];

const logWater: IntentConfig = {
  name: 'LogWater',
  title: 'Log water',
  parameters: [{ name: 'amount', type: 'int', default: 1 }],
  shortcuts: phrases,
};

describe('resolveAndroidShortcuts', () => {
  test('keeps intents whose parameters all have defaults', () => {
    const { shortcuts, skipped } = resolveAndroidShortcuts([
      logWater,
      { name: 'NoPhrases', title: 'No phrases' },
      {
        name: 'NeedsTag',
        title: 'Needs tag',
        parameters: [{ name: 'tag', type: 'string' }],
        shortcuts: phrases,
      },
      {
        name: 'Native',
        title: 'Native',
        perform: { swift: 'NativeHook' },
        shortcuts: phrases,
      },
    ]);
    expect(shortcuts).toEqual([
      {
        id: 'LogWater',
        label: "Log 'water'",
        longLabel: 'Log water',
        params: { amount: 1 },
      },
    ]);
    expect(skipped.map((s) => s.split(' ')[0])).toEqual(['NeedsTag', 'Native']);
  });

  test('stops at four shortcuts', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({
      ...logWater,
      name: `Log${i}`,
    }));
    const { shortcuts, skipped } = resolveAndroidShortcuts(many);
    expect(shortcuts).toHaveLength(4);
    expect(skipped).toEqual(['Log4 (more than 4)']);
  });
});

describe('shortcut resources', () => {
  const { shortcuts } = resolveAndroidShortcuts([logWater]);

  test('launches the main activity with the intent name and params', () => {
    const xml = shortcutsXml(shortcuts, {
      packageName: 'com.example',
      activityClass: 'com.example.MainActivity',
    });
    expect(xml).toContain('android:action="expo.modules.targets.APP_INTENT"');
    expect(xml).toContain('android:targetClass="com.example.MainActivity"');
    expect(xml).toContain('android:value="LogWater"');
    expect(xml).toContain('android:value="{&quot;amount&quot;:1}"');
    expect(xml).toContain(
      'android:shortcutShortLabel="@string/expo_targets_shortcut_LogWater_short"'
    );
  });

  test('labels are escaped string resources', () => {
    expect(shortcutStringsXml(shortcuts)).toContain(
      `<string name="expo_targets_shortcut_LogWater_short">Log \\'water\\'</string>`
    );
  });

  test('resolves the activity class', () => {
    expect(activityClassName('.MainActivity', 'com.ex')).toBe(
      'com.ex.MainActivity'
    );
    expect(activityClassName('MainActivity', 'com.ex')).toBe(
      'com.ex.MainActivity'
    );
    expect(activityClassName('a.b.Main', 'com.ex')).toBe('a.b.Main');
  });
});
