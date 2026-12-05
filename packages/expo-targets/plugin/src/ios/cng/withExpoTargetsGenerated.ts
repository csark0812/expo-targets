import fs from 'node:fs';
import path from 'node:path';
import {
  type ConfigPlugin,
  withDangerousMod,
  withXcodeProject,
} from '@expo/config-plugins';

import type {
  AppIntentHostConfig,
  AppShortcutConfig,
  FocusFilterConfig,
  TargetConfig,
} from '../../config';
import { DEFAULT_TARGETS_ROOT } from '../../targetsRoot';
import { writeFileIfChanged } from '../../writeFileIfChanged';
import {
  addExternalFileReference,
  addFileToBuildPhase,
  findTargetByProductName,
  getApplicationNativeTarget,
  getProjectName,
} from '../apply/pbx';
import { withDeterministicUuids } from '../apply/pbx/deterministicUuids';
import * as Paths from '../utils/paths';
import {
  resolveControlConfigs,
  resolveLiveActivityConfigs,
} from '../utils/resolveIosKinds';
import { APP_SEARCH_TYPE, generateAppSearchSwift } from './appSearchCodegen';
import {
  generateAppIntentShellSwift,
  generateAppShortcutsProviderSwift,
} from './appShortcutsCodegen';
import {
  controlIntentName,
  controlRunsIntent,
  generateControlIntentSwift,
  generateControlWidgetSwift,
} from './controlCodegen';
import {
  ENTITY_INDEXER_CLASS,
  generateEntityIndexerSwift,
  generateEntitySwift,
  validateEntities,
} from './entitiesCodegen';
import {
  FOCUS_FILTER_TYPE,
  generateFocusFilterSwift,
  generateIntentSwift,
  generateIntentSwiftHookStub,
  generateRunIntentHandlerStubSwift,
  generateRunIntentHandlerSwift,
  generateRunIntentSwift,
  generateSnippetViewStub,
  RUN_INTENT_HANDLER,
  RUN_INTENT_TYPE,
  resolvePerform,
  shortcutEntriesForIntents,
  validateFocusFilter,
  validateIntents,
} from './intentsCodegen';
import {
  generateLiveActivityActionHandlerStubSwift,
  generateLiveActivityActionHandlerSwift,
  generateLiveActivityActionSwift,
  LA_ACTION_HANDLER,
  LA_ACTION_TYPE,
} from './liveActivityActionCodegen';
import {
  generateLiveActivityAttributesSwift,
  generateLiveActivityBridgeSwift,
} from './liveActivityCodegen';
import {
  generateWidgetPushSwift,
  widgetPushEnabled,
} from './widgetPushCodegen';

export { GENERATED_DIR_NAME } from '../utils/paths';

export type GeneratedFilePlan = {
  fileName: string;
  contents: string;
  /** Use MAIN for the application target; otherwise Xcode native target product name */
  targetNames: ('MAIN' | string)[];
};

type WrittenGeneratedFile = {
  relativePath: string;
  fileName: string;
  targetNames: ('MAIN' | string)[];
};

function widgetProductName(target: TargetConfig): string {
  return Paths.sanitizeTargetName(target.name);
}

function pushLiveActivityPlans(
  plans: GeneratedFilePlan[],
  target: TargetConfig
): void {
  if (!(target.type === 'widget')) {
    return;
  }
  const liveActivities = resolveLiveActivityConfigs(target);
  if (liveActivities.length === 0) {
    return;
  }
  // expo-ui widgets use WidgetLiveActivity blob attrs — skip typed CNG.
  if (target.entry) {
    return;
  }
  for (const la of liveActivities) {
    if (!la.attributesName) {
      continue;
    }
    plans.push({
      fileName: `${la.attributesName}.swift`,
      contents: generateLiveActivityAttributesSwift(la),
      targetNames: ['MAIN', widgetProductName(target)],
    });
    plans.push({
      fileName: `${la.attributesName}Bridge.swift`,
      contents: generateLiveActivityBridgeSwift(la),
      targetNames: ['MAIN'],
    });
  }
}

/**
 * Control Center buttons: the open-app intent is dual-membership (Apple requires
 * app + extension to open the app); the ControlWidget itself is widget-only.
 */
export function pushControlPlans(
  plans: GeneratedFilePlan[],
  target: TargetConfig
): void {
  if (target.type !== 'widget') {
    return;
  }
  for (const control of resolveControlConfigs(target)) {
    if (controlRunsIntent(control)) {
      plans.push({
        fileName: `${control.name}.swift`,
        contents: generateControlWidgetSwift(control, target.appGroup),
        targetNames: [widgetProductName(target)],
      });
      continue;
    }
    plans.push({
      fileName: `${controlIntentName(control)}.swift`,
      contents: generateControlIntentSwift(control, target.appGroup),
      targetNames: ['MAIN', widgetProductName(target)],
    });
    plans.push({
      fileName: `${control.name}.swift`,
      contents: generateControlWidgetSwift(control, target.appGroup),
      targetNames: [widgetProductName(target)],
    });
  }
}

/** WidgetKit push handler + hidden helper widget, widget extension only. */
export function pushWidgetPushPlans(
  plans: GeneratedFilePlan[],
  target: TargetConfig
): void {
  if (!widgetPushEnabled(target)) {
    return;
  }
  if (!target.appGroup) {
    throw new Error(
      `[expo-targets] Target "${target.name}" sets ios.widgetPush but has no appGroup; the push token is stored there.`
    );
  }
  const product = widgetProductName(target);
  plans.push({
    fileName: `${product}WidgetPush.swift`,
    contents: generateWidgetPushSwift({
      targetName: target.name,
      appGroup: target.appGroup,
    }),
    targetNames: [product],
  });
}

/** Validates intents and entities together, then plans entity files. */
function pushEntityPlans(
  plans: GeneratedFilePlan[],
  target: TargetConfig,
  legacyShortcutCount: number
): void {
  const declared = target.intents ?? [];
  const entities = target.entities ?? [];
  const context = `Target "${target.name}"`;
  validateEntities(
    entities,
    context,
    declared.map((i) => i.name)
  );
  validateIntents(declared, context, {
    legacyShortcutCount,
    entityNames: entities.map((e) => e.name),
  });
  for (const entity of entities) {
    plans.push({
      fileName: `${entity.name}.entity.swift`,
      contents: generateEntitySwift(entity),
      targetNames: ['MAIN'],
    });
  }
}

function pushAppIntentPlans(
  plans: GeneratedFilePlan[],
  target: TargetConfig
): void {
  if (target.type !== 'app-intent') return;
  const intents = (target.ios?.appIntents ?? []) as AppIntentHostConfig[];
  const declared = target.intents ?? [];
  const legacyShortcuts = (target.ios?.appShortcuts ??
    []) as AppShortcutConfig[];
  pushEntityPlans(plans, target, legacyShortcuts.length);
  const shortcuts: AppShortcutConfig[] = [
    ...legacyShortcuts,
    ...shortcutEntriesForIntents(declared),
  ];
  for (const intent of declared) {
    plans.push({
      fileName: `${intent.name}.generated.swift`,
      contents: generateIntentSwift(intent),
      targetNames: ['MAIN'],
    });
  }

  for (const intent of intents) {
    plans.push({
      fileName: `${intent.className}.generated.swift`,
      contents: generateAppIntentShellSwift(intent),
      targetNames: ['MAIN'],
    });
  }

  if (shortcuts.length > 0) {
    plans.push({
      fileName: 'ExpoTargetsAppShortcuts.swift',
      contents: generateAppShortcutsProviderSwift(
        'ExpoTargetsAppShortcuts',
        shortcuts
      ),
      targetNames: ['MAIN'],
    });
  }
}

/** Intent names a control references must be declared on an app-intent target. */
function validateIntentReferences(targets: TargetConfig[]): void {
  const declared = new Set(
    targets.flatMap((t) => (t.intents ?? []).map((i) => i.name))
  );
  const errors: string[] = [];
  for (const target of targets) {
    if (target.type !== 'widget') continue;
    for (const control of resolveControlConfigs(target)) {
      if (control.intent && !declared.has(control.intent)) {
        errors.push(
          `Target "${target.name}" control "${control.name}" runs intent "${control.intent}", which no app-intent target declares under \`intents\`.`
        );
      }
    }
  }
  if (errors.length > 0) {
    throw new Error(`[expo-targets] ${errors.join('\n')}`);
  }
}

/**
 * `ExpoTargetsRunIntent` lets widgets, controls and Live Activities run any
 * config intent. The struct goes into MAIN and every widget extension; the
 * real handler only into MAIN, a no-op twin into the extensions.
 */
function pushRunIntentPlans(
  plans: GeneratedFilePlan[],
  targets: TargetConfig[]
): void {
  const intents = targets
    .filter((t) => t.type === 'app-intent')
    .flatMap((t) => t.intents ?? []);
  if (intents.length === 0) return;
  const widgets = targets
    .filter((t) => t.type === 'widget')
    .map(widgetProductName);
  plans.push({
    fileName: `${RUN_INTENT_TYPE}.swift`,
    contents: generateRunIntentSwift(),
    targetNames: ['MAIN', ...widgets],
  });
  plans.push({
    fileName: `${RUN_INTENT_HANDLER}.swift`,
    contents: generateRunIntentHandlerSwift(intents),
    targetNames: ['MAIN'],
  });
  if (widgets.length > 0) {
    plans.push({
      fileName: `${RUN_INTENT_HANDLER}Extension.swift`,
      contents: generateRunIntentHandlerStubSwift(),
      targetNames: widgets,
    });
  }
}

/**
 * Live Activity buttons: the intent goes into MAIN and every widget extension
 * with a native (CNG) Live Activity; the real handler only into MAIN.
 */
function pushLiveActivityActionPlans(
  plans: GeneratedFilePlan[],
  targets: TargetConfig[]
): void {
  const widgets = targets
    .filter(
      (t) =>
        t.type === 'widget' &&
        !t.entry &&
        resolveLiveActivityConfigs(t).some((la) => la.attributesName)
    )
    .map(widgetProductName);
  if (widgets.length === 0) return;
  plans.push({
    fileName: `${LA_ACTION_TYPE}.swift`,
    contents: generateLiveActivityActionSwift(),
    targetNames: ['MAIN', ...widgets],
  });
  plans.push({
    fileName: `${LA_ACTION_HANDLER}.swift`,
    contents: generateLiveActivityActionHandlerSwift(),
    targetNames: ['MAIN'],
  });
  plans.push({
    fileName: `${LA_ACTION_HANDLER}Extension.swift`,
    contents: generateLiveActivityActionHandlerStubSwift(),
    targetNames: widgets,
  });
}

/** Refreshes App Shortcut parameters and Spotlight after `setEntities`. */
function pushEntityIndexerPlan(
  plans: GeneratedFilePlan[],
  targets: TargetConfig[]
): void {
  const entities = targets
    .filter((t) => t.type === 'app-intent')
    .flatMap((t) => t.entities ?? []);
  if (entities.length === 0) return;
  const hasShortcuts = plans.some(
    (p) => p.fileName === 'ExpoTargetsAppShortcuts.swift'
  );
  plans.push({
    fileName: `${ENTITY_INDEXER_CLASS}.swift`,
    contents: generateEntityIndexerSwift(
      entities,
      hasShortcuts ? 'ExpoTargetsAppShortcuts' : null
    ),
    targetNames: ['MAIN'],
  });
}

/** One Focus filter per app: the struct name is fixed. */
function pushFocusFilterPlan(
  plans: GeneratedFilePlan[],
  targets: TargetConfig[]
): void {
  const owners = targets.filter(
    (t) => t.type === 'app-intent' && t.focusFilter
  );
  if (owners.length === 0) return;
  if (owners.length > 1) {
    throw new Error(
      `[expo-targets] Only one target may declare focusFilter (found: ${owners.map((t) => t.name).join(', ')}).`
    );
  }
  const [owner] = owners;
  const filter = owner.focusFilter as FocusFilterConfig;
  validateFocusFilter(
    filter,
    `Target "${owner.name}"`,
    (owner.entities ?? []).map((e) => e.name)
  );
  plans.push({
    fileName: `${FOCUS_FILTER_TYPE}.swift`,
    contents: generateFocusFilterSwift(filter),
    targetNames: ['MAIN'],
  });
}

/** In-app search: one per app, like the Focus filter. */
function pushAppSearchPlan(
  plans: GeneratedFilePlan[],
  targets: TargetConfig[]
): void {
  const owners = targets.filter((t) => t.type === 'app-intent' && t.appSearch);
  if (owners.length === 0) return;
  if (owners.length > 1) {
    throw new Error(
      `[expo-targets] Only one target may declare appSearch (found: ${owners.map((t) => t.name).join(', ')}).`
    );
  }
  plans.push({
    fileName: `${APP_SEARCH_TYPE}.swift`,
    contents: generateAppSearchSwift(),
    targetNames: ['MAIN'],
  });
}

export function collectPlans(targets: TargetConfig[]): GeneratedFilePlan[] {
  validateIntentReferences(targets);
  const plans: GeneratedFilePlan[] = [];
  for (const target of targets) {
    pushLiveActivityPlans(plans, target);
    pushControlPlans(plans, target);
    pushWidgetPushPlans(plans, target);
    pushAppIntentPlans(plans, target);
  }
  pushRunIntentPlans(plans, targets);
  pushLiveActivityActionPlans(plans, targets);
  pushEntityIndexerPlan(plans, targets);
  pushFocusFilterPlan(plans, targets);
  pushAppSearchPlan(plans, targets);
  return plans;
}

function targetsFromConfig(config: { extra?: { targets?: TargetConfig[] } }) {
  return (config.extra?.targets ?? []) as TargetConfig[];
}

function writeGeneratedSwiftFiles(options: {
  platformRoot: string;
  projectName: string;
  plans: GeneratedFilePlan[];
  written: WrittenGeneratedFile[];
}): void {
  const { platformRoot, projectName, plans, written } = options;
  const outDir = path.join(platformRoot, projectName, Paths.GENERATED_DIR_NAME);
  fs.mkdirSync(outDir, { recursive: true });

  clearRootGeneratedSwiftFiles(
    outDir,
    new Set(plans.map((plan) => plan.fileName))
  );

  written.length = 0;
  for (const plan of plans) {
    // Unchanged files keep their mtime, so Xcode does not recompile the host.
    writeFileIfChanged(path.join(outDir, plan.fileName), plan.contents);
    written.push({
      relativePath: `${projectName}/${Paths.GENERATED_DIR_NAME}/${plan.fileName}`,
      fileName: plan.fileName,
      targetNames: plan.targetNames,
    });
  }
}

/**
 * Host CNG invariant: only delete root-level `*.swift` under ExpoTargetsGenerated.
 * Never recursively wipe product subdirs (sealed target build output).
 * Files in `keep` are about to be rewritten and are left in place.
 */
export function clearRootGeneratedSwiftFiles(
  outDir: string,
  keep: ReadonlySet<string> = new Set()
): void {
  if (!fs.existsSync(outDir)) {
    return;
  }
  for (const existing of fs.readdirSync(outDir)) {
    if (existing.endsWith('.swift') && !keep.has(existing)) {
      fs.unlinkSync(path.join(outDir, existing));
    }
  }
}

function ensureGeneratedGroup(
  project: any,
  projectName: string
): string | null {
  const appGroupKey =
    project.findPBXGroupKey({ name: projectName }) ||
    project.findPBXGroupKey({ path: projectName });

  let generatedGroupKey = project.findPBXGroupKey({
    name: Paths.GENERATED_DIR_NAME,
  });
  if (!generatedGroupKey && appGroupKey) {
    // Name-only group (no path) — file refs use ios/<App>/ExpoTargetsGenerated/…
    // like AppDelegate under the app group (path = ETTrick/AppDelegate.swift).
    generatedGroupKey = project.pbxCreateGroup(
      Paths.GENERATED_DIR_NAME,
      undefined
    );
    const mainGroup = project.hash.project.objects.PBXGroup[appGroupKey];
    if (mainGroup?.children) {
      mainGroup.children.push({
        value: generatedGroupKey,
        comment: Paths.GENERATED_DIR_NAME,
      });
    }
  }

  // Strip a mistaken path from older prebuilds so resolution is project-relative.
  if (generatedGroupKey) {
    const group = project.hash.project.objects.PBXGroup[generatedGroupKey];
    if (group?.path) {
      delete group.path;
    }
  }

  return generatedGroupKey || appGroupKey;
}

function addFileToTargets(options: {
  project: any;
  fileRefUuid: string;
  targetNames: ('MAIN' | string)[];
  mainTargetUuid: string;
}): void {
  const { project, fileRefUuid, targetNames, mainTargetUuid } = options;
  for (const targetName of targetNames) {
    const targetUuid =
      targetName === 'MAIN'
        ? mainTargetUuid
        : findTargetByProductName({ project, productName: targetName });
    if (!targetUuid) continue;
    try {
      addFileToBuildPhase({
        project,
        targetUuid,
        fileRefUuid,
        phaseType: 'PBXSourcesBuildPhase',
      });
    } catch {
      // already in phase
    }
  }
}

function wireGeneratedFilesToXcode(options: {
  project: any;
  written: WrittenGeneratedFile[];
  groupForFiles: string | null;
  mainTargetUuid: string;
}): void {
  const { project, written, groupForFiles, mainTargetUuid } = options;
  if (!groupForFiles) return;

  for (const file of written) {
    // Project-relative under ios/ (ETTrick group has no path — same as AppDelegate).
    const fileRefUuid = addExternalFileReference({
      project,
      groupUuid: groupForFiles,
      filePath: file.relativePath,
      fileName: file.fileName,
    });

    addFileToTargets({
      project,
      fileRefUuid,
      targetNames: file.targetNames,
      mainTargetUuid,
    });
  }
}

/** User-owned Swift the config's `intents` name: hooks and snippet views. */
function requiredUserSwiftFiles(target: TargetConfig): Map<string, string> {
  const out = new Map<string, string>();
  for (const intent of target.intents ?? []) {
    const hook = resolvePerform(intent).hook;
    if (hook) out.set(hook, generateIntentSwiftHookStub(hook, intent));
    if (intent.snippet) {
      out.set(intent.snippet, generateSnippetViewStub(intent.snippet));
    }
  }
  return out;
}

function findPerformHookPaths(targetsRoot: string, hookFile: string): string[] {
  const hits: string[] = [];
  for (const dir of fs.readdirSync(targetsRoot)) {
    const absolute = path.join(targetsRoot, dir, 'ios', hookFile);
    if (fs.existsSync(absolute)) hits.push(absolute);
  }
  return hits;
}

function addHookFileToMainApp(options: {
  project: any;
  platformRoot: string;
  absolute: string;
  hookFile: string;
  groupForFiles: string;
  mainTargetUuid: string;
}): void {
  const {
    project,
    platformRoot,
    absolute,
    hookFile,
    groupForFiles,
    mainTargetUuid,
  } = options;
  const relFromIos = path.relative(platformRoot, absolute).replace(/\\/g, '/');
  const fileRefUuid = addExternalFileReference({
    project,
    groupUuid: groupForFiles,
    filePath: relFromIos,
    fileName: hookFile,
  });
  try {
    addFileToBuildPhase({
      project,
      targetUuid: mainTargetUuid,
      fileRefUuid,
      phaseType: 'PBXSourcesBuildPhase',
    });
  } catch {
    // already present
  }
}

function wirePerformHooksToMainApp(options: {
  project: any;
  projectRoot: string;
  platformRoot: string;
  targets: TargetConfig[];
  targetsRoot: string;
  groupForFiles: string | null;
  mainTargetUuid: string;
}): void {
  const {
    project,
    projectRoot,
    platformRoot,
    targets,
    groupForFiles,
    mainTargetUuid,
  } = options;
  if (!groupForFiles) return;

  const targetsRoot = path.resolve(projectRoot, options.targetsRoot);
  if (!fs.existsSync(targetsRoot)) return;

  const appIntentTargets = targets.filter((t) => t.type === 'app-intent');
  for (const target of appIntentTargets) {
    const intents = (target.ios?.appIntents ?? []) as AppIntentHostConfig[];
    const required = requiredUserSwiftFiles(target);
    const hooks = [...intents.map((i) => i.performHook), ...required.keys()];
    for (const hook of hooks) {
      const hookFile = `${hook}.swift`;
      const paths = locateUserSwift(target, targetsRoot, {
        name: hook,
        required,
      });
      for (const absolute of paths) {
        addHookFileToMainApp({
          project,
          platformRoot,
          absolute,
          hookFile,
          groupForFiles,
          mainTargetUuid,
        });
      }
    }
  }
}

/** Paths of a user Swift file; throws with a stub when a required one is missing. */
function locateUserSwift(
  target: TargetConfig,
  targetsRoot: string,
  hook: { name: string; required: Map<string, string> }
): string[] {
  const { required } = hook;
  const hookFile = `${hook.name}.swift`;
  const found = findPerformHookPaths(targetsRoot, hookFile);
  const stub = required.get(hook.name);
  if (found.length === 0 && stub) {
    throw new Error(
      `[expo-targets] Target "${target.name}" needs targets/<dir>/ios/${hookFile}. Create it, for example:\n\n${stub}`
    );
  }
  return found;
}

function ensureWrittenPaths(
  written: WrittenGeneratedFile[],
  plans: GeneratedFilePlan[],
  projectName: string
): void {
  if (written.length > 0) return;
  for (const plan of plans) {
    written.push({
      relativePath: `${projectName}/${Paths.GENERATED_DIR_NAME}/${plan.fileName}`,
      fileName: plan.fileName,
      targetNames: plan.targetNames,
    });
  }
}

function withGeneratedSwiftOnDisk(
  config: Parameters<ConfigPlugin>[0],
  written: WrittenGeneratedFile[]
) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const plans = collectPlans(targetsFromConfig(cfg));
      const platformRoot = cfg.modRequest.platformProjectRoot;
      if (plans.length === 0) {
        // Last generated feature removed: drop its stale root files too.
        const projectName =
          cfg.modRequest.projectName || getProjectName(platformRoot);
        clearRootGeneratedSwiftFiles(
          path.join(platformRoot, projectName, Paths.GENERATED_DIR_NAME)
        );
        return cfg;
      }
      const projectName =
        cfg.modRequest.projectName || getProjectName(platformRoot);
      writeGeneratedSwiftFiles({ platformRoot, projectName, plans, written });
      return cfg;
    },
  ]);
}

function withGeneratedSwiftInXcode(
  config: Parameters<ConfigPlugin>[0],
  written: WrittenGeneratedFile[],
  targetsRoot: string
) {
  return withXcodeProject(config, (cfg) => {
    const targets = targetsFromConfig(cfg);
    const plans = collectPlans(targets);
    if (plans.length === 0) return cfg;

    const project = cfg.modResults as any;
    const platformRoot = cfg.modRequest.platformProjectRoot;
    const projectRoot = cfg.modRequest.projectRoot;
    const projectName =
      cfg.modRequest.projectName || getProjectName(platformRoot);
    ensureWrittenPaths(written, plans, projectName);

    const mainTarget = getApplicationNativeTarget({ project, projectName });
    withDeterministicUuids(project, 'ExpoTargetsGenerated', () => {
      const groupForFiles = ensureGeneratedGroup(project, projectName);
      wireGeneratedFilesToXcode({
        project,
        written,
        groupForFiles,
        mainTargetUuid: mainTarget.uuid,
      });
      wirePerformHooksToMainApp({
        project,
        projectRoot,
        platformRoot,
        targets,
        targetsRoot,
        groupForFiles,
        mainTargetUuid: mainTarget.uuid,
      });
    });
    return cfg;
  });
}

/**
 * Emit sealed ExpoTargetsGenerated Swift and wire Xcode membership.
 *
 * Register this plugin *before* withTargetsDir so the xcodeproj mod is
 * innermost and runs *after* extension targets exist (Expo mods are LIFO).
 * Plans are collected at mod time from config.extra.targets.
 */
export const withExpoTargetsGenerated: ConfigPlugin<
  { targetsRoot?: string } | undefined
> = (config, options) => {
  const written: WrittenGeneratedFile[] = [];
  config = withGeneratedSwiftOnDisk(config, written);
  config = withGeneratedSwiftInXcode(
    config,
    written,
    options?.targetsRoot ?? DEFAULT_TARGETS_ROOT
  );
  return config;
};
