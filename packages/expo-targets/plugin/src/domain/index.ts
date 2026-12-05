/**
 * Domain layer: platform-agnostic facts about extension types.
 *
 * Nothing here touches the file system, the Xcode project, or Expo config mods.
 * Observe/plan/apply modules depend on this layer, never the other way around.
 */

export {
  APP_GROUP_ENTITLEMENT_KEY,
  EAS_APP_GROUP_TYPES,
  hostAppGroup,
  omitEmptyApplicationGroups,
  REQUIRES_APP_GROUP_TYPES,
  requiresAppGroup,
  resolveApplicationGroups,
  resolveTargetAppGroup,
  shouldUseAppGroups,
  withAndroidHostAppGroup,
} from './appGroups';
export type { BundleIdTargetInput } from './bundleIds';
export {
  bundleIdentifierSegmentForName,
  companionBundleIdInputs,
  resolveTargetBundleIdentifier,
  resolveTargetBundleIdentifiers,
} from './bundleIds';
export type {
  AndroidBucket,
  AndroidComponent,
  BaseTypeCharacteristics,
  TypeCharacteristicFlags,
  TypeCharacteristics,
} from './characteristics';
export {
  defaultPrincipalClassForType,
  EXTENSION_POINT_IDENTIFIERS,
  EXTENSION_TYPES,
  getFrameworksForType,
  productTypeForType,
  SHOULD_USE_APP_GROUPS_BY_DEFAULT,
  TYPE_CHARACTERISTICS,
} from './characteristics';
export {
  EXPO_MODULES_MINIMUM_DEPLOYMENT_TARGET,
  minimumDeploymentTargetForType,
  TYPE_MINIMUM_DEPLOYMENT_TARGETS,
} from './deployment';
export { appClipDomains, resolveTargetEntitlements } from './entitlements';
export {
  isReactNativeCompatible,
  isReactNativeNative,
  isReactNativeWeb,
  REACT_NATIVE_COMPATIBLE_TYPES,
  REACT_NATIVE_NATIVE_TYPES,
  REACT_NATIVE_WEB_TYPES,
} from './rnCompat';
export type { ReactNativeNativeType } from './typeSets';
export {
  DEFAULT_EXTENSION_BUNDLE_MAX_BYTES,
  EXTENSION_BUNDLE_MAX_BYTES,
  isReactNativeCompatibleType,
  isReactNativeNativeType,
  isReactNativeWebType,
  isWatchOSType,
  isWidgetKitType,
  maxBundleBytesForType,
  RN_COMPATIBLE_TYPES,
  RN_NATIVE_TYPES,
  RN_WEB_TYPES,
  WATCHOS_TYPES,
  WIDGETKIT_TYPES,
} from './typeSets';
export type { ExtensionType } from './types';
export type { UiMode } from './uiMode';
export { isExpoUiWidget, isIllegalUiMode, resolveUiMode } from './uiMode';
