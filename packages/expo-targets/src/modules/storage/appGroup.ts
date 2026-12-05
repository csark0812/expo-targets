/**
 * The app's App Group from the runtime targets config: the host group
 * prebuild recorded (`hostAppGroup`), else the first target's resolved
 * `appGroup` (configs from older prebuilds). Pure, for tests without natives.
 */
export function appGroupFromTargets(targets: unknown[]): string {
  for (const target of targets) {
    const host = (target as { hostAppGroup?: unknown } | null)?.hostAppGroup;
    if (typeof host === 'string' && host) {
      return host;
    }
  }
  for (const target of targets) {
    const group = (target as { appGroup?: unknown } | null)?.appGroup;
    if (typeof group === 'string' && group) {
      return group;
    }
  }
  throw new Error(
    '[expo-targets] No App Group found in the targets config. Pass one to ' +
      'AppGroupStorage, or add a target and run prebuild.'
  );
}
