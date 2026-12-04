import * as path from 'node:path';
import { APP_GROUP_ENTITLEMENT_KEY } from '../../plugin/build/domain';
import { discoverTargetConfigFiles } from '../../plugin/build/targetConfigFile';
import {
  loadAppConfig,
  resolveTargetsRoot,
} from '../../plugin/build/targetsRoot';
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

function readHostAppGroups(expo: Record<string, unknown>): string[] {
  const ios = expo.ios as Record<string, unknown> | undefined;
  const entitlements = ios?.entitlements as Record<string, unknown> | undefined;
  const groups = entitlements?.[APP_GROUP_ENTITLEMENT_KEY];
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
  targetsRoot: string,
  expo: Record<string, unknown>
): DiscoveredTarget[] {
  const files = discoverTargetConfigFiles({ targetsRoot, cwd: projectRoot });

  return files.map((configPath) => {
    const dirName = path.basename(path.dirname(configPath));
    return {
      dirName,
      configPath,
      config: evaluateTargetConfig(configPath, expo),
    };
  });
}

export function loadProject(
  projectRoot: string,
  options: { targetsRoot?: string } = {}
): ProjectContext {
  const { exp: expo, plugins, configError } = loadAppConfig(projectRoot);
  const targetsRoot = resolveTargetsRoot(options.targetsRoot, { plugins });
  return {
    projectRoot,
    targetsRoot,
    expo,
    plugins,
    hostAppGroups: readHostAppGroups(expo),
    targets: discoverTargets(projectRoot, targetsRoot, expo),
    ...(configError ? { configError } : {}),
  };
}
