import { describe, expect, test } from 'bun:test';
import * as path from 'node:path';

import type { SwiftPackageConfig } from '../../config';
import { Logger } from '../../logger';
import { planSwiftPackages } from './swiftPackages';
import type { IOSTargetProps } from './types';

const ROOT = '/tmp/project';
const paths = {
  projectRoot: ROOT,
  platformProjectRoot: path.join(ROOT, 'ios'),
  projectName: 'App',
};

function plan(swiftPackages: SwiftPackageConfig[], requiresCode = true) {
  return planSwiftPackages({
    props: {
      type: 'widget',
      name: 'MyWidget',
      directory: 'targets/my-widget',
      configPath: '',
      logger: new Logger(false),
      swiftPackages,
    } as IOSTargetProps,
    paths,
    requiresCode,
  });
}

describe('planSwiftPackages', () => {
  test('maps each requirement form', () => {
    const url = 'https://github.com/apple/swift-collections';
    const requirements = [
      { version: '1.1.0' },
      { upToNextMinor: '1.1.0' },
      { exact: '1.1.4' },
      { branch: 'main' },
      { revision: 'abc123' },
    ].map(
      (req) =>
        (plan([{ url, products: ['Collections'], ...req }])[0] as any)
          .requirement
    );
    expect(requirements).toEqual([
      { kind: 'upToNextMajorVersion', minimumVersion: '1.1.0' },
      { kind: 'upToNextMinorVersion', minimumVersion: '1.1.0' },
      { kind: 'exactVersion', version: '1.1.4' },
      { kind: 'branch', branch: 'main' },
      { kind: 'revision', revision: 'abc123' },
    ]);
  });

  test('resolves a local path from the target folder to ios/', () => {
    expect(
      plan([{ path: '../../packages/Kit', products: ['Kit', 'Kit'] }])
    ).toEqual([
      { kind: 'local', relativePath: '../packages/Kit', products: ['Kit'] },
    ]);
  });
});

describe('planSwiftPackages errors', () => {
  test('rejects ambiguous or incomplete entries', () => {
    const url = 'https://example.com/a';
    expect(() => plan([{ url, products: ['A'] }])).toThrow('exactly one');
    expect(() =>
      plan([{ url, version: '1.0.0', branch: 'main', products: ['A'] }])
    ).toThrow('exactly one');
    expect(() => plan([{ url, version: '1.0.0', products: [] }])).toThrow(
      'at least one product'
    );
    expect(() =>
      plan([{ url, path: './x', version: '1.0.0', products: ['A'] }])
    ).toThrow('either url or path');
  });

  test('rejects packages on targets without code', () => {
    expect(() => plan([{ path: './Kit', products: ['Kit'] }], false)).toThrow(
      'compiles code'
    );
  });
});
