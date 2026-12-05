import type { ExpoConfig } from '@expo/config-types';

import type {
  ExtensionType,
  IOSTargetConfigWithReactNative,
} from '../../config';
import type { Logger } from '../../logger';
import type { TargetWorkspace } from '../observe/workspace';

/**
 * Resolved props for a single iOS target, as produced by `withIOSTarget`.
 */
export interface IOSTargetProps extends IOSTargetConfigWithReactNative {
  type: ExtensionType;
  name: string;
  displayName?: string;
  entry?: string;
  ui?: 'native' | 'expo-ui' | 'react-native';
  excludedPackages?: string[];
  linkerTokens?: string[];
  appGroup?: string;
  /** Baked into RN VC for App Group sideload matching (optional). */
  runtimeVersion?: string;
  /** When set on expo-ui widgets, Bundle includes WidgetLiveActivity(). */
  liveActivity?: import('../../config').LiveActivityConfig;
  directory: string;
  configPath: string;
  logger: Logger;
  intents?: {
    intentsSupported?: string[];
    intentsRestrictedWhileLocked?: string[];
  };
  buildSubdirectory?: string;
  /** User Swift files that compile into the host app only, never this target. */
  mainAppOnlySwift?: string[];
}

/**
 * Project-level paths a plan is resolved against.
 */
export interface ProjectPaths {
  projectRoot: string;
  platformProjectRoot: string;
  /** Xcode app folder name under `ios/` (same as host CNG). */
  projectName: string;
}

/** Names and identifiers a target is known by. */
export interface TargetIdentity {
  type: ExtensionType;
  name: string;
  displayName?: string;
  /** User-facing name (display name when set). */
  targetName: string;
  /** Sanitized Xcode product name, e.g. `MyShareTarget`. */
  targetProductName: string;
  mainBundleIdentifier: string;
  bundleIdentifier: string;
  deploymentTarget: string;
  productType: string;
  targetType: 'application' | 'app_extension';
  frameworks: string[];
}

/** A Swift file the plugin generates, plus the data its template needs. */
export type SwiftTemplatePlan =
  | {
      template: 'reactNativeViewController';
      options: {
        type: ExtensionType;
        moduleName: string;
        targetName: string;
        preprocessingFile?: string;
        entry?: string;
        appGroup?: string;
        runtimeVersion?: string;
        /** Host app URL scheme (its bundle id, which Expo registers). */
        hostScheme?: string;
        maxBundleBytes?: number;
      };
    }
  | { template: 'reactNativeClipApp' }
  | { template: 'messagesViewController' }
  | {
      template: 'safariWebExtensionHandler';
      options: { targetName: string };
    }
  | {
      template: 'expoUiWidget';
      options: {
        name: string;
        displayName?: string;
        description?: string;
        supportedFamilies?: string[];
        contentMarginsDisabled?: boolean;
        mountingStyles?: string[];
        configuration?: import('../../config').WidgetConfiguration;
      };
    }
  | {
      template: 'expoUiWidgetBundle';
      options: {
        name: string;
        includeLiveActivity?: boolean;
        configurable?: boolean;
        widgets?: { name: string; configurable?: boolean }[];
        controls?: string[];
        widgetPush?: boolean;
      };
    }
  | {
      template: 'nativeWidgetBundle';
      options: {
        name: string;
        includeLiveActivity?: boolean;
        configurable?: boolean;
        widgets?: { name: string; configurable?: boolean }[];
        controls?: string[];
        widgetPush?: boolean;
      };
    };

/** One Swift file that should end up in the target's Sources phase. */
export interface SwiftFilePlan {
  /** File name as referenced in Xcode (may be a nested relative path). */
  file: string;
  /** Absolute path of the file to reference. */
  sourcePath: string;
  /** Path stored in the PBX file reference, relative to `ios/`. */
  referencePath: string;
  /** Set when the file has to be generated before it can be referenced. */
  generate?: SwiftTemplatePlan;
}

export interface ColorsetPlan {
  name: string;
  colorsetPath: string;
  color: string;
  darkColor?: string;
}

export interface ImagesetPlan {
  name: string;
  imagesetPath: string;
  sourcePath: string;
}

export interface StickerAssetPlan {
  sourcePath: string;
  filename: string;
  stickerPath: string;
}

export interface StickerPackPlan {
  name: string;
  stickerPackPath: string;
  assets: StickerAssetPlan[];
  missingAssets: string[];
}

export interface StickersPlan {
  assetsPath: string;
  iconsetPath: string;
  sourceIconPath?: string;
  packs: StickerPackPlan[];
}

export interface AssetPlan {
  isStickers: boolean;
  buildAssetsPath: string;
  /** Path stored in the PBX file reference, relative to `ios/`. */
  referencePath: string;
  userAssetsPath: string;
  copyUserAssets: boolean;
  colorsets: ColorsetPlan[];
  imagesets: ImagesetPlan[];
  stickers?: StickersPlan;
}

export interface SafariResourcesPlan {
  resourcesPath: string;
  /** Path stored in the PBX file reference, relative to `ios/`. */
  referencePath: string;
  useCustomResources: boolean;
  userResourcesPath: string;
  targetDirectory: string;
  name: string;
  displayName?: string;
  manifest?: Record<string, any>;
}

/**
 * Xcode 16 synchronized root group over the user's `<target>/ios` folder
 * (`ios.synchronizedFolder: true`).
 */
export interface SynchronizedFolderPlan {
  /** Absolute path of the folder. */
  folderPath: string;
  /** Path stored on the root group, relative to `ios/`. */
  referencePath: string;
  /** Folder-relative entries Xcode must not add to the target. */
  membershipExceptions: string[];
}

/** One `<lang>.lproj/InfoPlist.strings` the target ships. */
export interface LocalePlan {
  language: string;
  /** Name in Xcode, `<lang>.lproj/InfoPlist.strings`. */
  file: string;
  /** Absolute path of the generated strings file. */
  stringsPath: string;
  /** Path stored in the PBX file reference, relative to `ios/`. */
  referencePath: string;
  /** JSON file to read (Expo `locales` shape), or the strings inline. */
  source: { jsonPath: string } | { values: Record<string, string> };
}

/** One Swift package reference and the products the target links from it. */
export type SwiftPackagePlan =
  | {
      kind: 'remote';
      url: string;
      requirement:
        | { kind: 'upToNextMajorVersion'; minimumVersion: string }
        | { kind: 'upToNextMinorVersion'; minimumVersion: string }
        | { kind: 'exactVersion'; version: string }
        | { kind: 'branch'; branch: string }
        | { kind: 'revision'; revision: string };
      products: string[];
    }
  | {
      kind: 'local';
      /** Package folder relative to `ios/`. */
      relativePath: string;
      products: string[];
    };

/** Extra files copied into the appex bundle (e.g. content-blocker JSON). */
export interface BundleResourcePlan {
  file: string;
  sourcePath: string;
  /** Path stored in the PBX file reference, relative to `ios/`. */
  referencePath: string;
}

export interface InfoPlistPlan {
  path: string;
  /** Path stored in the `INFOPLIST_FILE` build setting, relative to `ios/`. */
  referencePath: string;
  contents: string;
  mainAppSchemes: string[];
  embeddedTargetCount: number;
}

export interface EntitlementsPlan {
  required: boolean;
  path: string;
  entitlements: Record<string, any>;
  syncedAppGroups: boolean;
}

export interface EmbedPlan {
  kind:
    | 'foundation-extension'
    | 'extensionkit-extension'
    | 'app-clip'
    | 'watch-content'
    | 'watch-extension'
    | 'none';
}

/**
 * When set, the apply step adds a "Bundle React Native code and images" shell
 * phase so Release embeds `main.jsbundle` into the appex/clip product.
 * `entryFile` is project-root relative (no leading `./`).
 */
export interface BundleReactNativePlan {
  entryFile: string;
}

/** Safari RN Web export into sealed `Resources/popup.js`. */
export interface SafariWebBundlePlan {
  /** Target `name` from target.config (what `export-safari --target` takes). */
  targetName: string;
  /** Project-root relative entry (no leading `./`). */
  entryFile: string;
  /** Absolute sealed popup.js path. */
  popupJsPath: string;
  /** Path relative to `ios/` for PBX references. */
  popupJsReferencePath: string;
}

export interface PodfilePlan {
  targetName: string;
  deploymentTarget: string;
  extensionType: ExtensionType;
  standalone: boolean;
  /** Link ExpoWidgets sandbox via use_expo_modules_widgets! */
  expoUiWidget?: boolean;
  excludedPackages?: string[];
  linkerTokens?: string[];
  podsRbContent?: string;
}

/**
 * The full description of one iOS target: what to write, what to change in the
 * Xcode project, and nothing about how to do it.
 */
export interface XcodeTargetPlan {
  identity: TargetIdentity;
  workspace: TargetWorkspace;
  requiresCode: boolean;
  requiresEntitlements: boolean;
  buildSettings: Record<string, string | string[]>;
  infoPlist: InfoPlistPlan;
  swiftFiles: SwiftFilePlan[];
  assets: AssetPlan;
  safari?: SafariResourcesPlan;
  /** Appex Copy Bundle Resources beyond Assets / Safari Resources. */
  bundleResources: BundleResourcePlan[];
  embed: EmbedPlan;
  /** Present for React Native targets that ship a JS `entry`. */
  bundleReactNative?: BundleReactNativePlan;
  /** Present for Safari targets with a React Native Web `entry`. */
  safariWebBundle?: SafariWebBundlePlan;
  /**
   * Present when the user folder is a synchronized root group. User Swift
   * files inside it then get no explicit file references.
   */
  synchronizedFolder?: SynchronizedFolderPlan;
  /** `ios.swiftPackages`, linked through the Frameworks phase. */
  swiftPackages: SwiftPackagePlan[];
  /** `ios.locales`: localized InfoPlist.strings. */
  locales: LocalePlan[];
}

/** Inputs every planner shares. */
export interface TargetPlanInput {
  props: IOSTargetProps;
  expoConfig: Partial<ExpoConfig> & { extra?: Record<string, any> };
  workspace: TargetWorkspace;
  paths: ProjectPaths;
  mainBuildSettings: Record<string, any>;
}
