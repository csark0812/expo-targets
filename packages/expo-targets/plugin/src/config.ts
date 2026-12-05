import type { ExpoConfig } from '@expo/config-types';
import type { ReactNativeNativeType } from './domain/typeSets';

export type ExtensionType =
  | 'widget'
  | 'clip'
  | 'stickers'
  | 'messages'
  | 'share'
  | 'action'
  | 'wallet'
  | 'wallet-ui'
  | 'safari'
  | 'notification-content'
  | 'notification-service'
  | 'intent'
  | 'intent-ui'
  | 'spotlight'
  | 'bg-download'
  | 'quicklook-thumbnail'
  | 'location-push'
  | 'credentials-provider'
  | 'account-auth'
  | 'app-intent'
  | 'device-activity-monitor'
  | 'matter'
  | 'watch'
  | 'content-blocker'
  | 'keyboard'
  | 'photo-editing'
  | 'file-provider'
  | 'file-provider-ui'
  | 'broadcast-upload'
  | 'broadcast-setup-ui'
  | 'call-directory'
  | 'message-filter'
  | 'unwanted-communication'
  | 'network-packet-tunnel'
  | 'network-app-proxy'
  | 'network-dns-proxy'
  | 'network-filter-data'
  | 'shield-action'
  | 'shield-config'
  | 'classkit-context'
  | 'authentication-services'
  | 'spotlight-delegate'
  | 'quicklook-preview'
  | 'print-service'
  | 'smart-card'
  | 'virtual-conference'
  | 'watch-widget';

export interface Color {
  light?: string;
  dark?: string;
  color?: string;
  darkColor?: string;
}

// Share extension activation rules
export type ShareExtensionContentType =
  | 'text'
  | 'url'
  | 'image'
  | 'video'
  | 'file'
  | 'webpage';

export interface ShareExtensionActivationRule {
  /**
   * Type of content to accept
   * - text: Plain text content
   * - url: URLs (including web URLs)
   * - image: Image files
   * - video: Video files
   * - file: Generic files
   * - webpage: Web pages (requires preprocessingFile for full support)
   */
  type: ShareExtensionContentType;
  /**
   * Maximum number of items to accept (default: 1)
   * Only applicable for url, image, video, and file types
   */
  maxCount?: number;
}

export interface StickerPack {
  name: string;
  assets: string[];
}

// Intent extension UI configuration
export interface IntentUIConfig {
  enabled: boolean;
  name?: string;
  bundleIdentifier?: string;
}

// Intent extension configuration (only applies when type='intent')
export interface IntentsConfig {
  intentsSupported?: string[];
  intentsRestrictedWhileLocked?: string[];
  ui?: boolean | IntentUIConfig;
}

// Wallet extension UI configuration
export interface WalletUIConfig {
  enabled: boolean;
  name?: string;
  bundleIdentifier?: string;
}

// Wallet extension configuration (only applies when type='wallet')
export interface WalletConfig {
  ui?: boolean | WalletUIConfig;
}

export const TYPE_MINIMUM_DEPLOYMENT_TARGETS: Record<ExtensionType, string> = {
  widget: '14.0',
  clip: '14.0',
  stickers: '10.0',
  messages: '13.0',
  share: '8.0',
  action: '8.0',
  wallet: '14.0',
  'wallet-ui': '14.0',
  'notification-content': '10.0',
  'notification-service': '10.0',
  intent: '12.0',
  'intent-ui': '12.0',
  safari: '15.0',
  spotlight: '9.0',
  'bg-download': '7.0',
  'quicklook-thumbnail': '11.0',
  'location-push': '15.0',
  'credentials-provider': '12.0',
  'account-auth': '12.2',
  'app-intent': '16.0',
  'device-activity-monitor': '15.0',
  matter: '16.1',
  /** watchOS deployment floor (not iOS). */ watch: '10.0',
  'content-blocker': '11.0',
  keyboard: '8.0',
  'photo-editing': '8.0',
  'file-provider': '11.0',
  'file-provider-ui': '11.0',
  'broadcast-upload': '10.0',
  'broadcast-setup-ui': '10.0',
  'call-directory': '10.0',
  'message-filter': '11.0',
  'unwanted-communication': '12.0',
  'network-packet-tunnel': '9.0',
  'network-app-proxy': '9.0',
  'network-dns-proxy': '11.0',
  'network-filter-data': '9.0',
  'shield-action': '15.0',
  'shield-config': '15.0',
  'classkit-context': '11.4',
  'authentication-services': '13.0',
  'spotlight-delegate': '13.0',
  'quicklook-preview': '8.0',
  'print-service': '14.0',
  'smart-card': '10.0',
  'virtual-conference': '15.0',
  'watch-widget': '10.0',
};

/**
 * A Swift package for `ios.swiftPackages`. Remote packages take exactly one
 * requirement: `version` (up to next major), `upToNextMinor`, `exact`,
 * `branch` or `revision`.
 */
export interface SwiftPackageConfig {
  url?: string;
  path?: string;
  version?: string;
  upToNextMinor?: string;
  exact?: string;
  branch?: string;
  revision?: string;
  products: string[];
}

// Base configuration shared by all iOS targets
export type NativeLinkMode = 'entry' | 'host';

interface BaseIosTargetConfig {
  icon?: string;
  deploymentTarget?: string;
  bundleIdentifier?: string;
  /** iOS-only display name; defaults to the target's `displayName`. */
  displayName?: string;
  colors?: Record<string, string | Color>;
  images?: Record<string, string>;
  stickerPacks?: StickerPack[];
  /**
   * Icon for extension target
   * - For stickers and messages: Path to source image file (e.g., "./assets/imessage-icon.png")
   * - For action extensions: SF Symbol name (e.g., "photo.fill") or image asset name
   * @example
   * targetIcon: "./assets/icon.png" // iMessage app icon file path (stickers / messages)
   * targetIcon: "photo.fill" // Action extension SF Symbol
   * targetIcon: "MyActionIcon" // Action extension image asset name
   */
  targetIcon?: string;
  frameworks?: string[];
  /**
   * Swift packages to link into this target. Each entry is a remote package
   * (`url` plus one requirement) or a local one (`path`, relative to the
   * target folder), and the `products` to link.
   * @example
   * swiftPackages: [
   *   { url: 'https://github.com/apple/swift-collections', version: '1.1.0', products: ['Collections'] },
   *   { path: '../../packages/SharedKit', products: ['SharedKit'] }
   * ]
   */
  swiftPackages?: SwiftPackageConfig[];
  /**
   * Localized Info.plist strings, written to `<lang>.lproj/InfoPlist.strings`.
   * Each value is a JSON file path (relative to the target folder, same shape
   * as Expo's `locales`) or the strings inline.
   * @example
   * locales: { ja: { CFBundleDisplayName: 'ウィジェット' }, de: './locales/de.json' }
   */
  locales?: Record<string, string | Record<string, string>>;
  /**
   * How the nested RN target links native host packages.
   * `entry` (default): invert unused autolinked packages off provider + linker.
   * `host`: copy the host fat link (old behavior).
   */
  nativeLink?: NativeLinkMode;
  /**
   * Reference `<target>/ios` as an Xcode 16 synchronized folder, so files you
   * add in Xcode join the target without another prebuild. Raises the
   * project's objectVersion to 77 (Xcode 16+). Code targets only.
   */
  synchronizedFolder?: boolean;
  /**
   * Share the host app's keychain: copies its `keychain-access-groups`, or
   * joins the host's app id group when it declares none. A
   * `keychain-access-groups` entry in `entitlements` wins.
   */
  keychainSharing?: boolean;
  /**
   * Compile the Swift in `<targetsRoot>/_shared/ios/` into this target.
   * Default `true` for targets that compile code.
   */
  shared?: boolean;
  entitlements?: Record<string, any>;
  infoPlist?: Record<string, any>;

  // CamelCase build settings
  swiftVersion?: string;
  targetedDeviceFamily?: string;
  clangEnableModules?: boolean | string;
  swiftEmitLocStrings?: boolean | string;

  // Share extension configuration (only applies when type='share')
  /**
   * Content types this share extension accepts
   * Only applies to share extension targets
   * @example
   * activationRules: [
   *   { type: 'text' },
   *   { type: 'url' },
   *   { type: 'image', maxCount: 5 }
   * ]
   */
  activationRules?: ShareExtensionActivationRule[];
  /**
   * JavaScript file for preprocessing web content
   * Only applies to share extension targets
   * Enables NSExtensionActivationSupportsWebPageWithMaxCount
   * @see https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/Share.html
   */
  preprocessingFile?: string;

  // Safari extension configuration (only applies when type='safari')
  /**
   * Custom manifest.json configuration for Safari web extensions
   * Only applies to Safari extension targets with 'entry' field
   * Merged with auto-generated manifest when using React Native Web mode
   * @example
   * manifest: {
   *   permissions: ['storage', 'tabs'],
   *   content_scripts: [{ matches: ['*://*.example.com/*'] }]
   * }
   */
  manifest?: {
    name?: string;
    version?: string;
    description?: string;
    permissions?: string[];
    content_scripts?: {
      matches: string[];
      js?: string[];
      css?: string[];
    }[];
    icons?: Record<string, string>;
  };

  // Intent extension configuration (only applies when type='intent')
  /**
   * Siri Intents configuration for intent extensions
   * When ui is enabled, generates both Intent and Intent UI extensions
   * @example
   * intents: {
   *   intentsSupported: ['INStartWorkoutIntent', 'INPauseWorkoutIntent'],
   *   ui: true
   * }
   */
  intents?: IntentsConfig;

  // Wallet extension configuration (only applies when type='wallet')
  /**
   * Wallet extension configuration for payment pass provisioning
   * When ui is enabled, generates both Non-UI and UI (auth) extensions
   * @example
   * wallet: {
   *   ui: true  // Creates both wallet and wallet-ui targets
   * }
   * // Or with custom config:
   * wallet: {
   *   ui: { enabled: true, name: 'MyWalletAuth' }
   * }
   */
  wallet?: WalletConfig;

  /**
   * File Provider domain identity (type='file-provider').
   * Source of truth for FileProviderDomain.register() — strict CNG.
   */
  fileProviderDomain?: {
    identifier: string;
    displayName: string;
  };

  /**
   * Host App Intent metadata (type='app-intent'). Generated into main app on prebuild.
   */
  appIntents?: AppIntentHostConfig[];

  /**
   * App Shortcuts provider entries (type='app-intent'). Generated into main app on prebuild.
   */
  appShortcuts?: AppShortcutConfig[];

  /**
   * Expo-ui Edit Widget (AppIntentConfiguration, iOS 17+).
   * Parameters land in Layout `environment.configuration`.
   */
  configuration?: WidgetConfiguration;
  /** WidgetKit families for expo-ui Static/AppIntentConfiguration. */
  supportedFamilies?: WidgetFamily[];
  /** Disable default WidgetKit content margins (expo-ui). */
  contentMarginsDisabled?: boolean;
  /**
   * visionOS placement for expo-ui widgets, including iPhone apps' widgets on
   * Apple Vision Pro (iOS 26+). Default: both.
   */
  mountingStyles?: WidgetMountingStyle[];
  /**
   * WidgetKit picker products (`name` matches `createTarget` / Swift `kind:`).
   * When omitted or empty, one widget uses `name` + scalar ios fields.
   * Live Activity belongs on `liveActivity`, not in this list.
   */
  kinds?: IosWidgetKindConfig[];
  /**
   * ActivityKit Live Activity in the same widget `.appex` (shorthand when one).
   * Prefer `liveActivities` when declaring two or more in one target.
   * Native CNG uses `attributesName` / `static` / `contentState` / `pushType`.
   * Expo-ui Bundles add `WidgetLiveActivity()`.
   */
  liveActivity?: LiveActivityConfig;
  /**
   * Multiple Live Activities in the same widget `.appex`.
   * Do not set together with `liveActivity` — use one form per target.
   */
  liveActivities?: LiveActivityConfig[];
  /**
   * iOS 18 Control Center / Lock Screen / Action button controls in the same
   * widget `.appex`. Each row becomes a `ControlWidget` button that opens the
   * host app (optionally at `url`). Title and symbol can be overridden at
   * runtime from the App Group via `createTarget(...).control(name).setData()`.
   */
  controls?: IosControlConfig[];
  /**
   * Widget targets: let your server reload these widgets over APNs (iOS 26+).
   * Adds `aps-environment` to the extension and a generated
   * `ExpoTargetsWidgetPushHandler`; read the token with the widget handle's
   * `getPushToken()` / `addPushTokenListener()`.
   */
  widgetPush?: boolean;
}

/**
 * Control Center button (iOS 18+). `name` is the Swift struct and the
 * ControlWidget `kind`, so `refresh()` on the control handle reloads it.
 */
export interface IosControlConfig {
  /** Swift identifier, e.g. `LogExpenseControl`. Also the control `kind`. */
  name: string;
  /**
   * `'button'` (default) runs an intent that opens the app. `'toggle'` flips an
   * on/off value stored in the App Group under `<name>:isOn` without opening the
   * app; read it with `control(name).getData().isOn`, set it with
   * `control(name).setData({ isOn })`. `url` is ignored for toggles.
   */
  kind?: 'button' | 'toggle';
  /** Default label (runtime `title` from the App Group wins). */
  title: string;
  /** Default SF Symbol (runtime `systemImageName` from the App Group wins). */
  systemImageName: string;
  /** Name in the Control Center gallery. Defaults to `title`. */
  displayName?: string;
  /** Gallery description. */
  description?: string;
  /**
   * Deep link opened when the control runs. Prefer a universal link (`https://`),
   * which Apple documents as the supported way to open an app from an App Intent.
   * Omit to just open the app.
   */
  url?: string;
  /** Toggle only: SF Symbol shown while on. Defaults to `systemImageName`. */
  onSystemImageName?: string;
  /**
   * Button only: run this config-declared intent (an `intents[].name` on an
   * `app-intent` target) instead of opening the app. The JS handler runs in the
   * app process without bringing it forward. Works from Control Center, the
   * Lock Screen and the Action button.
   */
  intent?: string;
  /** Constant parameters passed to `intent`. */
  params?: Record<string, string | number | boolean>;
}

/** WidgetKit family names (expo-ui supportedFamilies). */
export type WidgetFamily =
  | 'systemSmall'
  | 'systemMedium'
  | 'systemLarge'
  | 'systemExtraLarge'
  /** iOS 27+ (and visionOS 26). Older iOS skips it. Needs Xcode 27. */
  | 'systemExtraLargePortrait'
  | 'accessoryCircular'
  | 'accessoryRectangular'
  | 'accessoryInline';

export type WidgetParameterString = {
  title: string;
  type: 'string';
  default: string;
};
export type WidgetParameterNumber = {
  title: string;
  type: 'number';
  default: number;
};
export type WidgetParameterBoolean = {
  title: string;
  type: 'boolean';
  default: boolean;
};
export type WidgetParameterEnum = {
  title: string;
  type: 'enum';
  values: { name: string; value: string }[];
  default: string;
};
export type WidgetParameter =
  | WidgetParameterString
  | WidgetParameterNumber
  | WidgetParameterBoolean
  | WidgetParameterEnum;

/** Expo-ui configurable Edit Widget schema (maps to AppIntentConfiguration). */
export type WidgetConfiguration = {
  title?: string;
  description?: string;
  parameters: Record<string, WidgetParameter>;
};

/** Live Activity field schema for CNG codegen */
export interface LiveActivityConfig {
  attributesName: string;
  static?: Record<string, 'string' | 'double' | 'int' | 'bool'>;
  contentState: Record<string, 'string' | 'double' | 'int' | 'bool'>;
  /**
   * When `'token'`, ActivityKit requests a push token (APNs updates / push-to-start).
   * Simulator cannot prove remote push — agent-device stays CLAIMS for DI/push/StandBy.
   */
  pushType?: 'token' | null;
  /**
   * Android: post this Live Activity as an Android 16 Live Update (promoted
   * ongoing notification with a status-bar chip). Each string names a
   * `contentState` (or `static`) key read on every start and update.
   */
  android?: LiveActivityAndroidConfig;
}

/** Maps Live Activity state to an Android Live Update. Values are key names. */
export interface LiveActivityAndroidConfig {
  /** Key for the notification title. Default: `title`, then the attributesName. */
  title?: string;
  /** Key for the body text. Default: `status`. */
  text?: string;
  /** Key for a number from 0 to `progressMax`. Missing value = indeterminate bar. */
  progress?: string;
  /** Upper bound for `progress`. Default 100. */
  progressMax?: number;
  /** Milestone dots on the progress bar, in `progress` units. */
  points?: number[];
  /** Key for short chip text (fits fully under 7 characters), e.g. `"5 min"`. */
  chipText?: string;
  /** Key for an epoch-ms time; the chip counts down to it. */
  countdownTo?: string;
  /** Ask for promotion to a Live Update chip. Default true. */
  promoted?: boolean;
}

/** Gallery WidgetKit picker product (`createTarget` name = Swift struct). */
export interface IosWidgetKindConfig {
  type?: 'widget';
  name: string;
  displayName?: string;
  description?: string;
  supportedFamilies?: WidgetFamily[];
  contentMarginsDisabled?: boolean;
  mountingStyles?: WidgetMountingStyle[];
  configuration?: WidgetConfiguration;
}

/** visionOS widget placement: on the wall surface, or set into it. */
export type WidgetMountingStyle = 'elevated' | 'recessed';

/**
 * Leftover kinds row shape. Author Live Activity on `ios.liveActivity`.
 * A `{ type: "live-activity" }` kinds row throws.
 */
export type IosLiveActivityKindConfig = LiveActivityConfig & {
  type: 'live-activity';
};

/** Gallery WidgetKit picker product. Not a Live Activity. */
export type IosKindConfig = IosWidgetKindConfig;

export interface AppIntentHostConfig {
  className: string;
  title: string;
  description?: string;
  openAppWhenRun?: boolean;
  /** Swift symbol for user-owned perform hook under targets/<name>/ios/ */
  performHook: string;
}

export interface AppShortcutConfig {
  intent: string;
  phrases: string[];
  shortTitle: string;
  systemImageName?: string;
}

/** Parameter value types for config-declared intents (`intents[].parameters`). */
export type IntentParameterType =
  | 'string'
  | 'int'
  | 'double'
  | 'bool'
  | 'date'
  | 'url'
  | 'enum'
  | 'entity';

export interface IntentParameterConfig {
  /** Swift property name and the key JS handlers receive. */
  name: string;
  type: IntentParameterType;
  /** Label Siri and Shortcuts show. Defaults to `name`. */
  title?: string;
  description?: string;
  /** When true the parameter may be left empty (Swift optional). */
  optional?: boolean;
  /** Default value (`string`, `int`, `double`, `bool`, `enum` only). */
  default?: string | number | boolean;
  /** Choices for `type: "enum"`. `value` reaches JS; `title` is shown. */
  options?: { value: string; title: string }[];
  /** `type: "entity"` only: an `entities[].name` on the same target. */
  entity?: string;
}

/**
 * App data Siri, Shortcuts and Spotlight can pick from (`entities` on an
 * `app-intent` target). JS fills the catalog with `AppIntents.setEntities`.
 */
export interface IntentEntityConfig {
  /** Swift type name and the catalog kind JS writes. */
  name: string;
  /** Shown as the type name ("Dish"). Defaults to `name`. */
  title?: string;
  /** Index entities in Spotlight (iOS 18+). Default `false`. */
  spotlight?: boolean;
}

/**
 * A Focus filter (Settings > Focus > Focus Filters). The user picks the values
 * for each Focus; JS reads them with `useFocusFilter` / `AppIntents.getFocusFilter`.
 */
export interface FocusFilterConfig {
  /** Shown in Focus settings ("Show work projects"). */
  title: string;
  description?: string;
  /** Each needs a `default` or `optional: true`, so a fresh filter is valid. */
  parameters?: IntentParameterConfig[];
}

export interface IntentShortcutConfig {
  /**
   * Siri phrases. Use `${applicationName}` (required in every phrase) and
   * `${param}` for an `enum` parameter.
   */
  phrases: string[];
  /** Shortcuts tile title. Defaults to the intent title. */
  shortTitle?: string;
  /** SF Symbol name. Defaults to `app`. */
  symbol?: string;
}

/**
 * A config-declared App Intent (`type: "app-intent"` targets, top-level
 * `intents`). Generated into the main app; handled in JS with
 * `useAppIntent` / `AppIntents.setHandler`.
 */
export interface IntentConfig {
  /** Swift type name and the key JS handlers register under. */
  name: string;
  title: string;
  description?: string;
  parameters?: IntentParameterConfig[];
  /**
   * - `"js"` (default): await a JS handler and return its dialog and value.
   * - `"open"`: open the app first, then hand the call to JS.
   * - `{ swift: "Hook" }`: call `Hook.perform(_ params: [String: Any]) async throws -> String?`
   *   from a user-owned file under `targets/<name>/ios/`.
   */
  perform?: 'js' | 'open' | { swift: string };
  /**
   * `perform: "js"` only. When JS is not running: on iOS 26+ the app opens and
   * the call continues there; on older iOS the call is queued for
   * `AppIntents.getPending()` and `dialog` is spoken. Default `true`.
   */
  background?: boolean;
  /** Spoken/shown when the handler returns no dialog. `${param}` is filled in. */
  dialog?: string;
  /** How long to wait for the JS handler, in ms. Default 10000. */
  timeoutMs?: number;
  /**
   * SwiftUI view shown with the result in Siri, Shortcuts and Spotlight.
   * A user-owned `targets/<name>/ios/<View>.swift` declaring
   * `struct <View>: View { init(params: [String: Any], value: String) }`.
   * Its buttons can run intents with `ExpoTargetsRunIntent`.
   */
  snippet?: string;
  shortcuts?: IntentShortcutConfig[];
}

// Types that render real React Native (safari uses RN Web and is typed with
// the native-only configs; see RN_COMPATIBLE_TYPES for every `entry` type).
export type ReactNativeCompatibleType = ReactNativeNativeType;

// Types that do NOT support React Native (use native rendering)
export type NativeOnlyType = Exclude<ExtensionType, ReactNativeCompatibleType>;

// Config for React Native compatible types
export interface IOSTargetConfigWithReactNative extends BaseIosTargetConfig {}

// Config for native-only types (no React Native options)
export interface IOSTargetConfigNativeOnly extends BaseIosTargetConfig {}

// Union type based on target type
export type IOSTargetConfig =
  | IOSTargetConfigWithReactNative
  | IOSTargetConfigNativeOnly;

/** One AppWidgetProvider / picker row. Scalar `android.*` is the 1:1 default. */
export interface AndroidWidgetProviderConfig {
  /** Identity for xml (`widgetprovider_<sanitized>`) and default class names. */
  name: string;
  /** Widget picker label. */
  displayName?: string;
  /**
   * AppWidgetProvider FQCN, or a simple class name under
   * `{package}.widget.{sanitizedTarget}`. Placed widgets bind to FQCN — keep
   * this stable when you colocate several providers in one target.
   */
  className?: string;
  minWidth?: string;
  minHeight?: string;
  resizeMode?: string;
  updatePeriodMillis?: number;
  widgetCategory?: string;
  previewImage?: string;
  description?: string;
  maxResizeWidth?: string;
  maxResizeHeight?: string;
  targetCellWidth?: number;
  targetCellHeight?: number;
  initialLayout?: string;
}

export interface AndroidTargetConfig {
  resourceName?: string;
  /**
   * Experimental (`app-intent` only): expose JS-handled `intents` as Android
   * AppFunctions (androidx.appfunctions, Android 16+) so Gemini and other
   * agents can call them. Adds KSP and the AppFunctions library to the app.
   */
  appFunctions?: boolean;
  /**
   * Widget rendering approach (default: 'glance')
   * - 'glance': Modern Jetpack Compose-based widgets using Glance API
   * - 'remoteviews': Traditional XML layout-based widgets using RemoteViews
   * - 'expo-ui': render the target's expo-ui `entry` layout on Android through
   *   expo-widgets' widget runtime (SDK 58+). Needs `entry`; write the Android
   *   layout with `@expo/ui/jetpack-compose` (for example in `index.android.tsx`).
   */
  widgetType?: 'glance' | 'remoteviews' | 'expo-ui';
  /**
   * Opt-in list of AppWidgetProvider rows (picker + FQCN). When omitted or
   * empty, the plugin registers one provider from the scalar fields below.
   */
  providers?: AndroidWidgetProviderConfig[];
  // Widget-specific configuration
  minWidth?: string;
  minHeight?: string;
  resizeMode?: string;
  updatePeriodMillis?: number;
  widgetCategory?: string;
  previewImage?: string;
  description?: string;
  maxResizeWidth?: string;
  maxResizeHeight?: string;
  targetCellWidth?: number;
  targetCellHeight?: number;
  initialLayout?: string;
  colors?: Record<string, string | Color>;
  /** Named images copied into `android/res/drawable*` (PNG/WebP/JPEG/GIF or VectorDrawable XML). */
  images?: Record<string, string>;
  /**
   * Share/action MIME activation (optional). When omitted, plugin uses
   * `ios.activationRules` if present, else text+url defaults.
   */
  activationRules?: ShareExtensionActivationRule[];
  /**
   * Notification channel id (notification-service / notification-content).
   * Default: `expo_targets_<sanitizedName>`.
   */
  channelId?: string;
  /** Human-readable channel name for NotificationManager. */
  channelName?: string;
  /**
   * Content category key (notification-content). Defaults to iOS
   * `UNNotificationExtensionCategory` or `myNotificationCategory`.
   */
  category?: string;
  /**
   * Title suffix applied by the local notification-service processor.
   * Default: ` [expo-targets]` (matches iOS NSE example).
   */
  mutationMarker?: string;
  /**
   * DocumentsProvider authority (file-provider).
   * Default: `{android.package}.expo_targets.documents.<segment>`.
   */
  authority?: string;
  /** IME label override (keyboard). */
  imeLabel?: string;
  /** VPN service label (network-packet-tunnel). */
  vpnDisplayName?: string;
  /**
   * Extra `implementation("…")` coordinates for the host app `build.gradle`.
   * Use for widget deepen that needs libraries the host does not already ship.
   */
  implementation?: string[];
  /**
   * When true, inject `com.google.zxing:core` (QR encode helper on
   * `ExpoTargetsQr`). Off by default.
   */
  qr?: boolean;
}

/** Authoring mode — see docs/react-native-extensions.md and resolveUiMode(). */
export type UiMode = 'native' | 'expo-ui' | 'react-native';

// Base config shared by all targets
interface BaseTargetConfig {
  name: string;
  displayName?: string;
  appGroup?: string;
  platforms: string[];
  android?: AndroidTargetConfig;
  /**
   * UI authoring mode. Defaults: share-class + `entry` → `react-native`;
   * `widget`/`watch-widget` + `entry` → `expo-ui`; no `entry` → `native`.
   * Share-class Host trees set `ui: 'expo-ui'` explicitly.
   */
  ui?: UiMode;
  /**
   * JS entry for react-native (share-class / safari) or expo-ui layout
   * (widget sandbox / Host-in-RN). Path relative to project root.
   */
  entry?: string;
  /**
   * Extra packages to omit from the nested extension's ExpoModulesProvider
   * and linker. For RN-native `entry` targets, unused autolinked host packages
   * are inverted out by default. Crash-class packages (`expo-updates`,
   * `expo-dev-client`, `expo-dev-launcher`, `expo-dev-menu`) always merge.
   * This list is force-strip only.
   */
  excludedPackages?: string[];
  /**
   * Force-keep these autolinked packages on the extension even when the JS
   * entry does not import them.
   */
  linkedPackages?: string[];
  /**
   * Config-declared App Intents (`type: "app-intent"` only). Siri, Shortcuts
   * and (later) widgets, controls and Android route them to JS handlers.
   * See docs/app-intents.md.
   */
  intents?: IntentConfig[];
  /** App data intents take as parameters (`type: "app-intent"` only). */
  entities?: IntentEntityConfig[];
  /** A Focus filter the user configures per Focus (`type: "app-intent"` only). */
  focusFilter?: FocusFilterConfig;
  /**
   * In-app search for Siri, Shortcuts and Apple Intelligence ("search for …
   * in MyApp", `type: "app-intent"` only). The app opens and `useAppSearch`
   * receives the term.
   */
  appSearch?: boolean;
}

// Target config for React Native compatible types
type TargetConfigReactNativeCompatible = BaseTargetConfig & {
  type: ReactNativeCompatibleType;
  ios?: IOSTargetConfigWithReactNative;
};

// Target config for native-only types (widget may set `entry` for expo-ui)
type TargetConfigNativeOnly = BaseTargetConfig & {
  type: NativeOnlyType;
  ios?: IOSTargetConfigNativeOnly;
};

// Main discriminated union
export type TargetConfig =
  | TargetConfigReactNativeCompatible
  | TargetConfigNativeOnly;

export type TargetConfigFunction = (config: ExpoConfig) => TargetConfig;

export const getAppGroup = (identifier: string) => `group.${identifier}`;
