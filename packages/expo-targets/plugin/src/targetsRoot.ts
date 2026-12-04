import path from 'node:path';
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
 * so the declared list is read from the static config, or else from the raw
 * output of the dynamic config.
 */
export function loadAppConfig(projectRoot: string): {
  exp: Record<string, unknown>;
  plugins: unknown[];
} {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const expoConfig = require('@expo/config') as typeof import('@expo/config');
  const { exp, rootConfig, dynamicConfigPath } = expoConfig.getConfig(
    projectRoot,
    { skipSDKVersionRequirement: true, skipPlugins: true }
  );
  const plugins =
    pluginsOf(rootConfig) ??
    (dynamicConfigPath
      ? dynamicConfigPlugins(projectRoot, dynamicConfigPath, exp)
      : undefined);
  return {
    exp: exp as unknown as Record<string, unknown>,
    plugins: plugins ?? [],
  };
}

function pluginsOf(config: unknown): unknown[] | undefined {
  const root = config as
    | { expo?: { plugins?: unknown }; plugins?: unknown }
    | null
    | undefined;
  const plugins = root?.expo?.plugins ?? root?.plugins;
  return Array.isArray(plugins) && plugins.length > 0 ? plugins : undefined;
}

/**
 * Re-evaluate `app.config.{js,ts}` to read its `plugins` before
 * `@expo/config` strips them. Uses the same evaluator as `getConfig`; returns
 * undefined if that internal module moves.
 */
function dynamicConfigPlugins(
  projectRoot: string,
  dynamicConfigPath: string,
  exp: unknown
): unknown[] | undefined {
  try {
    const entry = require.resolve('@expo/config');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getDynamicConfig } = require(
      path.join(path.dirname(entry), 'getConfig.js')
    ) as {
      getDynamicConfig: (
        configPath: string,
        request: { projectRoot: string; config: unknown }
      ) => { config: unknown };
    };
    const { config } = getDynamicConfig(dynamicConfigPath, {
      projectRoot,
      config: exp,
    });
    return pluginsOf(config);
  } catch {}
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
