import Constants from 'expo-constants';
import { requireNativeModule } from 'expo-modules-core';
import { appGroupFromTargets } from './appGroup';

const ExpoTargetsStorageModule = requireNativeModule('ExpoTargetsStorage') as {
  setInt: (
    key: string,
    value: number,
    suite: string | null,
    targetName?: string
  ) => void;
  setString: (
    key: string,
    value: string,
    suite: string | null,
    targetName?: string
  ) => void;
  remove: (key: string, suite: string | null, targetName?: string) => void;
  get: (
    key: string,
    suite: string | null,
    targetName?: string
  ) => string | null;
  getAllData: (
    suite: string | null,
    targetName?: string
  ) => Record<string, unknown>;
  getAllKeys: (suite: string | null, targetName?: string) => string[];
  clearAll: (suite: string | null, targetName?: string) => void;
  refreshTarget: (name?: string | null) => void;
  getTargetsConfig: () => unknown[] | null;
  isAppExtension?: () => boolean;
  /** Android: start VpnService.prepare consent UI when needed. */
  prepareVpn?: () => string;
  /** Android: show system pin sheet for a widget target, provider name, or FQCN. */
  requestPinWidget?: (targetName: string) => string;
  /** Android: count of live App Widget instances for a target. */
  getHostedWidgetCount?: (targetName: string) => number;
};

export class AppGroupStorage {
  private resolvedAppGroup?: string;

  /**
   * @param appGroup App Group suite. Defaults to the app's group (the one
   *   prebuild gives every target that doesn't name its own), looked up on
   *   first use.
   * @param targetName Optional key namespace (`<targetName>:<key>`), the same
   *   one `createTarget(name).storage` uses.
   */
  constructor(
    private readonly explicitAppGroup?: string,
    private readonly targetName?: string
  ) {}

  private get appGroup(): string {
    this.resolvedAppGroup ??= this.explicitAppGroup ?? defaultAppGroup();
    return this.resolvedAppGroup;
  }

  set(key: string, value: any) {
    if (value === null || value === undefined) {
      ExpoTargetsStorageModule.remove(key, this.appGroup, this.targetName);
    } else if (typeof value === 'number') {
      ExpoTargetsStorageModule.setInt(
        key,
        Math.floor(value),
        this.appGroup,
        this.targetName
      );
    } else if (typeof value === 'string') {
      ExpoTargetsStorageModule.setString(
        key,
        value,
        this.appGroup,
        this.targetName
      );
    } else if (typeof value === 'boolean') {
      ExpoTargetsStorageModule.setInt(
        key,
        value ? 1 : 0,
        this.appGroup,
        this.targetName
      );
    } else if (Array.isArray(value)) {
      ExpoTargetsStorageModule.setString(
        key,
        JSON.stringify(value),
        this.appGroup,
        this.targetName
      );
    } else {
      ExpoTargetsStorageModule.setString(
        key,
        JSON.stringify(value),
        this.appGroup,
        this.targetName
      );
    }
  }

  get<T = any>(key: string): T | null {
    try {
      const value = ExpoTargetsStorageModule.get(
        key,
        this.appGroup,
        this.targetName
      );
      if (value === null || value === undefined) {
        return null;
      }

      if (typeof value === 'string') {
        try {
          return JSON.parse(value) as T;
        } catch {
          return value as T;
        }
      }

      return value as T;
    } catch {
      return null;
    }
  }

  remove(key: string) {
    ExpoTargetsStorageModule.remove(key, this.appGroup, this.targetName);
  }

  clear() {
    ExpoTargetsStorageModule.clearAll(this.appGroup, this.targetName);
  }

  setData(data: Record<string, any>) {
    for (const [key, value] of Object.entries(data)) {
      this.set(key, value);
    }
  }

  getData<T extends Record<string, any>>(): T {
    try {
      const rawData = ExpoTargetsStorageModule.getAllData(
        this.appGroup,
        this.targetName
      );
      if (!rawData || typeof rawData !== 'object') {
        return {} as T;
      }

      const parsedData: Record<string, any> = {};

      for (const [key, value] of Object.entries(rawData)) {
        if (typeof value === 'string') {
          try {
            parsedData[key] = JSON.parse(value);
          } catch {
            parsedData[key] = value;
          }
        } else {
          parsedData[key] = value;
        }
      }

      return parsedData as T;
    } catch {
      return {} as T;
    }
  }

  getKeys(): string[] {
    try {
      return ExpoTargetsStorageModule.getAllKeys(
        this.appGroup,
        this.targetName
      );
    } catch {
      return [];
    }
  }

  refresh(targetName?: string) {
    ExpoTargetsStorageModule.refreshTarget(targetName ?? this.targetName);
  }
}

export function refreshAllTargets() {
  ExpoTargetsStorageModule.refreshTarget(undefined);
}

export function clearSharedData(appGroup?: string) {
  const storage = new AppGroupStorage(appGroup);
  storage.clear();
}

/**
 * Targets config written by prebuild: `expo.extra.targets` in the app, or the
 * copy bundled into the extension / Android assets.
 */
export function readRuntimeTargets(): any[] {
  const fromExpo = Constants.expoConfig?.extra?.targets as any[] | undefined;
  if (fromExpo && fromExpo.length > 0) {
    return fromExpo;
  }
  return getTargetsConfigFromBundle() ?? [];
}

/** The app's App Group (see `appGroupFromTargets`). */
export function defaultAppGroup(): string {
  return appGroupFromTargets(readRuntimeTargets());
}

export function getTargetsConfigFromBundle(): any[] | null {
  try {
    return ExpoTargetsStorageModule.getTargetsConfig();
  } catch {
    return null;
  }
}

/** True inside an iOS .appex (share/action/…). */
export function isAppExtension(): boolean {
  try {
    return ExpoTargetsStorageModule.isAppExtension?.() ?? false;
  } catch {
    return false;
  }
}

/**
 * Android host: show VpnService.prepare consent UI when required.
 * Returns `consent-shown` | `already-consented` | `unavailable`.
 */
export function prepareVpnConsent(): string {
  try {
    return ExpoTargetsStorageModule.prepareVpn?.() ?? 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/**
 * Android host: request the launcher pin sheet for a Glance widget target.
 * Returns `requested` | `already-hosted` | `unsupported` | `unknown-target` |
 * `no-activity` | `failed`.
 */
export function requestPinWidget(targetName: string): string {
  try {
    return (
      ExpoTargetsStorageModule.requestPinWidget?.(targetName) ?? 'unsupported'
    );
  } catch {
    return 'unavailable';
  }
}

/** Android: live App Widget instance count for a target (0 on iOS). */
export function getHostedWidgetCount(targetName: string): number {
  try {
    return ExpoTargetsStorageModule.getHostedWidgetCount?.(targetName) ?? 0;
  } catch {
    return 0;
  }
}
