import path from 'node:path';

/**
 * Path utilities for working with target directories and files.
 * Centralizes path resolution logic used across iOS plugins.
 */

/**
 * Sanitize target name for use in Xcode (removes non-alphanumeric characters).
 * Appends "Target" suffix to avoid conflicts with main app name.
 */
export function sanitizeTargetName(name: string): string {
  return `${name.replace(/[^a-zA-Z0-9]/g, '')}Target`;
}

/**
 * Get the target directory path (where user places their target code).
 */
export function getTargetDirectory({
  projectRoot,
  targetDirectory,
}: {
  projectRoot: string;
  targetDirectory: string;
}): string {
  return path.join(projectRoot, targetDirectory, 'ios');
}

/**
 * ============================================================================
 * Sealed generated artifacts (CNG)
 * ============================================================================
 * User Swift stays in targets/<name>/ios/ (referenced in place). Plugin-generated
 * Info.plist, Assets, entitlements, and stub Swift live under
 * ios/<App>/ExpoTargetsGenerated/<ProductName>/ (gitignored, always rewrite).
 */

/** Shared with host Live Activity / App Shortcuts CNG. */
export const GENERATED_DIR_NAME = 'ExpoTargetsGenerated';

/**
 * Absolute path to the sealed build output for one Xcode product.
 * `productName` must already be `sanitizeTargetName(...)`.
 */
export function getTargetBuildPath({
  platformProjectRoot,
  projectName,
  productName,
}: {
  platformProjectRoot: string;
  projectName: string;
  productName: string;
}): string {
  return path.join(
    platformProjectRoot,
    projectName,
    GENERATED_DIR_NAME,
    productName
  );
}

/** Legacy path under targets/ — deleted on apply after migration. */
export function getLegacyTargetBuildPath({
  projectRoot,
  targetDirectory,
}: {
  projectRoot: string;
  targetDirectory: string;
}): string {
  return path.join(projectRoot, targetDirectory, 'ios', 'build');
}

/**
 * Get path to Info.plist in ios/<App>/ExpoTargetsGenerated/<Product>/.
 */
export function getTargetInfoPlistPath(
  options: Parameters<typeof getTargetBuildPath>[0]
): string {
  return path.join(getTargetBuildPath(options), 'Info.plist');
}

/**
 * Get path to entitlements in ios/<App>/ExpoTargetsGenerated/<Product>/.
 */
export function getTargetEntitlementsPath(
  options: Parameters<typeof getTargetBuildPath>[0]
): string {
  return path.join(getTargetBuildPath(options), 'generated.entitlements');
}

/**
 * Get path to Assets.xcassets in ios/<App>/ExpoTargetsGenerated/<Product>/.
 * For sticker targets, returns Stickers.xcassets instead.
 */
export function getTargetAssetsPath({
  isStickers,
  ...buildPathOptions
}: Parameters<typeof getTargetBuildPath>[0] & {
  isStickers?: boolean;
}): string {
  const assetsFolderName = isStickers ? 'Stickers.xcassets' : 'Assets.xcassets';
  return path.join(getTargetBuildPath(buildPathOptions), assetsFolderName);
}

/**
 * Get path to a colorset in ExpoTargetsGenerated/<Product>/Assets.xcassets/.
 */
export function getTargetColorsetPath({
  colorName,
  ...assetsOptions
}: Parameters<typeof getTargetAssetsPath>[0] & {
  colorName: string;
}): string {
  return path.join(getTargetAssetsPath(assetsOptions), `${colorName}.colorset`);
}

/**
 * Get path to an imageset in ExpoTargetsGenerated/<Product>/Assets.xcassets/.
 */
export function getTargetImagesetPath({
  imageName,
  ...assetsOptions
}: Parameters<typeof getTargetAssetsPath>[0] & {
  imageName: string;
}): string {
  return path.join(getTargetAssetsPath(assetsOptions), `${imageName}.imageset`);
}

/** Sealed `popup.js` for a Safari web extension with a React Native Web entry. */
export function getSafariPopupJsPath(
  options: Parameters<typeof getTargetBuildPath>[0]
): string {
  return path.join(getTargetBuildPath(options), 'Resources', 'popup.js');
}
