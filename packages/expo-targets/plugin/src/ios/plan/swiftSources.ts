import path from 'node:path';
import {
  DEFAULT_EXTENSION_BUNDLE_MAX_BYTES,
  isReactNativeNativeType,
  isWidgetKitType,
  maxBundleBytesForType,
} from '../../domain';
import { isExpoUiWidget } from '../../domain/uiMode';
import type { TargetWorkspace } from '../observe/workspace';
import {
  hasExplicitGalleryKinds,
  resolveControlConfigs,
  resolveGalleryWidgetKinds,
  resolveLiveActivityConfigs,
} from '../utils/resolveIosKinds';
import type {
  IOSTargetProps,
  SwiftFilePlan,
  SwiftTemplatePlan,
  TargetIdentity,
} from './types';

/** A file plan before its project-relative reference path is resolved. */
type UnresolvedSwiftFilePlan = Omit<SwiftFilePlan, 'referencePath'>;

const REACT_NATIVE_VIEW_CONTROLLER = 'ReactNativeViewController.swift';
const REACT_NATIVE_CLIP_APP = 'ReactNativeClipApp.swift';
const MESSAGES_VIEW_CONTROLLER = 'MessagesViewController.swift';
const SAFARI_HANDLER = 'SafariWebExtensionHandler.swift';

function isNativeWidgetKitTarget(props: IOSTargetProps): boolean {
  return isWidgetKitType(props.type) && !isExpoUiWidget(props);
}

function controlNames(props: IOSTargetProps): string[] {
  if (props.type !== 'widget') {
    return [];
  }
  return resolveControlConfigs({ ios: props }).map((row) => row.name);
}

function isWidgetBundleFile(file: string): boolean {
  const base = file.replace(/\\/g, '/').split('/').pop() ?? file;
  return base.endsWith('Bundle.swift');
}

function hasUserWidgetBundle(workspace: TargetWorkspace): boolean {
  return workspace.swiftFiles.some(isWidgetBundleFile);
}

/** Match a well-known file name at the root or nested in a subdirectory. */
function isNamed(file: string, fileName: string): boolean {
  return (
    file === fileName ||
    file.endsWith(`/${fileName}`) ||
    file.endsWith(`\\${fileName}`)
  );
}

function isTestFile(file: string): boolean {
  return (
    file.includes('Tests/') ||
    file.includes('/Tests') ||
    file.endsWith('.test.swift') ||
    file.endsWith('Tests.swift')
  );
}

/**
 * Decide which Swift file names the target should compile.
 *
 * Safari extensions render through a web view, so they only need the handler,
 * never the React Native view controller. Native React Native extensions get
 * generated view controllers when the user provided no Swift of their own.
 */
function ensureNamed(files: string[], name: string): void {
  if (!files.some((file) => isNamed(file, name))) {
    files.push(name);
  }
}

function resolveEntryOnlySwiftFiles(props: IOSTargetProps): string[] {
  if (isExpoUiWidget(props)) {
    const kinds = resolveGalleryWidgetKinds({
      targetName: props.name,
      displayName: props.displayName,
      ios: props,
    });
    return [
      ...kinds.map((kind) => `${kind.name}.swift`),
      `${props.name}Bundle.swift`,
    ];
  }
  if (props.type === 'messages') {
    return [MESSAGES_VIEW_CONTROLLER, REACT_NATIVE_VIEW_CONTROLLER];
  }
  if (props.type === 'clip') {
    return [REACT_NATIVE_CLIP_APP, REACT_NATIVE_VIEW_CONTROLLER];
  }
  return [REACT_NATIVE_VIEW_CONTROLLER];
}

function maybeEnsureNativeWidgetBundle(
  files: string[],
  workspace: TargetWorkspace,
  props: IOSTargetProps
): void {
  if (!(isNativeWidgetKitTarget(props) && hasExplicitGalleryKinds(props))) {
    return;
  }
  if (hasUserWidgetBundle(workspace)) {
    return;
  }
  ensureNamed(files, `${props.name}Bundle.swift`);
}

function resolveSwiftFileNames(
  workspace: TargetWorkspace,
  props: IOSTargetProps
): string[] {
  const mainOnly = props.mainAppOnlySwift ?? [];
  const files = workspace.swiftFiles.filter(
    (file) => !mainOnly.some((name) => isNamed(file, name))
  );

  if (props.type === 'safari') {
    ensureNamed(files, SAFARI_HANDLER);
    return files;
  }

  if (isExpoUiWidget(props) && props.entry) {
    for (const name of resolveEntryOnlySwiftFiles(props)) {
      ensureNamed(files, name);
    }
    return files;
  }

  maybeEnsureNativeWidgetBundle(files, workspace, props);

  if (props.entry && files.length === 0) {
    return resolveEntryOnlySwiftFiles(props);
  }

  // Notification content: user principal hosts RN child when entry is set.
  if (props.entry && props.type === 'notification-content') {
    ensureNamed(files, REACT_NATIVE_VIEW_CONTROLLER);
  }

  return files;
}

function reactNativeTemplate(
  props: IOSTargetProps,
  identity: TargetIdentity
): SwiftTemplatePlan {
  return {
    template: 'reactNativeViewController',
    options: {
      type: props.type,
      // AppRegistry / createTarget(name) — config `name`, not displayName.
      moduleName: identity.name,
      targetName: props.name,
      preprocessingFile: props.preprocessingFile,
      entry: props.entry,
      appGroup: props.appGroup,
      runtimeVersion: props.runtimeVersion,
      hostScheme: identity.mainBundleIdentifier,
      maxBundleBytes: isReactNativeNativeType(props.type)
        ? maxBundleBytesForType(props.type)
        : DEFAULT_EXTENSION_BUNDLE_MAX_BYTES,
    },
  };
}

/**
 * A generated file lives in the build directory unless the user shadowed it
 * with their own copy in `<target>/ios/`.
 */
function planGeneratedFile({
  file,
  fileName,
  hasUserFile,
  workspace,
  template,
}: {
  file: string;
  fileName: string;
  hasUserFile: boolean;
  workspace: TargetWorkspace;
  template: SwiftTemplatePlan;
}): UnresolvedSwiftFilePlan {
  if (hasUserFile) {
    return {
      file,
      sourcePath: path.join(workspace.targetDirectory, fileName),
    };
  }

  return {
    file,
    sourcePath: path.join(workspace.targetBuildPath, fileName),
    generate: template,
  };
}

function planUserFile({
  file,
  workspace,
}: {
  file: string;
  workspace: TargetWorkspace;
}): UnresolvedSwiftFilePlan | undefined {
  const sourcePath = path.join(workspace.targetDirectory, file);

  // Validate that file is within the target directory (security check)
  if (
    !path
      .normalize(sourcePath)
      .startsWith(path.normalize(workspace.targetDirectory))
  ) {
    throw new Error(
      `Swift file is outside target directory: ${file}\n` +
        `Expected in: ${path.relative(workspace.projectRoot, workspace.targetDirectory)}`
    );
  }

  if (isTestFile(file)) {
    return;
  }

  return { file, sourcePath };
}

function planExpoUiKindFile(
  file: string,
  workspace: TargetWorkspace,
  kind: ReturnType<typeof resolveGalleryWidgetKinds>[number]
): UnresolvedSwiftFilePlan {
  return planGeneratedFile({
    file,
    fileName: `${kind.name}.swift`,
    hasUserFile: workspace.swiftFiles.some((f) =>
      isNamed(f, `${kind.name}.swift`)
    ),
    workspace,
    template: {
      template: 'expoUiWidget',
      options: {
        name: kind.name,
        displayName: kind.displayName,
        description:
          kind.description ??
          (kind.displayName ? `${kind.displayName} (expo-ui)` : undefined),
        supportedFamilies: kind.supportedFamilies,
        contentMarginsDisabled: kind.contentMarginsDisabled,
        mountingStyles: kind.mountingStyles,
        configuration: kind.configuration,
      },
    },
  });
}

function planExpoUiBundleFile(opts: {
  file: string;
  workspace: TargetWorkspace;
  props: IOSTargetProps;
  kinds: ReturnType<typeof resolveGalleryWidgetKinds>;
}): UnresolvedSwiftFilePlan {
  const { file, workspace, props, kinds } = opts;
  const forceSealedBundle = hasExplicitGalleryKinds(props);
  return planGeneratedFile({
    file,
    fileName: `${props.name}Bundle.swift`,
    hasUserFile:
      !forceSealedBundle &&
      workspace.swiftFiles.some((f) => isNamed(f, `${props.name}Bundle.swift`)),
    workspace,
    template: {
      template: 'expoUiWidgetBundle',
      options: {
        name: props.name,
        widgets: kinds.map((row) => ({
          name: row.name,
          configurable: Boolean(row.configuration),
        })),
        includeLiveActivity:
          resolveLiveActivityConfigs({ ios: props }).length > 0,
        configurable: kinds.some((row) => Boolean(row.configuration)),
        controls: controlNames(props),
        widgetPush: props.type === 'widget' && props.widgetPush === true,
      },
    },
  });
}

function planNativeWidgetSwiftFile({
  file,
  workspace,
  props,
}: {
  file: string;
  workspace: TargetWorkspace;
  props: IOSTargetProps;
}): UnresolvedSwiftFilePlan | undefined {
  if (
    !(
      isNativeWidgetKitTarget(props) &&
      hasExplicitGalleryKinds(props) &&
      isNamed(file, `${props.name}Bundle.swift`)
    )
  ) {
    return;
  }
  return planNativeWidgetBundleFile({ file, workspace, props });
}

function planNativeWidgetBundleFile(opts: {
  file: string;
  workspace: TargetWorkspace;
  props: IOSTargetProps;
}): UnresolvedSwiftFilePlan {
  const { file, workspace, props } = opts;
  const kinds = resolveGalleryWidgetKinds({
    targetName: props.name,
    displayName: props.displayName,
    ios: props,
  });
  return planGeneratedFile({
    file,
    fileName: `${props.name}Bundle.swift`,
    hasUserFile: hasUserWidgetBundle(workspace),
    workspace,
    template: {
      template: 'nativeWidgetBundle',
      options: {
        name: props.name,
        widgets: kinds.map((row) => ({
          name: row.name,
          configurable: Boolean(row.configuration),
        })),
        includeLiveActivity:
          resolveLiveActivityConfigs({ ios: props }).length > 0,
        configurable: kinds.some((row) => Boolean(row.configuration)),
        controls: controlNames(props),
        widgetPush: props.type === 'widget' && props.widgetPush === true,
      },
    },
  });
}

function planExpoUiWidgetSwiftFile({
  file,
  workspace,
  props,
}: {
  file: string;
  workspace: TargetWorkspace;
  props: IOSTargetProps;
}): UnresolvedSwiftFilePlan | undefined {
  if (!(isExpoUiWidget(props) && props.entry)) {
    return;
  }

  const kinds = resolveGalleryWidgetKinds({
    targetName: props.name,
    displayName: props.displayName,
    ios: props,
  });
  const kind = kinds.find((row) => isNamed(file, `${row.name}.swift`));
  if (kind) {
    return planExpoUiKindFile(file, workspace, kind);
  }
  if (isNamed(file, `${props.name}Bundle.swift`)) {
    return planExpoUiBundleFile({ file, workspace, props, kinds });
  }
}

function planExtensionHostSwiftFile({
  file,
  workspace,
  props,
  identity,
}: {
  file: string;
  workspace: TargetWorkspace;
  props: IOSTargetProps;
  identity: TargetIdentity;
}): UnresolvedSwiftFilePlan | undefined {
  if (
    props.entry &&
    props.type === 'messages' &&
    isNamed(file, MESSAGES_VIEW_CONTROLLER)
  ) {
    return planGeneratedFile({
      file,
      fileName: MESSAGES_VIEW_CONTROLLER,
      hasUserFile: workspace.hasUserMessagesViewController,
      workspace,
      template: { template: 'messagesViewController' },
    });
  }

  if (props.entry && isNamed(file, REACT_NATIVE_CLIP_APP)) {
    return planGeneratedFile({
      file,
      fileName: REACT_NATIVE_CLIP_APP,
      hasUserFile: workspace.swiftFiles.some((f) =>
        isNamed(f, REACT_NATIVE_CLIP_APP)
      ),
      workspace,
      template: { template: 'reactNativeClipApp' },
    });
  }

  if (props.entry && isNamed(file, REACT_NATIVE_VIEW_CONTROLLER)) {
    return planGeneratedFile({
      file,
      fileName: REACT_NATIVE_VIEW_CONTROLLER,
      hasUserFile: workspace.hasUserReactNativeViewController,
      workspace,
      template: reactNativeTemplate(props, identity),
    });
  }

  if (props.type === 'safari' && isNamed(file, SAFARI_HANDLER)) {
    return planGeneratedFile({
      file,
      fileName: SAFARI_HANDLER,
      hasUserFile: workspace.hasUserSafariSwiftHandler,
      workspace,
      template: {
        template: 'safariWebExtensionHandler',
        options: { targetName: identity.targetName },
      },
    });
  }
}

function planSwiftFile({
  file,
  workspace,
  props,
  identity,
}: {
  file: string;
  workspace: TargetWorkspace;
  props: IOSTargetProps;
  identity: TargetIdentity;
}): UnresolvedSwiftFilePlan | undefined {
  return (
    planExpoUiWidgetSwiftFile({ file, workspace, props }) ??
    planNativeWidgetSwiftFile({ file, workspace, props }) ??
    planExtensionHostSwiftFile({ file, workspace, props, identity }) ??
    planUserFile({ file, workspace })
  );
}

/**
 * Plan the Swift sources for a target. Pure: reads only the observed workspace,
 * never the file system.
 */
export function planSwiftSources({
  workspace,
  props,
  identity,
  platformProjectRoot,
}: {
  workspace: TargetWorkspace;
  props: IOSTargetProps;
  identity: TargetIdentity;
  platformProjectRoot: string;
}): SwiftFilePlan[] {
  const plans: SwiftFilePlan[] = [];

  for (const file of resolveSwiftFileNames(workspace, props)) {
    const plan = planSwiftFile({ file, workspace, props, identity });
    if (plan) {
      plans.push({
        ...plan,
        referencePath: path.relative(platformProjectRoot, plan.sourcePath),
      });
    }
  }

  for (const plan of planSharedSwiftFiles(workspace, props, plans)) {
    plans.push({
      ...plan,
      referencePath: path.relative(platformProjectRoot, plan.sourcePath),
    });
  }

  return plans;
}

function baseName(file: string): string {
  return path.basename(file.replace(/\\/g, '/'));
}

/**
 * Swift in `<targetsRoot>/_shared/ios/` joins every code target. Xcode
 * cannot compile two files with the same name into one target, so a clash
 * with a target file is an error rather than a silent pick.
 */
function planSharedSwiftFiles(
  workspace: TargetWorkspace,
  props: IOSTargetProps,
  targetPlans: UnresolvedSwiftFilePlan[]
): UnresolvedSwiftFilePlan[] {
  if (props.shared === false) {
    return [];
  }
  const taken = new Set(targetPlans.map((plan) => baseName(plan.sourcePath)));
  return workspace.sharedSwiftFiles.map((file) => {
    if (taken.has(baseName(file))) {
      throw new Error(
        `_shared/ios/${file} has the same file name as a Swift file of target "${props.name}". ` +
          'Rename one, or set "ios": { "shared": false } on the target.'
      );
    }
    return {
      file: `_shared/${file}`,
      sourcePath: path.join(workspace.sharedDirectory, file),
    };
  });
}
