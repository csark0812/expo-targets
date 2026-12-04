import {
  getFrameworksForType,
  productTypeForType,
  resolveTargetBundleIdentifier,
  TYPE_CHARACTERISTICS,
} from '../../domain';
import * as Paths from '../utils/paths';
import type { IOSTargetProps, TargetIdentity } from './types';

const DEFAULT_DEPLOYMENT_TARGET = '18.0';

/**
 * Resolve the names, identifiers and product metadata for a target.
 */
export function resolveIdentity({
  props,
  mainBundleIdentifier,
}: {
  props: IOSTargetProps;
  mainBundleIdentifier: string | undefined;
}): TargetIdentity {
  if (!mainBundleIdentifier) {
    throw new Error('iOS bundle identifier not found in app.json');
  }

  const typeConfig = TYPE_CHARACTERISTICS[props.type];
  const targetName = props.name;

  return {
    type: props.type,
    name: props.name,
    displayName: props.displayName,
    targetName,
    targetProductName: Paths.sanitizeTargetName(targetName),
    mainBundleIdentifier,
    // withTargetsDir pre-resolves ids for same-type siblings, so here the
    // explicit id (or the single-target default) is all that's left.
    bundleIdentifier: resolveTargetBundleIdentifier({
      mainBundleIdentifier,
      type: props.type,
      name: props.name,
      bundleIdentifier: props.bundleIdentifier,
    }),
    deploymentTarget: props.deploymentTarget || DEFAULT_DEPLOYMENT_TARGET,
    productType: productTypeForType(props.type),
    targetType: typeConfig.targetType,
    frameworks: [
      ...(getFrameworksForType(props.type) || []),
      ...(props.frameworks || []),
    ],
  };
}
