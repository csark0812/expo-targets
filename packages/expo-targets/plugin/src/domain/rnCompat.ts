import { TYPE_CHARACTERISTICS } from './characteristics';
import { RN_COMPATIBLE_TYPES, RN_NATIVE_TYPES, RN_WEB_TYPES } from './typeSets';
import type { ExtensionType } from './types';

/**
 * React Native compatibility, expressed as flags on `TYPE_CHARACTERISTICS`
 * (derived from the lists in `typeSets.ts`).
 */

/** Types that render real React Native with native modules. */
export const REACT_NATIVE_NATIVE_TYPES: ExtensionType[] = [...RN_NATIVE_TYPES];

/** Types that render React Native Web inside a web view. */
export const REACT_NATIVE_WEB_TYPES: ExtensionType[] = [...RN_WEB_TYPES];

/** Every type that accepts an `entry` field. */
export const REACT_NATIVE_COMPATIBLE_TYPES: ExtensionType[] = [
  ...RN_COMPATIBLE_TYPES,
];

export function isReactNativeNative(type: ExtensionType): boolean {
  return TYPE_CHARACTERISTICS[type].isReactNativeNative;
}

export function isReactNativeWeb(type: ExtensionType): boolean {
  return TYPE_CHARACTERISTICS[type].isReactNativeWeb;
}

export function isReactNativeCompatible(type: ExtensionType): boolean {
  return isReactNativeNative(type) || isReactNativeWeb(type);
}
