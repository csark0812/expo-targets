import type { ExtensionType } from './types';

/**
 * Bundle identifier rules for extension targets.
 *
 * - An explicit `ios.bundleIdentifier` always wins. A leading dot makes it
 *   relative to the app (`.weather` → `com.acme.app.weather`).
 * - Otherwise a target gets `<app>.<type>`, e.g. `com.acme.app.share`. This
 *   is the historic default, so existing apps keep their App IDs.
 * - Two targets of one type cannot both use the default. Instead of renaming
 *   either (which would silently change a shipped extension's App ID),
 *   resolution fails and names the explicit id to add to the new one.
 */

/** Bundle-id-safe segment from a target name (`Hello Expo-UI` → `helloexpo-ui`). */
export function bundleIdentifierSegmentForName(name: string): string {
  return name.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase();
}

export function resolveTargetBundleIdentifier({
  mainBundleIdentifier,
  type,
  bundleIdentifier,
}: {
  mainBundleIdentifier: string;
  type: ExtensionType;
  bundleIdentifier?: string;
}): string {
  if (bundleIdentifier) {
    return bundleIdentifier.startsWith('.')
      ? `${mainBundleIdentifier}${bundleIdentifier}`
      : bundleIdentifier;
  }
  return `${mainBundleIdentifier}.${type}`;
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
  const defaultsPerType = new Map<ExtensionType, BundleIdTargetInput[]>();
  for (const target of targets) {
    if (!target.bundleIdentifier) {
      defaultsPerType.set(target.type, [
        ...(defaultsPerType.get(target.type) ?? []),
        target,
      ]);
    }
  }
  for (const [type, siblings] of defaultsPerType) {
    if (siblings.length > 1) {
      throw new Error(
        sharedDefaultMessage(mainBundleIdentifier, type, siblings)
      );
    }
  }

  const ids = targets.map((target) =>
    resolveTargetBundleIdentifier({
      mainBundleIdentifier,
      type: target.type,
      bundleIdentifier: target.bundleIdentifier,
    })
  );

  const seen = new Map<string, BundleIdTargetInput>();
  ids.forEach((id, index) => {
    const target = targets[index];
    const previous = seen.get(id);
    if (previous) {
      throw new Error(
        `Duplicate iOS bundle identifier "${id}" for targets ${describe(previous)} and ${describe(target)}. ` +
          'Set a distinct ios.bundleIdentifier in one of the target configs.'
      );
    }
    seen.set(id, target);
  });

  return ids;
}

function describe(target: BundleIdTargetInput): string {
  return `${target.name} (${target.type}${target.source ? `, ${target.source}` : ''})`;
}

function sharedDefaultMessage(
  mainBundleIdentifier: string,
  type: ExtensionType,
  siblings: BundleIdTargetInput[]
): string {
  const suggestions = siblings.slice(1).map((target) => {
    const segment = bundleIdentifierSegmentForName(target.name) || `${type}2`;
    return `  ${describe(target)}: "ios": { "bundleIdentifier": ".${segment}" }`;
  });
  return (
    `${siblings.length} ${type} targets would all get "${mainBundleIdentifier}.${type}": ` +
    `${siblings.map(describe).join(', ')}. ` +
    `Keep the one that already shipped on the default and give the others an explicit id, e.g.\n${suggestions.join('\n')}`
  );
}
