import fs from 'node:fs';
import path from 'node:path';
import type { ProjectConfig } from '@expo/config';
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

function readJson(filePath: string): Record<string, unknown> | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<
      string,
      unknown
    >;
  } catch {
    return null;
  }
}

function expoRoot(raw: unknown): Record<string, unknown> {
  const obj = raw as Record<string, unknown> | null | undefined;
  if (obj?.expo && typeof obj.expo === 'object') {
    return obj.expo as Record<string, unknown>;
  }
  return obj ?? {};
}

let configModuleLoader: ((id: string) => unknown) | undefined;

/** Load an app config module (ESM, CJS or TS) without Node's `require`. */
function loadConfigModule(configPath: string): unknown {
  if (!configModuleLoader) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createJiti } = require('jiti') as typeof import('jiti');
    configModuleLoader = createJiti(__filename, {
      fsCache: false,
      moduleCache: false,
    });
  }
  return configModuleLoader(configPath);
}

/**
 * The `plugins` array exactly as the app config declares it.
 *
 * `getConfig({ skipPlugins: true })` drops `plugins` from `exp`, and running
 * the plugins instead would let them rewrite the config being inspected
 * (expo-targets itself adds App Groups). So read the authored list: from the
 * static config, or by evaluating the dynamic config the way Expo calls it.
 */
function readAuthoredPlugins(
  projectRoot: string,
  result: ProjectConfig
): unknown[] {
  const staticExpo = expoRoot(result.rootConfig);
  if (!result.dynamicConfigPath) {
    return Array.isArray(staticExpo.plugins) ? staticExpo.plugins : [];
  }

  let exported = loadConfigModule(result.dynamicConfigPath) as any;
  if (exported?.default !== undefined && exported.default !== null) {
    exported = exported.default;
  }
  if (typeof exported === 'function') {
    exported = exported({
      projectRoot,
      staticConfigPath: result.staticConfigPath,
      packageJsonPath: path.join(projectRoot, 'package.json'),
      config: { ...staticExpo },
    });
  }
  const dynamicExpo = expoRoot(
    exported && typeof exported === 'object' ? exported : null
  );
  return Array.isArray(dynamicExpo.plugins) ? dynamicExpo.plugins : [];
}

/** Fallback for folders without a package.json: JSON configs only. */
function loadStaticExpoConfig(projectRoot: string): Record<string, unknown> {
  for (const name of ['app.json', 'app.config.json']) {
    const root = expoRoot(readJson(path.join(projectRoot, name)));
    if (Object.keys(root).length > 0) {
      return root;
    }
  }
  return {};
}

export interface LoadedAppConfig {
  /** The resolved Expo config, with the authored `plugins` list put back. */
  exp: Record<string, unknown>;
  plugins: unknown[];
  /** Set when the app config failed to evaluate (static JSON is used instead). */
  configError?: string;
}

/**
 * Read the app config the way Expo CLI does (`@expo/config` getConfig), so
 * `app.config.{js,mjs,cjs,ts}` with `export default` or `module.exports`
 * resolve the same as in `expo prebuild`. Plugins are not run. Shared by the
 * CLI (doctor, sync, add) and Metro.
 */
export function loadAppConfig(projectRoot: string): LoadedAppConfig {
  if (!fs.existsSync(path.join(projectRoot, 'package.json'))) {
    const exp = loadStaticExpoConfig(projectRoot);
    return { exp, plugins: Array.isArray(exp.plugins) ? exp.plugins : [] };
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getConfig } =
      require('@expo/config') as typeof import('@expo/config');
    const result = getConfig(projectRoot, {
      skipSDKVersionRequirement: true,
      skipPlugins: true,
    });
    const plugins = readAuthoredPlugins(projectRoot, result);
    return {
      exp: { ...(result.exp as unknown as Record<string, unknown>), plugins },
      plugins,
    };
  } catch (error) {
    const exp = loadStaticExpoConfig(projectRoot);
    return {
      exp,
      plugins: Array.isArray(exp.plugins) ? exp.plugins : [],
      configError: error instanceof Error ? error.message : String(error),
    };
  }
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
