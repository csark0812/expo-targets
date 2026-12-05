// biome-ignore-all lint/suspicious/noTemplateCurlyInString: phrase and dialog tokens are literal
import { describe, expect, test } from 'bun:test';
import type { IntentConfig } from '../../config';
import {
  generateFocusFilterSwift,
  generateIntentSwift,
  mainAppSwiftFiles,
  shortcutEntriesForIntents,
  templatePhrase,
  validateFocusFilter,
  validateIntents,
} from './intentsCodegen';

const reorder: IntentConfig = {
  name: 'ReorderDish',
  title: 'Reorder a dish',
  dialog: 'Ordered ${quantity}',
  parameters: [
    {
      name: 'size',
      type: 'enum',
      options: [
        { value: 'small', title: 'Small' },
        { value: 'large', title: 'Large "XL"' },
      ],
      default: 'small',
    },
    { name: 'quantity', type: 'int', default: 1 },
    { name: 'note', type: 'string', optional: true },
    { name: 'when', type: 'date' },
    { name: 'price', type: 'double', default: 2 },
  ],
  shortcuts: [
    {
      phrases: ['Reorder ${size} in ${applicationName}'],
      symbol: 'fork.knife',
    },
  ],
};

describe('generateIntentSwift', () => {
  const swift = generateIntentSwift(reorder);

  test('declares typed parameters, enum and defaults', () => {
    expect(swift).toContain('enum ReorderDishSizeOption: String, AppEnum');
    expect(swift).toContain('case option1 = "large"');
    expect(swift).toContain('.option1: "Large \\"XL\\""');
    expect(swift).toContain(
      '@Parameter(title: "size", default: .option0)\n  var size: ReorderDishSizeOption'
    );
    expect(swift).toContain('var quantity: Int');
    expect(swift).toContain('var note: String?');
    expect(swift).toContain('var when: Date\n');
    expect(swift).toContain('default: 2.0)');
  });

  test('converts parameters for JS', () => {
    expect(swift).toContain('params["size"] = size.rawValue');
    expect(swift).toContain('if let value = note { params["note"] = value }');
    expect(swift).toContain(
      'params["when"] = ExpoTargetsAppIntentDispatcher.isoString(when)'
    );
  });

  test('js perform runs in the background and can continue in foreground', () => {
    expect(swift).toContain('static let openAppWhenRun: Bool = false');
    expect(swift).toContain('[.background, .foreground(.dynamic)]');
    expect(swift).toContain(
      'self.continueInForeground(nil, alwaysConfirm: false)'
    );
    expect(swift).toContain('waitForLaunch: false');
    expect(swift).toContain('timeoutMs: 10000');
    expect(swift).toContain('render("Ordered ${quantity}", params)');
    expect(swift).toContain('internal import ExpoTargetsStorage');
  });

  test('open perform opens the app and waits for JS', () => {
    const out = generateIntentSwift({ ...reorder, perform: 'open' });
    expect(out).toContain('static let openAppWhenRun: Bool = true');
    expect(out).toContain('waitForLaunch: true');
    expect(out).not.toContain('supportedModes');
  });
});

describe('generateIntentSwift perform: swift', () => {
  test('calls the user hook', () => {
    const out = generateIntentSwift({
      name: 'Ping',
      title: 'Ping',
      perform: { swift: 'PingPerform' },
    });
    expect(out).toContain('let dialog = try await PingPerform.perform(params)');
    expect(out).not.toContain('ExpoTargetsAppIntentDispatcher.shared.perform');
    expect(out).toContain('render("Done", params)');
  });
});

describe('phrases', () => {
  test('templates app name and parameters', () => {
    expect(templatePhrase('Reorder ${size} in ${applicationName}')).toBe(
      'Reorder \\(\\.$size) in \\(.applicationName)'
    );
  });

  test('shortcut entries default the title', () => {
    expect(shortcutEntriesForIntents([reorder])).toEqual([
      {
        intent: 'ReorderDish',
        phrases: ['Reorder \\(\\.$size) in \\(.applicationName)'],
        shortTitle: 'Reorder a dish',
        systemImageName: 'fork.knife',
      },
    ]);
  });
});

describe('validateIntents', () => {
  test('accepts a valid intent', () => {
    expect(() => validateIntents([reorder], 'T')).not.toThrow();
  });

  test('reports every problem at once', () => {
    let message = '';
    try {
      validateIntents(
        [
          {
            name: 'bad name',
            title: '',
            parameters: [
              { name: 'when', type: 'date', default: 'x' },
              { name: 'count', type: 'int', default: 1.5 },
              { name: 'size', type: 'enum', options: [] },
            ],
            shortcuts: [{ phrases: ['Go ${count}'] }],
          },
        ],
        'T'
      );
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain('name must be a Swift identifier');
    expect(message).toContain('title is required');
    expect(message).toContain(
      'parameter "when": default does not fit type date'
    );
    expect(message).toContain(
      'parameter "count": default does not fit type int'
    );
    expect(message).toContain('enum needs options');
    expect(message).toContain('must include ${applicationName}');
    expect(message).toContain('can only use enum or entity parameters');
  });

  test('caps App Shortcuts at 10 including legacy ones', () => {
    expect(() =>
      validateIntents([reorder], 'T', { legacyShortcutCount: 10 })
    ).toThrow('Apple allows at most 10');
  });
});

describe('snippets', () => {
  test('a snippet view joins the result', () => {
    const out = generateIntentSwift({
      name: 'Show',
      title: 'Show',
      snippet: 'ShowSnippet',
    });
    expect(out).toContain('ProvidesDialog & ShowsSnippetView {');
    expect(out).toContain(
      'view: ShowSnippet(params: params, value: resultValue))'
    );
  });

  test('snippet must be a Swift identifier', () => {
    expect(() =>
      validateIntents([{ name: 'S', title: 'S', snippet: 'bad view' }], 'T')
    ).toThrow('snippet must be a Swift view type name');
  });
});

describe('mainAppSwiftFiles', () => {
  test('lists perform hooks and snippet views once each', () => {
    expect(
      mainAppSwiftFiles([
        { name: 'A', title: 'A', perform: { swift: 'AHook' }, snippet: 'View' },
        { name: 'B', title: 'B', snippet: 'View' },
        { name: 'C', title: 'C' },
      ])
    ).toEqual(['AHook.swift', 'View.swift']);
    expect(mainAppSwiftFiles()).toEqual([]);
  });
});

describe('focusFilter', () => {
  const filter = {
    title: 'Show projects',
    parameters: [
      {
        name: 'project',
        type: 'enum' as const,
        default: 'work',
        options: [
          { value: 'work', title: 'Work' },
          { value: 'home', title: 'Home' },
        ],
      },
      { name: 'quiet', type: 'bool' as const, optional: true },
    ],
  };

  test('generates a SetFocusFilterIntent that saves its values', () => {
    const swift = generateFocusFilterSwift(filter);
    expect(swift).toContain(
      'struct ExpoTargetsFocusFilter: SetFocusFilterIntent'
    );
    expect(swift).toContain('enum ExpoTargetsFocusFilterProjectOption');
    expect(swift).toContain('default: .option0');
    expect(swift).toContain('var quiet: Bool?');
    expect(swift).toContain('DisplayRepresentation(title: Self.title)');
    expect(swift).toContain('ExpoTargetsFocusFilterStore.apply(params)');
  });

  test('every parameter needs a default or optional', () => {
    expect(() =>
      validateFocusFilter(
        { title: '', parameters: [{ name: 'x', type: 'string' }] },
        'Target "T"'
      )
    ).toThrow(/title is required[\s\S]*"x": needs a default/);
    expect(() => validateFocusFilter(filter, 'Target "T"')).not.toThrow();
  });
});
