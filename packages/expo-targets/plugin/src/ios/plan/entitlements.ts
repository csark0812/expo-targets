import type { ExtensionType } from '../../domain';
import {
  APP_GROUP_ENTITLEMENT_KEY,
  resolveTargetEntitlements,
  shouldUseAppGroups,
  TYPE_CHARACTERISTICS,
} from '../../domain';
import * as Paths from '../utils/paths';
import type { EntitlementsPlan } from './types';

/**
 * Plan the target's `generated.entitlements` contents (see
 * `domain/entitlements.ts` for the rules, shared with EAS credentials).
 *
 * Asset-only targets get `required: false` and are skipped by the applier.
 */
export function planEntitlements({
  type,
  entitlements: configured,
  appGroup,
  mainBundleIdentifier,
  mainAppGroups,
  mainEntitlements,
  keychainSharing,
  widgetPush,
  paths,
}: {
  type: ExtensionType;
  entitlements?: Record<string, any>;
  appGroup?: string;
  mainBundleIdentifier?: string;
  mainAppGroups?: string[];
  mainEntitlements?: Record<string, any>;
  keychainSharing?: boolean;
  widgetPush?: boolean;
  paths: {
    platformProjectRoot: string;
    projectName: string;
    productName: string;
  };
}): EntitlementsPlan {
  const entitlementsPath = Paths.getTargetEntitlementsPath(paths);
  const required = TYPE_CHARACTERISTICS[type].requiresEntitlements;

  if (!required) {
    return {
      required,
      path: entitlementsPath,
      entitlements: {},
      syncedAppGroups: false,
    };
  }

  const host = {
    ...(mainEntitlements || {}),
    ...(mainAppGroups ? { [APP_GROUP_ENTITLEMENT_KEY]: mainAppGroups } : {}),
  };
  const entitlements = resolveTargetEntitlements({
    type,
    configured,
    appGroup,
    mainBundleIdentifier,
    mainEntitlements: host,
    keychainSharing,
    widgetPush,
  });

  const hostGroups = host[APP_GROUP_ENTITLEMENT_KEY];
  return {
    required,
    path: entitlementsPath,
    entitlements,
    syncedAppGroups: Boolean(
      shouldUseAppGroups(type) &&
        Array.isArray(hostGroups) &&
        hostGroups.length > 0 &&
        entitlements[APP_GROUP_ENTITLEMENT_KEY]
    ),
  };
}
