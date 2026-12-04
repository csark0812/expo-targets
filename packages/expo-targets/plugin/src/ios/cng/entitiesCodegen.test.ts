// biome-ignore-all lint/suspicious/noTemplateCurlyInString: phrase tokens are literal
import { describe, expect, test } from 'bun:test';
import type { TargetConfig } from '../../config';
import {
  generateEntityIndexerSwift,
  generateEntitySwift,
  validateEntities,
} from './entitiesCodegen';
import { generateIntentSwift, validateIntents } from './intentsCodegen';
import { collectPlans } from './withExpoTargetsGenerated';

describe('generateEntitySwift', () => {
  test('entity with query reading the JS catalog', () => {
    const swift = generateEntitySwift({ name: 'Dish', title: 'Dish' });
    expect(swift).toContain('struct Dish: AppEntity');
    expect(swift).toContain('static let defaultQuery = DishQuery()');
    expect(swift).toContain(
      'ExpoTargetsAppIntentCatalog.records(kind: "Dish")'
    );
    expect(swift).toContain('struct DishQuery: EntityStringQuery');
    expect(swift).not.toContain('IndexedEntity');
  });

  test('spotlight entities are IndexedEntity on iOS 18', () => {
    const swift = generateEntitySwift({ name: 'Dish', spotlight: true });
    expect(swift).toContain(
      '@available(iOS 18.0, *)\nextension Dish: IndexedEntity {}'
    );
  });
});

describe('entity indexer', () => {
  test('reindexes spotlight kinds and refreshes shortcut parameters', () => {
    const swift = generateEntityIndexerSwift(
      [{ name: 'Dish', spotlight: true }, { name: 'Tag' }],
      'ExpoTargetsAppShortcuts'
    );
    expect(swift).toContain('@objc(ExpoTargetsEntityIndexer)');
    expect(swift).toContain(
      'ExpoTargetsAppShortcuts.updateAppShortcutParameters()'
    );
    expect(swift).toContain('case "Dish":');
    expect(swift).toContain('indexAppEntities(Dish.all())');
    expect(swift).not.toContain('case "Tag":');
  });
});

describe('entity parameters', () => {
  test('typed as the entity and sent to JS as its json value', () => {
    const swift = generateIntentSwift({
      name: 'Reorder',
      title: 'Reorder',
      parameters: [{ name: 'dish', type: 'entity', entity: 'Dish' }],
    });
    expect(swift).toContain('var dish: Dish');
    expect(swift).toContain('params["dish"] = dish.jsonValue');
  });

  test('must name a declared entity and may appear in phrases', () => {
    const intent = {
      name: 'Reorder',
      title: 'Reorder',
      parameters: [{ name: 'dish', type: 'entity' as const, entity: 'Dish' }],
      shortcuts: [{ phrases: ['Reorder ${dish} in ${applicationName}'] }],
    };
    expect(() =>
      validateIntents([intent], 'T', { entityNames: ['Dish'] })
    ).not.toThrow();
    expect(() => validateIntents([intent], 'T')).toThrow(
      "entity must name one of this target's entities"
    );
  });

  test('entity names cannot clash with intents', () => {
    expect(() =>
      validateEntities([{ name: 'Reorder' }], 'T', ['Reorder'])
    ).toThrow('name is already used');
  });

  test('plans entity files and one indexer', () => {
    const target: TargetConfig = {
      type: 'app-intent',
      name: 'Food',
      platforms: ['ios'],
      entities: [{ name: 'Dish', spotlight: true }],
      intents: [{ name: 'Reorder', title: 'Reorder' }],
    };
    const names = collectPlans([target]).map((p) => p.fileName);
    expect(names).toContain('Dish.entity.swift');
    expect(names).toContain('ExpoTargetsEntityIndexer.swift');
  });
});

describe('focusFilter plans', () => {
  const owner = (name: string): TargetConfig => ({
    type: 'app-intent',
    name,
    platforms: ['ios'],
    focusFilter: { title: 'Projects' },
  });

  test('plans the filter in the app', () => {
    const plan = collectPlans([owner('A')]).find(
      (p) => p.fileName === 'ExpoTargetsFocusFilter.swift'
    );
    expect(plan?.targetNames).toEqual(['MAIN']);
  });

  test('allows one filter per app', () => {
    expect(() => collectPlans([owner('A'), owner('B')])).toThrow(
      'Only one target may declare focusFilter (found: A, B)'
    );
  });
});
