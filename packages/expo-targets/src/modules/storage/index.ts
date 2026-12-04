import { requireNativeModule } from 'expo';
import Constants from 'expo-constants';
import { appGroupFromTargets } from './appGroup';

import { decodeStoredValue, splitEntries } from './codec';

type NativeStorage = {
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
  /** Batch write; values pre-split by JS type so each keeps its native type. */
  setMany?: (
    strings: Record<string, string>,
    numbers: Record<string, number>,
    bools: Record<string, boolean>,
    suite: string | null,
    targetName?: string
  ) => void;
  remove: (key: string, suite: string | null, targetName?: string) => void;
  /** Typed read (number / boolean / string). */
  getValue?: (
    key: string,
    suite: string | null,
    targetName?: string
  ) => unknown;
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

/**
 * Resolved on first use, not at import: importing `expo-targets` (e.g. on web,
 * or just for `createTarget`) must not require the native module.
 */
function native(): NativeStorage {
  return requireNativeModule('ExpoTargetsStorage') as NativeStorage;
}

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
    this.setData({ [key]: value });
  }

  get<T = any>(key: string): T | null {
    try {
      const mod = native();
      const value = mod.getValue
        ? mod.getValue(key, this.appGroup, this.targetName)
        : mod.get(key, this.appGroup, this.targetName);
      if (value === null || value === undefined) {
        return null;
      }
      return decodeStoredValue(value) as T;
    } catch (error) {
      warnStorageError('get', error);
      return null;
    }
  }

  remove(key: string) {
    native().remove(key, this.appGroup, this.targetName);
  }

  clear() {
    native().clearAll(this.appGroup, this.targetName);
  }

  /** Write all keys in one native call (one disk commit on Android). */
  setData(data: Record<string, any>) {
    const { strings, numbers, bools, removed } = splitEntries(data);
    for (const key of removed) {
      native().remove(key, this.appGroup, this.targetName);
    }
    const mod = native();
    if (mod.setMany) {
      mod.setMany(strings, numbers, bools, this.appGroup, this.targetName);
      return;
    }
    // Older native module: per-key writes.
    for (const [key, value] of Object.entries(strings)) {
      native().setString(key, value, this.appGroup, this.targetName);
    }
    for (const [key, value] of Object.entries({ ...numbers, ...bools })) {
      native().setInt(
        key,
        Math.floor(Number(value)),
        this.appGroup,
        this.targetName
      );
    }
  }

  getData<T extends Record<string, any>>(): T {
    try {
      const rawData = native().getAllData(this.appGroup, this.targetName);
      if (!rawData || typeof rawData !== 'object') {
        return {} as T;
      }
      const parsedData: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(rawData)) {
        parsedData[key] = decodeStoredValue(value);
      }
      return parsedData as T;
    } catch (error) {
      warnStorageError('getData', error);
      return {} as T;
    }
  }

  getKeys(): string[] {
    try {
      return native().getAllKeys(this.appGroup, this.targetName);
    } catch {
      return [];
    }
  }

  refresh(targetName?: string) {
    native().refreshTarget(targetName ?? this.targetName);
  }
}

/** A misconfigured App Group otherwise looks exactly like empty data. */
function warnStorageError(op: string, error: unknown) {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.warn(`[expo-targets] AppGroupStorage.${op} failed:`, error);
  }
}

export function refreshAllTargets() {
  native().refreshTarget(undefined);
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
    return native().getTargetsConfig();
  } catch {
    return null;
  }
}

/** True inside an iOS .appex (share/action/…). */
export function isAppExtension(): boolean {
  try {
    return native().isAppExtension?.() ?? false;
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
    return native().prepareVpn?.() ?? 'unavailable';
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
    return native().requestPinWidget?.(targetName) ?? 'unsupported';
  } catch {
    return 'unavailable';
  }
}

/** Android: live App Widget instance count for a target (0 on iOS). */
export function getHostedWidgetCount(targetName: string): number {
  try {
    return native().getHostedWidgetCount?.(targetName) ?? 0;
  } catch {
    return 0;
  }
}
