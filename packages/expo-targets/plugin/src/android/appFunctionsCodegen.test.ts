import { describe, expect, test } from 'bun:test';
import type { IntentConfig } from '../config';
import {
  generateAppFunctionsKotlin,
  validateAppFunctionIntents,
} from './appFunctionsCodegen';
import {
  addAppFunctionsDeps,
  addKspClasspath,
} from './withAndroidAppFunctions';

const intents: IntentConfig[] = [
  {
    name: 'LogMood',
    title: 'Log mood',
    parameters: [
      {
        name: 'mood',
        type: 'enum',
        options: [
          { value: 'good', title: 'Good' },
          { value: 'bad', title: 'Bad' },
        ],
      },
      { name: 'note', type: 'string', optional: true },
      { name: 'level', type: 'int', default: 3 },
    ],
  },
  { name: 'OpenJournal', title: 'Open journal', perform: 'open' },
];

describe('generateAppFunctionsKotlin', () => {
  const kotlin = generateAppFunctionsKotlin('com.example', intents);

  test('declares one function per JS-handled intent', () => {
    expect(kotlin).toContain('package com.example.expotargets');
    expect(kotlin).toContain(
      'suspend fun logMood(mood: String, note: String?, level: Int?): String'
    );
    expect(kotlin).not.toContain('openJournal');
    expect(kotlin).toContain(
      '@AppFunctionDeclaration(isDescribedByKDoc = true)'
    );
  });

  test('documents parameters and applies defaults', () => {
    expect(kotlin).toContain('@param mood mood. One of: good, bad.');
    expect(kotlin).toContain('expoTargetsParams.put("level", level ?: 3)');
    expect(kotlin).toContain('note?.let { expoTargetsParams.put("note", it) }');
  });

  test('rejects Kotlin keywords as parameter names', () => {
    expect(() =>
      validateAppFunctionIntents(
        [
          {
            name: 'A',
            title: 'A',
            parameters: [{ name: 'object', type: 'string' }],
          },
        ],
        'T'
      )
    ).toThrow('A.object');
  });
});

describe('gradle edits', () => {
  test('adds the KSP classpath once', () => {
    const root = `buildscript {\n  dependencies {\n    classpath('x')\n  }\n}`;
    const once = addKspClasspath(root);
    expect(once).toContain('symbol-processing-gradle-plugin');
    expect(addKspClasspath(once)).toBe(once);
  });

  test('applies KSP and adds the library once', () => {
    const app = `apply plugin: "com.facebook.react"\n\ndependencies {\n    implementation("x")\n}`;
    const once = addAppFunctionsDeps(app);
    expect(once).toContain('apply plugin: "com.google.devtools.ksp"');
    expect(once).toContain(
      'ksp("androidx.appfunctions:appfunctions-compiler:1.0.0")'
    );
    expect(addAppFunctionsDeps(once)).toBe(once);
  });
});
