import fs from 'node:fs';
import path from 'node:path';
import { globSync } from 'glob';
import type { ExtensionType } from '../../domain';
import { TYPE_CHARACTERISTICS } from '../../domain';
import * as File from '../utils/file';
import * as Paths from '../utils/paths';
import * as Safari from '../utils/safari';

/**
 * Everything the pipeline needs to know about what already exists on disk for
 * one target. This is the only place the iOS pipeline reads the user's target
 * directory: planners take a `TargetWorkspace` and never touch the file system.
 */
export type TargetWorkspace = {
  projectRoot: string;
  /** Target directory relative to the project root, e.g. `targets/my-share`. */
  directory: string;
  type: ExtensionType;
  /** Absolute path to `<projectRoot>/<directory>/ios`. */
  targetDirectory: string;
  /**
   * Absolute path to sealed build output:
   * `ios/<App>/ExpoTargetsGenerated/<ProductName>/`.
   */
  targetBuildPath: string;
  /** Existing user Swift files, relative to `targetDirectory`. */
  swiftFiles: string[];
  /**
   * Absolute folder `<targetsRoot>/_shared/ios`, whose Swift every code
   * target compiles (unless `ios.shared: false`).
   */
  sharedDirectory: string;
  /** Swift files in `sharedDirectory`, relative to it. */
  sharedSwiftFiles: string[];
  /**
   * Every entry under `targetDirectory` (posix, relative, sorted). Bundle-like
   * folders such as `.xcassets` count as one entry. Used to plan synchronized
   * folder exceptions.
   */
  folderEntries: string[];
  /**
   * Extra files to Copy Bundle Resources (relative to `targetDirectory`).
   * Content blockers need `blockerList.json` in the appex root.
   */
  bundleResourceFiles: string[];
  /** Absolute path to the user's `Assets.xcassets` / `Stickers.xcassets`. */
  userAssetsPath: string;
  hasUserAssets: boolean;
  /**
   * True when the user catalog contains `AppIcon.appiconset`.
   * Clip targets use this to compile the icon and set `CFBundleIconName`.
   */
  hasAppIconCatalog: boolean;
  /** Absolute path to a user-provided Safari `Resources` folder. */
  userSafariResourcesPath: string;
  hasCustomSafariResources: boolean;
  hasUserSafariSwiftHandler: boolean;
  hasUserReactNativeViewController: boolean;
  hasUserMessagesViewController: boolean;
};

const SWIFT_GLOB_IGNORE = [
  '**/Tests/**',
  '**/*.test.swift',
  '**/*Tests.swift',
  // Exclude legacy build directory - those are generated files
  '**/build/**',
];

function isTestOrBuildSwiftFile(file: string): boolean {
  return (
    file.includes('Tests/') ||
    file.includes('/Tests') ||
    file.endsWith('.test.swift') ||
    file.endsWith('Tests.swift') ||
    file.startsWith('build/')
  );
}

/** Folder next to the targets whose Swift joins every code target. */
export const SHARED_FOLDER = '_shared';

/** `<targetsRoot>/_shared/ios`, next to the target's own folder. */
function sharedDirectoryFor(projectRoot: string, directory: string): string {
  return path.join(projectRoot, path.dirname(directory), SHARED_FOLDER, 'ios');
}

function observeSwiftFiles(targetDirectory: string): string[] {
  return globSync('**/*.swift', {
    cwd: targetDirectory,
    absolute: false,
    ignore: SWIFT_GLOB_IGNORE,
  })
    .filter((file) => !isTestOrBuildSwiftFile(file))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)); // stable pbxproj order
}

/** Folders Xcode treats as a single file. */
const BUNDLE_FOLDER_EXTENSIONS = new Set([
  '.xcassets',
  '.bundle',
  '.framework',
  '.xcframework',
  '.scnassets',
  '.xcdatamodeld',
  '.docc',
]);

function observeFolderEntries(root: string, relative = ''): string[] {
  const dir = path.join(root, relative);
  if (!File.isDirectory(dir)) {
    return [];
  }
  const entries: string[] = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const entry = relative ? `${relative}/${name}` : name;
    const isDir = File.isDirectory(path.join(root, entry));
    if (isDir && !BUNDLE_FOLDER_EXTENSIONS.has(path.extname(name))) {
      entries.push(...observeFolderEntries(root, entry));
    } else {
      entries.push(entry);
    }
  }
  return entries;
}

function observeBundleResourceFiles(
  type: ExtensionType,
  targetDirectory: string
): string[] {
  // String Catalogs at the folder root: Xcode compiles them into .strings.
  const catalogs = globSync('*.xcstrings', { cwd: targetDirectory }).sort();
  if (type !== 'content-blocker') {
    return catalogs;
  }
  const json = globSync('*.json', {
    cwd: targetDirectory,
    absolute: false,
    ignore: ['**/build/**'],
  }).sort();
  return [...json, ...catalogs];
}

function userAssetsCatalogPath(
  targetDirectory: string,
  type: ExtensionType
): string {
  const catalog = type === 'stickers' ? 'Stickers.xcassets' : 'Assets.xcassets';
  return path.join(targetDirectory, catalog);
}

function observeCode({
  requiresCode,
  targetDirectory,
  sharedDirectory,
}: {
  requiresCode: boolean;
  targetDirectory: string;
  sharedDirectory: string;
}): Pick<
  TargetWorkspace,
  'swiftFiles' | 'sharedDirectory' | 'sharedSwiftFiles' | 'folderEntries'
> {
  return {
    swiftFiles: requiresCode ? observeSwiftFiles(targetDirectory) : [],
    sharedDirectory,
    sharedSwiftFiles: requiresCode ? observeSwiftFiles(sharedDirectory) : [],
    folderEntries: requiresCode ? observeFolderEntries(targetDirectory) : [],
  };
}

/**
 * Read the on-disk state of a target directory.
 */
export function buildTargetWorkspace({
  projectRoot,
  platformProjectRoot,
  projectName,
  productName,
  directory,
  type,
}: {
  projectRoot: string;
  platformProjectRoot: string;
  projectName: string;
  /** Already-sanitized Xcode product name. */
  productName: string;
  directory: string;
  type: ExtensionType;
}): TargetWorkspace {
  const typeConfig = TYPE_CHARACTERISTICS[type];
  const targetDirectory = Paths.getTargetDirectory({
    projectRoot,
    targetDirectory: directory,
  });
  const absoluteTargetRoot = path.join(projectRoot, directory);
  const userAssetsPath = userAssetsCatalogPath(targetDirectory, type);

  return {
    projectRoot,
    directory,
    type,
    targetDirectory,
    targetBuildPath: Paths.getTargetBuildPath({
      platformProjectRoot,
      projectName,
      productName,
    }),
    ...observeCode({
      requiresCode: typeConfig.requiresCode,
      targetDirectory,
      sharedDirectory: sharedDirectoryFor(projectRoot, directory),
    }),
    bundleResourceFiles: observeBundleResourceFiles(type, targetDirectory),
    userAssetsPath,
    hasUserAssets: File.isDirectory(userAssetsPath),
    hasAppIconCatalog: File.isDirectory(
      path.join(userAssetsPath, 'AppIcon.appiconset')
    ),
    userSafariResourcesPath: path.join(targetDirectory, 'Resources'),
    hasCustomSafariResources:
      Safari.hasCustomSafariResources(absoluteTargetRoot),
    hasUserSafariSwiftHandler:
      Safari.hasUserSafariSwiftHandler(absoluteTargetRoot),
    hasUserReactNativeViewController: fs.existsSync(
      path.join(targetDirectory, 'ReactNativeViewController.swift')
    ),
    hasUserMessagesViewController: fs.existsSync(
      path.join(targetDirectory, 'MessagesViewController.swift')
    ),
  };
}
