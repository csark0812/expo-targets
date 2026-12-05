import { expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { EXTENSION_TYPES, TYPE_CHARACTERISTICS } from './characteristics';
import {
  EXTENSION_BUNDLE_MAX_BYTES,
  RN_COMPATIBLE_TYPES,
  RN_NATIVE_TYPES,
  WATCHOS_TYPES,
  WIDGETKIT_TYPES,
} from './typeSets';

const byName = (a: string, b: string) => a.localeCompare(b);

test('ledger flags are derived from the type lists', () => {
  const flagged = (flag: 'isReactNativeNative' | 'isReactNativeWeb') =>
    EXTENSION_TYPES.filter((t) => TYPE_CHARACTERISTICS[t][flag]).sort(byName);
  expect(flagged('isReactNativeNative')).toEqual(
    [...RN_NATIVE_TYPES].sort(byName)
  );
  expect(
    [...flagged('isReactNativeNative'), ...flagged('isReactNativeWeb')].sort(
      byName
    )
  ).toEqual([...RN_COMPATIBLE_TYPES].sort(byName));
});

test('every listed type is a real ExtensionType', () => {
  for (const type of [
    ...RN_COMPATIBLE_TYPES,
    ...WIDGETKIT_TYPES,
    ...WATCHOS_TYPES,
  ]) {
    expect(EXTENSION_TYPES).toContain(type);
  }
});

test('every RN-native type has a sideload cap', () => {
  expect(Object.keys(EXTENSION_BUNDLE_MAX_BYTES).sort(byName)).toEqual(
    [...RN_NATIVE_TYPES].sort(byName)
  );
});

test('Swift ExtensionBundle module caps match the domain caps', () => {
  const swift = fs.readFileSync(
    path.join(
      import.meta.dir,
      '../../../ios/ExpoTargetsExtensionBundleModule.swift'
    ),
    'utf8'
  );
  const block = swift.match(/maxBytesByType[^=]*=\s*\[([\s\S]*?)\]/)?.[1] ?? '';
  const parsed = Object.fromEntries(
    [...block.matchAll(/"([a-z-]+)":\s*(\d+)\s*\*\s*1024\s*\*\s*1024/g)].map(
      (m) => [m[1], Number(m[2]) * 1024 * 1024]
    )
  );
  expect(parsed).toEqual(EXTENSION_BUNDLE_MAX_BYTES);
});
