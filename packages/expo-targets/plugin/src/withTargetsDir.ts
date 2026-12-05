import path from 'node:path';
import process from 'node:process';
import type { ConfigPlugin } from '@expo/config-plugins';

import { withAndroidTarget } from './android/withAndroidTarget';
import { withAndroidTargetsConfig } from './android/withAndroidTargetsConfig';
import { withExpoUiAndroidWidgets } from './android/withExpoUiAndroidWidgets';
import { collectRuntimeConfigs } from './codegen/collectRuntimeConfigs';
import {
  type TargetCodegenConfig,
  writeTargetsTypesFile,
} from './codegen/typedTargets';
import { widgetKindNamesForCodegen } from './codegen/widgetKindNames';
import type { LiveActivityConfig } from './config';
import {
  companionBundleIdInputs,
  isReactNativeNativeType,
  resolveTargetAppGroup,
  resolveTargetBundleIdentifiers,
} from './domain';
import {
  ensureHostAppGroups,
  warnMissingMetroWrapper,
} from './ensureHostAppGroups';
import { ensureHostLiveActivities } from './ensureHostLiveActivities';
import { mainAppSwiftFiles } from './ios/cng/intentsCodegen';
import { withIOSTarget } from './ios/config-plugins/withIOSTarget';
import {
  type IosKindSource,
  resolveLiveActivityConfig,
  resolveLiveActivityConfigs,
} from './ios/utils/resolveIosKinds';
import { evaluateTargetConfigModule } from './loadTargetConfigModule';
import { Logger } from './logger';
import { resolveNativeUnlink } from './resolveExcludedPackages';
import { discoverTargetConfigFiles } from './targetConfigFile';
import { DEFAULT_TARGETS_ROOT } from './targetsRoot';

/**
 * Normalize Live Activity props for `withIOSTarget`. `ios.*` is spread into the
 * props, so injecting a singular `liveActivity` next to an authored
 * `ios.liveActivities` array would make the planner see both forms and reject
 * the target. Pass one canonical `liveActivities` list instead.
 */
function liveActivityProps(evaluatedConfig: { ios?: IosKindSource }): {
  liveActivity: undefined;
  liveActivities: LiveActivityConfig[] | undefined;
} {
  const liveActivities = resolveLiveActivityConfigs(evaluatedConfig);
  return {
    liveActivity: undefined,
    liveActivities: liveActivities.length > 0 ? liveActivities : undefined,
  };
}

interface EvaluatedTarget {
  config: any;
  targetPath: string;
  targetDirName: string;
}

/** Plain-string `expo.runtimeVersion` (or updates.*) for App Group sideload gates. */
export function resolveRuntimeVersionFromExpoConfig(
  expoConfig: { runtimeVersion?: unknown; updates?: unknown } | null | undefined
): string {
  const top = expoConfig?.runtimeVersion;
  if (typeof top === 'string' && top) {
    return top;
  }
  const updates = expoConfig?.updates as
    | { runtimeVersion?: unknown }
    | undefined;
  if (typeof updates?.runtimeVersion === 'string' && updates.runtimeVersion) {
    return updates.runtimeVersion;
  }
  return '';
}

/**
 * Evaluate every `target.config.*` once, up front, so the validation pass
 * and the processing pass agree on what they are looking at.
 */
function evaluateTargetConfigs(
  targetConfigFiles: string[],
  expoConfig: any
): EvaluatedTarget[] {
  return targetConfigFiles.map((targetPath) => ({
    config: evaluateTargetConfigModule(targetPath, expoConfig),
    targetPath,
    targetDirName: path.basename(path.dirname(targetPath)),
  }));
}

/**
 * `messages` and `stickers` both claim com.apple.message-payload-provider, and
 * iOS allows exactly one such extension per app.
 */
function validateMessagePayloadProviders(targets: EvaluatedTarget[]): void {
  const providers = targets
    .filter(({ config }) => config.platforms?.includes('ios') && config.type)
    .map(({ config, targetDirName }) => ({
      type: config.type,
      name: config.name || targetDirName,
    }))
    .filter((t) => t.type === 'messages' || t.type === 'stickers');

  if (providers.length <= 1) {
    return;
  }

  const typeNames = providers.map((t) => `${t.name} (${t.type})`).join(', ');
  throw new Error(
    'iOS limitation: Only one message payload provider extension is allowed per app. ' +
      `Found multiple: ${typeNames}. ` +
      `Both 'messages' and 'stickers' target types use the same extension point ` +
      '(com.apple.message-payload-provider) and cannot coexist. ' +
      'Choose either a messages app OR a stickers pack, but not both. ' +
      'See https://developer.apple.com/documentation/messages for details.'
  );
}

/**
 * Watch WidgetKit must nest under a watchOS companion in the same app.
 */
function validateWatchWidgetCompanion(targets: EvaluatedTarget[]): void {
  const iosTargets = targets.filter(
    ({ config }) => config.platforms?.includes('ios') && config.type
  );
  const hasWatchWidget = iosTargets.some(
    ({ config }) => config.type === 'watch-widget'
  );
  const hasWatch = iosTargets.some(({ config }) => config.type === 'watch');
  if (hasWatchWidget && !hasWatch) {
    throw new Error(
      'watch-widget requires a type: watch companion in the same app ' +
        '(watchOS WidgetKit must nest under a Watch .app, not the iOS host). ' +
        'Add targets/watch/ next to targets/watch-widget/.'
    );
  }
}

/**
 * Resolve every iOS target's bundle id up front so same-type siblings don't
 * collide on `<app>.<type>`, and fail early on any duplicate. Writes the
 * resolved id back into `ios.bundleIdentifier`, so every later step (Xcode, EAS credentials, runtime config) agrees.
 */
function assignBundleIdentifiers(
  targets: EvaluatedTarget[],
  mainBundleIdentifier: string | undefined
): void {
  if (!mainBundleIdentifier) {
    return;
  }
  const iosTargets = targets.filter(
    ({ config }) => config.platforms?.includes('ios') && config.type
  );
  const inputs = iosTargets.map(({ config, targetPath, targetDirName }) => ({
    type: config.type,
    name: config.name || targetDirName,
    bundleIdentifier: config.ios?.bundleIdentifier,
    source: path.relative(process.cwd(), targetPath) || targetPath,
  }));
  // Companion UI targets join the duplicate check; their ids stay derived
  // in withCompanionUiTarget.
  const companions = iosTargets.flatMap(({ config }, index) =>
    companionBundleIdInputs(config, inputs[index].name, inputs[index].source)
  );
  const ids = resolveTargetBundleIdentifiers(mainBundleIdentifier, [
    ...inputs,
    ...companions,
  ]);
  iosTargets.forEach(({ config }, index) => {
    config.ios = { ...(config.ios || {}), bundleIdentifier: ids[index] };
  });
}

/** Ensure watch companions are applied before nested watch-widget extensions.
 * Expo `withXcodeProject` mods are LIFO (last registered runs first), so we
 * register watch-widget before watch.
 */
function sortTargetsForApply(targets: EvaluatedTarget[]): EvaluatedTarget[] {
  const registerOrder: Record<string, number> = {
    'watch-widget': 0,
    watch: 1,
  };
  return [...targets].sort((a, b) => {
    const ao = registerOrder[a.config.type] ?? 50;
    const bo = registerOrder[b.config.type] ?? 50;
    if (ao !== bo) {
      return ao - bo;
    }
    return a.targetDirName.localeCompare(b.targetDirName);
  });
}

interface TargetContext {
  target: EvaluatedTarget;
  targetDirectory: string;
  targetName: string;
  appGroup?: string;
  projectRoot: string;
  logger: Logger;
}

/**
 * An `intent` target with `ios.intents.ui`, or a `wallet` target with
 * `ios.wallet.ui`, implies a second companion UI target.
 */
const withCompanionUiTarget: ConfigPlugin<{
  context: TargetContext;
  companion: 'intent-ui' | 'wallet-ui';
  runtimeConfigs: any[];
}> = (config, { context, companion, runtimeConfigs }) => {
  const { target, targetDirectory, targetName, appGroup, logger } = context;
  const evaluatedConfig = target.config;
  const parent =
    companion === 'intent-ui'
      ? evaluatedConfig.ios?.intents
      : evaluatedConfig.ios?.wallet;

  if (!parent?.ui) {
    return config;
  }

  const uiConfig = typeof parent.ui === 'object' ? parent.ui : {};
  const uiName = uiConfig.name || `${targetName}UI`;
  const displayName = `${evaluatedConfig.displayName || targetName} UI`;

  logger.log(
    `Auto-generating ${companion === 'intent-ui' ? 'Intent' : 'Wallet'} UI target: ${uiName} (from ${targetName})`
  );

  const next = withIOSTarget(config, {
    type: companion,
    name: uiName,
    displayName,
    appGroup: evaluatedConfig.appGroup,
    bundleIdentifier: uiConfig.bundleIdentifier,
    directory: targetDirectory,
    configPath: target.targetPath,
    logger,
    ...(companion === 'intent-ui'
      ? {
          intents: { intentsSupported: parent.intentsSupported || [] },
          buildSubdirectory: uiName,
        }
      : {}),
  });

  // Store the companion config for runtime access
  runtimeConfigs.push({
    type: companion,
    name: uiName,
    displayName,
    platforms: ['ios'],
    appGroup,
    hostAppGroup: resolveTargetAppGroup(undefined, config.ios?.entitlements),
  });

  return next;
};

function warnMissingRuntimeForSideload(opts: {
  evaluatedConfig: any;
  targetName: string;
  runtimeVersion: string;
  logger: Logger;
}): void {
  if (
    opts.evaluatedConfig.entry &&
    !opts.runtimeVersion &&
    isReactNativeNativeType(opts.evaluatedConfig.type)
  ) {
    opts.logger.warn(
      `expo.runtimeVersion is missing — App Group sideload for "${opts.targetName}" will never load (falls back to embedded). Set a string runtimeVersion in app.json.`
    );
  }
}

function applyIosCompanionTargets(opts: {
  config: any;
  evaluatedConfig: any;
  context: TargetContext;
  runtimeConfigs: any[];
}): any {
  let next = opts.config;
  if (opts.evaluatedConfig.type === 'intent') {
    next = withCompanionUiTarget(next, {
      context: opts.context,
      companion: 'intent-ui',
      runtimeConfigs: opts.runtimeConfigs,
    });
  }
  if (opts.evaluatedConfig.type === 'wallet') {
    next = withCompanionUiTarget(next, {
      context: opts.context,
      companion: 'wallet-ui',
      runtimeConfigs: opts.runtimeConfigs,
    });
  }
  return next;
}

function nativeUnlinkProps(
  evaluatedConfig: EvaluatedTarget['config'],
  projectRoot: string
) {
  const nativeUnlink = resolveNativeUnlink({
    type: evaluatedConfig.type,
    entry: evaluatedConfig.entry,
    excludedPackages: evaluatedConfig.excludedPackages,
    linkedPackages: evaluatedConfig.linkedPackages,
    nativeLink: evaluatedConfig.ios?.nativeLink,
    projectRoot,
  });
  return {
    excludedPackages: nativeUnlink?.packages,
    linkerTokens: nativeUnlink?.linkerTokens,
  };
}

/** `ios.displayName` lets the iOS name differ from Android's. */
function iosDisplayName(evaluatedConfig: EvaluatedTarget['config']) {
  return evaluatedConfig.ios?.displayName ?? evaluatedConfig.displayName;
}

/** Legacy SiriKit intents config, and host-only Swift for config App Intents. */
function intentProps(evaluatedConfig: EvaluatedTarget['config']) {
  const legacy = evaluatedConfig.ios?.intents;
  return {
    intents:
      evaluatedConfig.type === 'intent' && legacy
        ? {
            intentsSupported: legacy.intentsSupported || [],
            intentsRestrictedWhileLocked: legacy.intentsRestrictedWhileLocked,
          }
        : undefined,
    mainAppOnlySwift: mainAppSwiftFiles(evaluatedConfig.intents),
  };
}

const withTargetIos: ConfigPlugin<{
  context: TargetContext;
  runtimeConfigs: any[];
}> = (config, { context, runtimeConfigs }) => {
  const { target, targetDirectory, targetName, logger } = context;
  const evaluatedConfig = target.config;

  const { excludedPackages, linkerTokens } = nativeUnlinkProps(
    evaluatedConfig,
    context.projectRoot
  );

  const runtimeVersion = resolveRuntimeVersionFromExpoConfig(config);
  warnMissingRuntimeForSideload({
    evaluatedConfig,
    targetName,
    runtimeVersion,
    logger,
  });

  const iosConfig = withIOSTarget(config, {
    ...(evaluatedConfig.ios || {}),
    type: evaluatedConfig.type,
    name: targetName,
    displayName: iosDisplayName(evaluatedConfig),
    appGroup: evaluatedConfig.appGroup,
    entry: evaluatedConfig.entry,
    ui: evaluatedConfig.ui,
    ...liveActivityProps(evaluatedConfig),
    excludedPackages,
    linkerTokens,
    runtimeVersion: runtimeVersion || undefined,
    directory: targetDirectory,
    configPath: target.targetPath,
    ...intentProps(evaluatedConfig),
    logger,
  });

  return applyIosCompanionTargets({
    config: iosConfig,
    evaluatedConfig,
    context,
    runtimeConfigs,
  });
};

const withTarget: ConfigPlugin<{
  target: EvaluatedTarget;
  projectRoot: string;
  runtimeConfigs: any[];
  logger: Logger;
}> = (config, { target, projectRoot, runtimeConfigs, logger }) => {
  const { config: evaluatedConfig, targetPath, targetDirName } = target;

  if (!evaluatedConfig.name) {
    throw new Error(
      `Target in ${targetDirName} must specify 'name' property in target.config`
    );
  }

  const targetName = evaluatedConfig.name;
  logger.log(
    `Processing ${targetDirName}: type=${evaluatedConfig.type}, name=${targetName}`
  );

  const supportsIos = evaluatedConfig.platforms.includes('ios');
  const supportsAndroid = evaluatedConfig.platforms.includes('android');
  logger.log(
    `${targetDirName}: iOS=${supportsIos}, Android=${supportsAndroid}`
  );

  const targetDirectory = path.relative(projectRoot, path.dirname(targetPath));
  const appGroup = resolveTargetAppGroup(
    evaluatedConfig.appGroup,
    config.ios?.entitlements
  );
  const context: TargetContext = {
    target,
    targetDirectory,
    targetName,
    appGroup,
    projectRoot,
    logger,
  };

  let next = config;

  if (supportsIos) {
    next = withTargetIos(next, { context, runtimeConfigs });
  }

  if (supportsAndroid) {
    next = withAndroidTarget(next, {
      ...evaluatedConfig,
      directory: targetDirectory,
    });
  }

  // Store full config for runtime access (with resolved appGroup)
  runtimeConfigs.push({
    ...evaluatedConfig,
    appGroup,
    // The app's own group, so `new AppGroupStorage()` means the host group
    // even when a target uses a different one.
    hostAppGroup: resolveTargetAppGroup(undefined, config.ios?.entitlements),
    liveActivity: resolveLiveActivityConfig(evaluatedConfig),
  });

  return next;
};

function finalizeTargetsConfig(
  config: any,
  opts: {
    targets: EvaluatedTarget[];
    projectRoot: string | undefined;
    runtimeConfigs: any[];
    expoConfig: any;
  }
): any {
  let next = config;
  next.extra = {
    ...next.extra,
    targets: opts.runtimeConfigs,
  };

  const hasAndroidTarget = opts.targets.some((t) =>
    t.config.platforms?.includes('android')
  );
  if (hasAndroidTarget && opts.runtimeConfigs.length > 0) {
    next = withAndroidTargetsConfig(next, {
      runtimeConfigs: opts.runtimeConfigs,
    });
    next = withExpoUiAndroidWidgets(next, {
      targets: opts.targets.map((t) => t.config),
    });
  }

  if (opts.projectRoot) {
    const codegenConfigs: TargetCodegenConfig[] = collectRuntimeConfigs(
      opts.targets,
      opts.expoConfig
    ).map((cfg) => ({
      name: cfg.name,
      type: cfg.type,
      ios: cfg.ios,
      android: cfg.android,
      widgetKinds: widgetKindNamesForCodegen(cfg),
      liveActivity: cfg.liveActivity,
      liveActivities: cfg.liveActivities,
    }));
    writeTargetsTypesFile(opts.projectRoot, codegenConfigs);
  }

  return next;
}

function applyAllTargets(
  config: any,
  opts: {
    targets: EvaluatedTarget[];
    projectRoot: string | undefined;
    logger: Logger;
    expoConfig: any;
  }
): any {
  const runtimeConfigs: any[] = [];
  let next = config;
  for (const target of opts.targets) {
    next = withTarget(next, {
      target,
      projectRoot: opts.projectRoot ?? process.cwd(),
      runtimeConfigs,
      logger: opts.logger,
    });
  }
  return finalizeTargetsConfig(next, {
    targets: opts.targets,
    projectRoot: opts.projectRoot,
    runtimeConfigs,
    expoConfig: opts.expoConfig,
  });
}

export const withTargetsDir: ConfigPlugin<{
  targetsRoot?: string;
  debug?: boolean;
}> = (config, options) => {
  const targetsRoot = options?.targetsRoot || DEFAULT_TARGETS_ROOT;
  const logger = new Logger(options?.debug ?? false);
  const projectRoot = config._internal?.projectRoot;

  const targetConfigFiles = discoverTargetConfigFiles({
    targetsRoot,
    cwd: projectRoot,
  });

  if (targetConfigFiles.length > 0) {
    logger.logSparse(true, `Found ${targetConfigFiles.length} target(s)`);
  }

  const targets = sortTargetsForApply(
    evaluateTargetConfigs(targetConfigFiles, config)
  );
  validateMessagePayloadProviders(targets);
  validateWatchWidgetCompanion(targets);
  assignBundleIdentifiers(targets, config.ios?.bundleIdentifier);

  let next = ensureHostAppGroups(config, targets, logger);
  next = ensureHostLiveActivities(next, targets, logger);
  warnMissingMetroWrapper(projectRoot, targets, logger);

  return applyAllTargets(next, {
    targets,
    projectRoot,
    logger,
    expoConfig: config,
  });
};
