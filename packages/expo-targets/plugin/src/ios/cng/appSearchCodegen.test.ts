import { describe, expect, test } from 'bun:test';
import type { TargetConfig } from '../../config';
import { generateAppSearchSwift } from './appSearchCodegen';
import { collectPlans } from './withExpoTargetsGenerated';

describe('appSearch', () => {
  test('generates a search intent with the system.search schema', () => {
    const swift = generateAppSearchSwift();
    expect(swift).toContain('@AppIntent(schema: .system.search)');
    expect(swift).toContain(
      'struct ExpoTargetsAppSearchIntent: ShowInAppSearchResultsIntent'
    );
    expect(swift).toContain('params: ["term": criteria.term]');
    expect(swift).toContain('@available(iOS 17.2, *)');
  });

  const owner = (name: string): TargetConfig => ({
    type: 'app-intent',
    name,
    platforms: ['ios'],
    appSearch: true,
  });

  test('plans one search intent in the app', () => {
    const plan = collectPlans([owner('A')]).find(
      (p) => p.fileName === 'ExpoTargetsAppSearchIntent.swift'
    );
    expect(plan?.targetNames).toEqual(['MAIN']);
    expect(() => collectPlans([owner('A'), owner('B')])).toThrow(
      'Only one target may declare appSearch'
    );
  });
});
