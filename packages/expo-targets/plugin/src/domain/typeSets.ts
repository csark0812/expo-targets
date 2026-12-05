import type { ExtensionType } from './types';

/**
 * Small, dependency-free type lists shared by the plugin, CLI and runtime.
 * Kept apart from `characteristics.ts` (which derives its flags from these)
 * so the app bundle can import them without the whole ledger.
 */

/** Types that render real React Native with native modules. */
export const RN_NATIVE_TYPES = [
  'share',
  'action',
  'clip',
  'messages',
  'notification-content',
] as const satisfies readonly ExtensionType[];

/** Types that render React Native Web inside a web view. */
export const RN_WEB_TYPES = [
  'safari',
] as const satisfies readonly ExtensionType[];

/** Every type that accepts an `entry` field. */
export const RN_COMPATIBLE_TYPES = [
  ...RN_NATIVE_TYPES,
  ...RN_WEB_TYPES,
] as const;

/** WidgetKit extensions (iOS home screen and watchOS). */
export const WIDGETKIT_TYPES = [
  'widget',
  'watch-widget',
] as const satisfies readonly ExtensionType[];

/** Targets that build for watchOS. */
export const WATCHOS_TYPES = [
  'watch',
  'watch-widget',
] as const satisfies readonly ExtensionType[];

export type ReactNativeNativeType = (typeof RN_NATIVE_TYPES)[number];

const has = (list: readonly string[], type: string | undefined): boolean =>
  type !== undefined && list.includes(type);

export const isReactNativeNativeType = (type: string | undefined) =>
  has(RN_NATIVE_TYPES, type);
export const isReactNativeWebType = (type: string | undefined) =>
  has(RN_WEB_TYPES, type);
export const isReactNativeCompatibleType = (type: string | undefined) =>
  has(RN_COMPATIBLE_TYPES, type);
export const isWidgetKitType = (type: string | undefined) =>
  has(WIDGETKIT_TYPES, type);
export const isWatchOSType = (type: string | undefined) =>
  has(WATCHOS_TYPES, type);

const MB = 1024 * 1024;

/** Cap for RN-native types without their own entry below. */
export const DEFAULT_EXTENSION_BUNDLE_MAX_BYTES = 5 * MB;

/**
 * Max sideloaded `main.jsbundle` bytes per RN-native extension type (App
 * Clips get more headroom). Mirrored in `ios/ExpoTargetsExtensionBundleModule.swift`;
 * `typeSets.test.ts` checks the Swift copy.
 */
export const EXTENSION_BUNDLE_MAX_BYTES: Record<ReactNativeNativeType, number> =
  {
    share: 5 * MB,
    action: 5 * MB,
    messages: 5 * MB,
    'notification-content': 5 * MB,
    clip: 8 * MB,
  };

export function maxBundleBytesForType(type: string): number {
  const max = (EXTENSION_BUNDLE_MAX_BYTES as Record<string, number>)[type];
  if (max === undefined) {
    throw new Error(
      `No sideload size cap for extension type "${type}". Supported: ${Object.keys(EXTENSION_BUNDLE_MAX_BYTES).join(', ')}`
    );
  }
  return max;
}
