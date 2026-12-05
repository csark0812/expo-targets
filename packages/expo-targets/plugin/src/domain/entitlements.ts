import {
  APP_GROUP_ENTITLEMENT_KEY,
  EAS_APP_GROUP_TYPES,
  omitEmptyApplicationGroups,
  resolveApplicationGroups,
  shouldUseAppGroups,
} from './appGroups';
import type { ExtensionType } from './types';

const ASSOCIATED_DOMAINS_KEY = 'com.apple.developer.associated-domains';
const PAYMENT_PASS_KEY = 'com.apple.developer.payment-pass-provisioning';
export const KEYCHAIN_GROUPS_KEY = 'keychain-access-groups';
export const APS_ENVIRONMENT_KEY = 'aps-environment';

/**
 * The one entitlements rule for an extension target. The Xcode
 * `generated.entitlements` file and EAS credentials both come from here;
 * EAS gets the same set minus restricted capabilities it cannot provision.
 *
 * - App Groups: explicit list (an empty list means none), else `appGroup`,
 *   else the host's groups for types that share them by default. EAS only
 *   inherits host groups for `EAS_APP_GROUP_TYPES`.
 * - App Clips: parent app id, on-demand install, and the host's `applinks:`
 *   domains rewritten to `appclips:` unless the clip lists its own domains.
 * - Wallet: payment pass provisioning (restricted, so never sent to EAS).
 * - Keychain sharing (`ios.keychainSharing`): the host's keychain access
 *   groups, else the host's own app id group, unless the target lists its own.
 * - Widget push (`ios.widgetPush`): `aps-environment`, from the target's own
 *   entitlements, else the host's, else `development`.
 */
export function resolveTargetEntitlements({
  type,
  configured,
  appGroup,
  mainBundleIdentifier,
  mainEntitlements,
  keychainSharing = false,
  widgetPush = false,
  forEas = false,
}: {
  type: ExtensionType;
  configured?: Record<string, any>;
  appGroup?: string;
  mainBundleIdentifier?: string;
  mainEntitlements?: Record<string, any>;
  keychainSharing?: boolean;
  widgetPush?: boolean;
  forEas?: boolean;
}): Record<string, any> {
  const entitlements: Record<string, any> = { ...(configured || {}) };
  applyAppGroups(entitlements, {
    type,
    appGroup,
    mainAppGroups: mainEntitlements?.[APP_GROUP_ENTITLEMENT_KEY],
    forEas,
  });
  if (type === 'clip' && mainBundleIdentifier) {
    applyAppClip(entitlements, mainBundleIdentifier, mainEntitlements);
  }
  if (type === 'wallet' || type === 'wallet-ui') {
    applyPaymentPass(entitlements, forEas);
  }
  if (keychainSharing) {
    applyKeychainSharing(entitlements, mainBundleIdentifier, mainEntitlements);
  }
  if (widgetPush && type === 'widget' && !entitlements[APS_ENVIRONMENT_KEY]) {
    entitlements[APS_ENVIRONMENT_KEY] =
      mainEntitlements?.[APS_ENVIRONMENT_KEY] ?? 'development';
  }
  return omitEmptyApplicationGroups(entitlements);
}

/**
 * Share the host's keychain. Without its own `keychain-access-groups`, an app
 * stores items under its app id, so that id is the group to join.
 */
function applyKeychainSharing(
  entitlements: Record<string, any>,
  mainBundleIdentifier: string | undefined,
  mainEntitlements: Record<string, any> | undefined
): void {
  if (entitlements[KEYCHAIN_GROUPS_KEY]) {
    return;
  }
  const hostGroups = mainEntitlements?.[KEYCHAIN_GROUPS_KEY];
  if (Array.isArray(hostGroups) && hostGroups.length > 0) {
    entitlements[KEYCHAIN_GROUPS_KEY] = [...hostGroups];
  } else if (mainBundleIdentifier) {
    entitlements[KEYCHAIN_GROUPS_KEY] = [
      `$(AppIdentifierPrefix)${mainBundleIdentifier}`,
    ];
  }
}

function applyAppGroups(
  entitlements: Record<string, any>,
  opts: {
    type: ExtensionType;
    appGroup?: string;
    mainAppGroups: unknown;
    forEas: boolean;
  }
): void {
  const groups = resolveApplicationGroups({
    configured: entitlements[APP_GROUP_ENTITLEMENT_KEY],
    appGroup: opts.appGroup,
    mainAppGroups: opts.mainAppGroups,
    inheritHost:
      shouldUseAppGroups(opts.type) &&
      (!opts.forEas || EAS_APP_GROUP_TYPES.includes(opts.type)),
  });
  if (groups && groups.length > 0) {
    entitlements[APP_GROUP_ENTITLEMENT_KEY] = groups;
  } else {
    delete entitlements[APP_GROUP_ENTITLEMENT_KEY];
  }
}

function applyAppClip(
  entitlements: Record<string, any>,
  mainBundleIdentifier: string,
  mainEntitlements: Record<string, any> | undefined
): void {
  entitlements['com.apple.developer.parent-application-identifiers'] = [
    `$(AppIdentifierPrefix)${mainBundleIdentifier}`,
  ];
  entitlements['com.apple.developer.on-demand-install-capable'] = true;
  if (entitlements[ASSOCIATED_DOMAINS_KEY]) {
    return;
  }
  const clipDomains = appClipDomains(
    mainEntitlements?.[ASSOCIATED_DOMAINS_KEY]
  );
  if (clipDomains.length > 0) {
    entitlements[ASSOCIATED_DOMAINS_KEY] = clipDomains;
  }
}

/** Restricted capability: written to the file, never sent to EAS. */
function applyPaymentPass(
  entitlements: Record<string, any>,
  forEas: boolean
): void {
  if (forEas) {
    delete entitlements[PAYMENT_PASS_KEY];
  } else {
    entitlements[PAYMENT_PASS_KEY] = true;
  }
}

/** Host `applinks:example.com` → clip `appclips:example.com`. */
export function appClipDomains(associatedDomains: unknown): string[] {
  if (!Array.isArray(associatedDomains)) {
    return [];
  }
  return associatedDomains
    .map((domain) =>
      typeof domain === 'string' ? domain.match(/^applinks:(.+)$/) : null
    )
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map((match) => `appclips:${match[1]}`);
}
