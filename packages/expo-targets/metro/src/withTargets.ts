import * as fs from 'node:fs';
import * as path from 'node:path';
import process from 'node:process';
import type { MetroConfig } from 'metro-config';

import { readTargetsRoot } from '../../plugin/build/targetsRoot';
import { parseScriptTargetConfig } from './parseScriptConfig';

export interface TargetConfig {
  name: string;
  entry?: string;
}

export interface ScanResult {
  entryMap: Map<string, string>;
  warnings: string[];
}

const TARGET_CONFIG_FILES = [
  'target.config.json',
  'target.config.ts',
  'target.config.js',
  'expo-target.config.json',
  'expo-target.config.ts',
  'expo-target.config.js',
] as const;

function readTargetConfig(configPath: string): TargetConfig {
  const source = fs.readFileSync(configPath, 'utf-8');
  if (configPath.endsWith('.json')) {
    return JSON.parse(source) as TargetConfig;
  }
  const parsed = parseScriptTargetConfig(source);
  if (!parsed) {
    throw new Error('expected export default or module.exports config object');
  }
  return { name: parsed.name ?? '', entry: parsed.entry };
}

function loadTargetConfig(
  configPath: string,
  dirName: string,
  warnings: string[]
): TargetConfig | undefined {
  try {
    return readTargetConfig(configPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const fileName = path.basename(configPath);
    warnings.push(
      `[expo-targets/metro] targets/${dirName}: invalid ${fileName} (${message})`
    );
  }
}

function resolveTargetConfigFile(targetDir: string): string | undefined {
  for (const name of TARGET_CONFIG_FILES) {
    const candidate = path.join(targetDir, name);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
}

function registerTargetEntry(opts: {
  projectRoot: string;
  dirName: string;
  config: TargetConfig;
  entryMap: Map<string, string>;
  warnings: string[];
}): void {
  const { projectRoot, dirName, config, entryMap, warnings } = opts;
  if (!config.entry) {
    return;
  }

  if (!config.name) {
    warnings.push(
      `[expo-targets/metro] targets/${dirName}: config has "entry" but missing "name"`
    );
  }

  const entryPath = path.resolve(projectRoot, config.entry);
  if (!fs.existsSync(entryPath)) {
    warnings.push(
      `[expo-targets/metro] targets/${dirName}: entry "${config.entry}" does not exist (resolved: ${entryPath})`
    );
    return;
  }

  const bundleRoot = config.entry
    .replace(/^\.\//, '')
    .replace(/\.(tsx?|jsx?)$/, '');
  entryMap.set(bundleRoot, entryPath);
}

/**
 * Scan each target's target.config.json / .ts / .js for RN entry fields.
 * Exported for tests and tooling.
 */
export function scanTargetsDirectory(
  projectRoot: string,
  targetsRoot: string = readTargetsRoot(projectRoot)
): ScanResult {
  const targetsDir = path.resolve(projectRoot, targetsRoot);
  const entryMap = new Map<string, string>();
  const warnings: string[] = [];

  if (!fs.existsSync(targetsDir)) {
    return { entryMap, warnings };
  }

  for (const dir of fs.readdirSync(targetsDir, { withFileTypes: true })) {
    if (!dir.isDirectory()) {
      continue;
    }

    const configPath = resolveTargetConfigFile(path.join(targetsDir, dir.name));
    if (!configPath) {
      continue;
    }

    const config = loadTargetConfig(configPath, dir.name, warnings);
    if (config) {
      registerTargetEntry({
        projectRoot,
        dirName: dir.name,
        config,
        entryMap,
        warnings,
      });
    }
  }

  return { entryMap, warnings };
}

function logScanSummary(
  entryMap: Map<string, string>,
  warnings: string[]
): void {
  for (const warning of warnings) {
    console.warn(warning);
  }
  if (entryMap.size === 0) {
    return;
  }
  const roots = [...new Set(entryMap.values())];
  const noun = roots.length === 1 ? 'y' : 'ies';
  console.log(
    `[expo-targets/metro] Resolved ${roots.length} RN extension entr${noun}`
  );
}

function packagedExtensionBundleAssetsPath(): string {
  return path.join(__dirname, '..', '..', 'extension-bundle-assets.js');
}

function resolveExtensionBundleAssets(projectRoot: string): {
  type: 'sourceFile';
  filePath: string;
} {
  const extensionAssets = path.join(
    projectRoot,
    'assets',
    'expo-targets',
    'extensionBundleModules.js'
  );
  if (fs.existsSync(extensionAssets)) {
    return { type: 'sourceFile', filePath: extensionAssets };
  }
  return {
    type: 'sourceFile',
    filePath: packagedExtensionBundleAssetsPath(),
  };
}

function createTargetsResolveRequest(
  projectRoot: string,
  entryMap: Map<string, string>,
  previousResolveRequest?: NonNullable<
    MetroConfig['resolver']
  >['resolveRequest']
) {
  return (context: any, moduleName: string, platform: string | null) => {
    if (
      moduleName === 'expo-targets/extension-bundle-assets' ||
      moduleName === 'expo-targets/extension-bundle-assets.js'
    ) {
      return resolveExtensionBundleAssets(projectRoot);
    }

    const entryKey = moduleName.replace(/^\.\//, '');
    const entryPath = entryMap.get(entryKey);
    if (entryPath) {
      return { type: 'sourceFile' as const, filePath: entryPath };
    }

    if (previousResolveRequest) {
      return previousResolveRequest(context, moduleName, platform);
    }

    return context.resolveRequest(context, moduleName, platform);
  };
}

export function withTargets(
  metroConfig: MetroConfig,
  options?: { projectRoot?: string; targetsRoot?: string; silent?: boolean }
): MetroConfig {
  // getDefaultConfig(__dirname) sets projectRoot, so most apps pass nothing.
  const projectRoot =
    options?.projectRoot || metroConfig.projectRoot || process.cwd();
  const { entryMap, warnings } = scanTargetsDirectory(
    projectRoot,
    options?.targetsRoot
  );

  if (!options?.silent) {
    logScanSummary(entryMap, warnings);
  }

  const previousResolveRequest = metroConfig.resolver?.resolveRequest;
  const assetExts = metroConfig.resolver?.assetExts
    ? [...metroConfig.resolver.assetExts]
    : undefined;
  if (assetExts && !assetExts.includes('jsbundle')) {
    assetExts.push('jsbundle');
  }

  return {
    ...metroConfig,
    resolver: {
      ...metroConfig.resolver,
      ...(assetExts ? { assetExts } : {}),
      resolveRequest: createTargetsResolveRequest(
        projectRoot,
        entryMap,
        previousResolveRequest
      ),
    },
  };
}

let metroAliasWarned = false;

/** @deprecated Use `withTargets` instead. */
export function withTargetsMetro(
  metroConfig: MetroConfig,
  options?: { projectRoot?: string; silent?: boolean }
): MetroConfig {
  if (!metroAliasWarned) {
    metroAliasWarned = true;
    console.warn(
      '[expo-targets/metro] withTargetsMetro is deprecated; use withTargets instead'
    );
  }
  return withTargets(metroConfig, options);
}
