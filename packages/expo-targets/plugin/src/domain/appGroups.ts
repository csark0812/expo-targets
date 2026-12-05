import { TYPE_CHARACTERISTICS } from './characteristics';
import type { ExtensionType } from './types';

export const APP_GROUP_ENTITLEMENT_KEY =
  'com.apple.security.application-groups';

/**
 * Whether a type gets the main app's App Groups synced into its entitlements.
 */
export function shouldUseAppGroups(type: ExtensionType): boolean {
  return TYPE_CHARACTERISTICS[type].defaultUsesAppGroups;
}

/**
 * Types that cannot build without an App Group. This is the historical
 * "required" set — a strict subset of the types that default to App Groups.
 * App Clips are opt-in: they share nothing unless the target lists a group.
 */
export const REQUIRES_APP_GROUP_TYPES: ExtensionType[] = [
  'widget',
  'share',
  'bg-download',
];

/**
 * Resolve the App Groups list for a target. An empty configured array omits
 * the entitlement (no host copy). A real `appGroup` or non-empty list wins.
 */
export function resolveApplicationGroups({
  configured,
  appGroup,
  mainAppGroups,
  inheritHost,
}: {
  configured: unknown;
  appGroup?: string;
  mainAppGroups?: unknown;
  inheritHost: boolean;
}): string[] | undefined {
  if (Array.isArray(configured)) {
    const groups = configured.filter(
      (g): g is string => typeof g === 'string' && g.length > 0
    );
    return groups.length > 0 ? groups : undefined;
  }
  if (typeof appGroup === 'string' && appGroup.length > 0) {
    return [appGroup];
  }
  if (inheritHost && Array.isArray(mainAppGroups) && mainAppGroups.length > 0) {
    return mainAppGroups.filter(
      (g): g is string => typeof g === 'string' && g.length > 0
    );
  }
}

export function omitEmptyApplicationGroups<T extends Record<string, unknown>>(
  entitlements: T
): T {
  const value = entitlements[APP_GROUP_ENTITLEMENT_KEY];
  if (!Array.isArray(value) || value.length > 0) {
    return entitlements;
  }
  const next = { ...entitlements };
  delete next[APP_GROUP_ENTITLEMENT_KEY];
  return next;
}

export function requiresAppGroup(type: ExtensionType): boolean {
  return REQUIRES_APP_GROUP_TYPES.includes(type);
}

/**
 * Types whose EAS credentials can carry App Groups. Wider than
 * `shouldUseAppGroups` on purpose: missing capabilities break builds when a
 * user hand-configures App Groups. Clips still omit unless they list a group.
 */
export const EAS_APP_GROUP_TYPES: ExtensionType[] = [
  'widget',
  'clip',
  'share',
  'bg-download',
  'messages',
  'action',
  'notification-service',
  'notification-content',
  'intent',
  'intent-ui',
];

/**
 * The group a target uses at runtime: its own `appGroup`, else the host's
 * first App Group. (Prebuild has already added `group.<bundleId>` to the host
 * when no group was configured anywhere and a target needs one.)
 */
export function resolveTargetAppGroup(
  targetAppGroup: string | undefined,
  hostEntitlements: Record<string, unknown> | undefined
): string | undefined {
  if (targetAppGroup) {
    return targetAppGroup;
  }
  const groups = hostEntitlements?.[APP_GROUP_ENTITLEMENT_KEY];
  return Array.isArray(groups) && typeof groups[0] === 'string'
    ? groups[0]
    : undefined;
}

/** The app's App Group: first configured host group, else `group.<bundleId>`. */
export function hostAppGroup(
  ios:
    | {
        bundleIdentifier?: string;
        entitlements?: Record<string, unknown>;
      }
    | undefined
): string | undefined {
  return (
    resolveTargetAppGroup(undefined, ios?.entitlements) ??
    (ios?.bundleIdentifier ? `group.${ios.bundleIdentifier}` : undefined)
  );
}

/**
 * Android has no entitlements, so an Android-only app often records no host
 * App Group. Fill one in (`group.<android.package>`) for the Android runtime
 * config, so the RemoteViews provider and JS `new AppGroupStorage()` open the
 * same SharedPreferences instead of one falling back and the other throwing.
 */
export function withAndroidHostAppGroup<T>(
  runtimeConfigs: T[],
  androidPackage: string | undefined
): T[] {
  if (!androidPackage) {
    return runtimeConfigs;
  }
  const fallback = `group.${androidPackage}`;
  return runtimeConfigs.map((entry) => {
    const record = entry as Record<string, unknown> | null;
    if (!record || typeof record !== 'object') {
      return entry;
    }
    const host = record.hostAppGroup;
    return typeof host === 'string' && host
      ? entry
      : ({ ...record, hostAppGroup: fallback } as T);
  });
}
