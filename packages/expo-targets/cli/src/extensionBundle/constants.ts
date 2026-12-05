export {
  EXTENSION_BUNDLE_MAX_BYTES,
  maxBundleBytesForType as maxBytesForType,
} from '../../../plugin/build/domain/typeSets';

export const EXTENSION_BUNDLE_REL_ROOT = 'expo-targets/bundles';

/** Publish / update-asset relative path for a target. */
export function publishBundleRelPath(targetName: string): string {
  return `${EXTENSION_BUNDLE_REL_ROOT}/${targetName}/main.jsbundle`;
}

export function publishManifestRelPath(targetName: string): string {
  return `${EXTENSION_BUNDLE_REL_ROOT}/${targetName}/manifest.json`;
}

export type ExtensionBundleManifest = {
  byteLength: number;
  sha256: string;
  installedAt: string;
  runtimeVersion: string;
  targetName: string;
  type: string;
};

export type PublishSidecar = {
  runtimeVersion: string;
  targetName: string;
  type: string;
};
