import { requireNativeModule } from 'expo-modules-core';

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
 * Objects and arrays are stored as JSON text, so only text that looks like a
 * JSON object/array is parsed back. Plain strings such as "123" or "true" stay
 * strings; numbers and booleans come back typed from the native store.
 */
function decodeStoredValue(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const first = value.trimStart()[0];
  if (first !== '{' && first !== '[') {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

interface SplitEntries {
  strings: Record<string, string>;
  numbers: Record<string, number>;
  bools: Record<string, boolean>;
  removed: string[];
}

function splitEntries(data: Record<string, unknown>): SplitEntries {
  const split: SplitEntries = {
    strings: {},
    numbers: {},
    bools: {},
    removed: [],
  };
  for (const [key, value] of Object.entries(data)) {
    if (value === null || value === undefined) {
      split.removed.push(key);
    } else if (typeof value === 'number') {
      split.numbers[key] = value;
    } else if (typeof value === 'boolean') {
      split.bools[key] = value;
    } else if (typeof value === 'string') {
      split.strings[key] = value;
    } else {
      split.strings[key] = JSON.stringify(value);
    }
  }
  return split;
}

export class AppGroupStorage {
  constructor(
    private readonly appGroup: string,
    private readonly targetName?: string
  ) {}

  set(key: string, value: any) {
    this.setData({ [key]: value });
  }

  get<T = any>(key: string): T | null {
    try {
      const value = ExpoTargetsStorageModule.getValue
        ? ExpoTargetsStorageModule.getValue(key, this.appGroup, this.targetName)
        : ExpoTargetsStorageModule.get(key, this.appGroup, this.targetName);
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
    ExpoTargetsStorageModule.remove(key, this.appGroup, this.targetName);
  }

  clear() {
    ExpoTargetsStorageModule.clearAll(this.appGroup, this.targetName);
  }

  /** Write all keys in one native call (one disk commit on Android). */
  setData(data: Record<string, any>) {
    const { strings, numbers, bools, removed } = splitEntries(data);
    for (const key of removed) {
      ExpoTargetsStorageModule.remove(key, this.appGroup, this.targetName);
    }
    if (ExpoTargetsStorageModule.setMany) {
      ExpoTargetsStorageModule.setMany(
        strings,
        numbers,
        bools,
        this.appGroup,
        this.targetName
      );
      return;
    }
    // Older native module: per-key writes.
    for (const [key, value] of Object.entries(strings)) {
      ExpoTargetsStorageModule.setString(
        key,
        value,
        this.appGroup,
        this.targetName
      );
    }
    for (const [key, value] of Object.entries({ ...numbers, ...bools })) {
      ExpoTargetsStorageModule.setInt(
        key,
        Math.floor(Number(value)),
        this.appGroup,
        this.targetName
      );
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

/** A misconfigured App Group otherwise looks exactly like empty data. */
function warnStorageError(op: string, error: unknown) {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.warn(`[expo-targets] AppGroupStorage.${op} failed:`, error);
  }
}

export function refreshAllTargets() {
  ExpoTargetsStorageModule.refreshTarget(undefined);
}

export function clearSharedData(appGroup: string) {
  const storage = new AppGroupStorage(appGroup);
  storage.clear();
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
