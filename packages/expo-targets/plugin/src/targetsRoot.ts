/**
 * Where target folders live. One owner for the `./targets` default and for
 * reading the `targetsRoot` option back out of the app config, so the plugin,
 * CLI and Metro helper all look in the same place.
 */
export const DEFAULT_TARGETS_ROOT = './targets';

const PLUGIN_NAMES = new Set([
  'expo-targets',
  'expo-targets/app.plugin',
  'expo-targets/app.plugin.js',
]);

/** `targetsRoot` from `["expo-targets", { targetsRoot }]` in `expo.plugins`. */
export function targetsRootFromPlugins(plugins: unknown): string | undefined {
  if (!Array.isArray(plugins)) {
    return;
  }
  for (const entry of plugins) {
    if (!(Array.isArray(entry) && PLUGIN_NAMES.has(entry[0]))) {
      continue;
    }
    const root = (entry[1] as { targetsRoot?: unknown } | undefined)
      ?.targetsRoot;
    if (typeof root === 'string' && root) {
      return root;
    }
  }
}

/** Explicit value, else the plugin option, else `./targets`. */
export function resolveTargetsRoot(
  explicit: string | undefined,
  expoConfig?: { plugins?: unknown } | null
): string {
  return (
    explicit ||
    targetsRootFromPlugins(expoConfig?.plugins) ||
    DEFAULT_TARGETS_ROOT
  );
}

/**
 * Read the app config the way prebuild does (`app.json`, `app.config.{js,ts}`),
 * without running plugins. `@expo/config` drops `plugins` when skipping them,
 * so the declared list comes from the static config (dynamic configs that
 * spread `config` keep it).
 */
export function loadAppConfig(projectRoot: string): {
  exp: Record<string, unknown>;
  plugins: unknown[];
} {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { getConfig } =
    require('@expo/config') as typeof import('@expo/config');
  const { exp, rootConfig } = getConfig(projectRoot, {
    skipSDKVersionRequirement: true,
    skipPlugins: true,
  });
  const root = rootConfig as {
    expo?: { plugins?: unknown };
    plugins?: unknown;
  };
  const plugins = root.expo?.plugins ?? root.plugins;
  return {
    exp: exp as unknown as Record<string, unknown>,
    plugins: Array.isArray(plugins) ? plugins : [],
  };
}

/**
 * Best-effort read of the app config's `targetsRoot` (for Metro, which has no
 * plugin options). Falls back to `./targets` when the config can't be read.
 */
export function readTargetsRoot(projectRoot: string): string {
  try {
    return resolveTargetsRoot(undefined, loadAppConfig(projectRoot));
  } catch {
    return DEFAULT_TARGETS_ROOT;
  }
}
