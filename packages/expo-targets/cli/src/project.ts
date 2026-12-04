import * as fs from 'node:fs';
import * as path from 'node:path';
import { getConfig, type ProjectConfig } from '@expo/config';
import { createJiti } from 'jiti';

import { discoverTargetConfigFiles } from './targetConfigFile';
import type { DiscoveredTarget, ProjectContext, TargetConfig } from './types';

function evaluateTargetConfigModule(
  configPath: string,
  expo: Record<string, unknown>
): TargetConfig {
  const fromSource = __dirname.endsWith(`${path.sep}src`);
  const loaderPath = path.join(
    __dirname,
    fromSource
      ? '../../plugin/src/loadTargetConfigModule.ts'
      : '../../plugin/build/loadTargetConfigModule.js'
  );
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const loaded = require(loaderPath) as {
    evaluateTargetConfigModule: (
      targetPath: string,
      expoConfig: unknown
    ) => TargetConfig;
  };
  return loaded.evaluateTargetConfigModule(configPath, expo);
}

const APP_GROUP_KEY = 'com.apple.security.application-groups';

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

function expoRoot(
  raw: Record<string, unknown> | null
): Record<string, unknown> {
  if (raw?.expo && typeof raw.expo === 'object') {
    return raw.expo as Record<string, unknown>;
  }
  return raw ?? {};
}

let configModuleLoader: ((id: string) => unknown) | undefined;

/** Load an app config module (ESM, CJS or TS) without running it through Node's `require`. */
function loadConfigModule(configPath: string): unknown {
  if (!configModuleLoader) {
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
 * the plugins instead would let them rewrite the config doctor is checking
 * (expo-targets itself adds App Groups). So read the authored list: from the
 * static config, or by evaluating the dynamic config the way Expo calls it.
 */
function readAuthoredPlugins(
  projectRoot: string,
  result: ProjectConfig
): unknown[] {
  const staticExpo = expoRoot(result.rootConfig as Record<string, unknown>);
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

/** Pre-`@expo/config` fallback for folders without a package.json: JSON only. */
function loadStaticExpoConfig(projectRoot: string): Record<string, unknown> {
  for (const name of ['app.json', 'app.config.json']) {
    const root = expoRoot(readJson(path.join(projectRoot, name)));
    if (Object.keys(root).length > 0) {
      return root;
    }
  }
  return {};
}

interface LoadedExpoConfig {
  expo: Record<string, unknown>;
  plugins: unknown[];
  configError?: string;
}

/**
 * Read the app config the way Expo CLI does (`@expo/config` getConfig), so
 * `app.config.{js,mjs,cjs,ts}` with `export default` or `module.exports`
 * resolve the same as in `expo prebuild`. Plugins are not run.
 */
function loadExpoConfig(projectRoot: string): LoadedExpoConfig {
  if (!fs.existsSync(path.join(projectRoot, 'package.json'))) {
    const expo = loadStaticExpoConfig(projectRoot);
    return {
      expo,
      plugins: Array.isArray(expo.plugins) ? expo.plugins : [],
    };
  }

  try {
    const result = getConfig(projectRoot, {
      skipSDKVersionRequirement: true,
      skipPlugins: true,
    });
    const expo = result.exp as unknown as Record<string, unknown>;
    const plugins = readAuthoredPlugins(projectRoot, result);
    return { expo: { ...expo, plugins }, plugins };
  } catch (error) {
    const expo = loadStaticExpoConfig(projectRoot);
    return {
      expo,
      plugins: Array.isArray(expo.plugins) ? expo.plugins : [],
      configError: error instanceof Error ? error.message : String(error),
    };
  }
}

function readHostAppGroups(expo: Record<string, unknown>): string[] {
  const ios = expo.ios as Record<string, unknown> | undefined;
  const entitlements = ios?.entitlements as Record<string, unknown> | undefined;
  const groups = entitlements?.[APP_GROUP_KEY];
  if (!Array.isArray(groups)) {
    return [];
  }
  return groups.filter((g): g is string => typeof g === 'string');
}

function evaluateTargetConfig(
  configPath: string,
  expo: Record<string, unknown>
): TargetConfig {
  return evaluateTargetConfigModule(configPath, expo);
}

function discoverTargets(
  projectRoot: string,
  expo: Record<string, unknown>
): DiscoveredTarget[] {
  const files = discoverTargetConfigFiles({
    targetsRoot: './targets',
    cwd: projectRoot,
  });

  return files.map((configPath) => {
    const dirName = path.basename(path.dirname(configPath));
    return {
      dirName,
      configPath,
      config: evaluateTargetConfig(configPath, expo),
    };
  });
}

export function loadProject(projectRoot: string): ProjectContext {
  const { expo, plugins, configError } = loadExpoConfig(projectRoot);
  return {
    projectRoot,
    expo,
    plugins,
    hostAppGroups: readHostAppGroups(expo),
    targets: discoverTargets(projectRoot, expo),
    ...(configError ? { configError } : {}),
  };
}
