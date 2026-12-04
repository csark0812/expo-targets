import type { ExtensionType } from './types';

/**
 * Bundle identifier rules for extension targets.
 *
 * - An explicit `ios.bundleIdentifier` always wins. A leading dot makes it
 *   relative to the app (`.weather` → `com.acme.app.weather`).
 * - A target that is the only one of its type (among targets with no explicit
 *   id) gets `<app>.<type>`, e.g. `com.acme.app.share`. This is the historic
 *   default, so existing apps keep their App IDs.
 * - When several targets of one type rely on the default, each gets
 *   `<app>.<name>` instead (lowercased, non-alphanumerics removed), because
 *   `<app>.<type>` would give them all the same id.
 */

/** Bundle-id-safe segment from a target name (`Hello Expo-UI` → `helloexpo-ui`). */
export function bundleIdentifierSegmentForName(name: string): string {
  return name.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase();
}

export function resolveTargetBundleIdentifier({
  mainBundleIdentifier,
  type,
  name,
  bundleIdentifier,
  sharesTypeWithOtherDefaults = false,
}: {
  mainBundleIdentifier: string;
  type: ExtensionType;
  name: string;
  bundleIdentifier?: string;
  /** True when another target of the same type also has no explicit id. */
  sharesTypeWithOtherDefaults?: boolean;
}): string {
  if (bundleIdentifier) {
    return bundleIdentifier.startsWith('.')
      ? `${mainBundleIdentifier}${bundleIdentifier}`
      : bundleIdentifier;
  }
  const suffix = sharesTypeWithOtherDefaults
    ? bundleIdentifierSegmentForName(name)
    : type;
  return `${mainBundleIdentifier}.${suffix}`;
}

export interface BundleIdTargetInput {
  type: ExtensionType;
  name: string;
  bundleIdentifier?: string;
  /** Where the target came from, for error messages. */
  source?: string;
}

/**
 * Resolve ids for every iOS target at once, so the "same type" rule can see
 * siblings. Throws when two targets end up with the same id.
 */
export function resolveTargetBundleIdentifiers(
  mainBundleIdentifier: string,
  targets: BundleIdTargetInput[]
): string[] {
  const defaultsPerType = new Map<ExtensionType, number>();
  for (const target of targets) {
    if (!target.bundleIdentifier) {
      defaultsPerType.set(
        target.type,
        (defaultsPerType.get(target.type) ?? 0) + 1
      );
    }
  }

  const ids = targets.map((target) =>
    resolveTargetBundleIdentifier({
      mainBundleIdentifier,
      type: target.type,
      name: target.name,
      bundleIdentifier: target.bundleIdentifier,
      sharesTypeWithOtherDefaults: (defaultsPerType.get(target.type) ?? 0) > 1,
    })
  );

  const seen = new Map<string, BundleIdTargetInput>();
  ids.forEach((id, index) => {
    const target = targets[index];
    const previous = seen.get(id);
    if (previous) {
      const describe = (t: BundleIdTargetInput) =>
        `${t.name} (${t.type}${t.source ? `, ${t.source}` : ''})`;
      throw new Error(
        `Duplicate iOS bundle identifier "${id}" for targets ${describe(previous)} and ${describe(target)}. ` +
          'Set a distinct ios.bundleIdentifier in one of the target configs.'
      );
    }
    seen.set(id, target);
  });

  return ids;
}
