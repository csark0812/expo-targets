import path from 'node:path';

import type { SwiftPackageConfig } from '../../config';
import type { IOSTargetProps, ProjectPaths, SwiftPackagePlan } from './types';

const REQUIREMENT_KEYS = [
  'version',
  'upToNextMinor',
  'exact',
  'branch',
  'revision',
] as const;

type Requirement = Extract<SwiftPackagePlan, { kind: 'remote' }>['requirement'];

function remoteRequirement(
  pkg: SwiftPackageConfig,
  label: string
): Requirement {
  const set = REQUIREMENT_KEYS.filter((key) => pkg[key] !== undefined);
  if (set.length !== 1) {
    throw new Error(
      `${label}: set exactly one of ${REQUIREMENT_KEYS.join(', ')} (got ${set.length ? set.join(', ') : 'none'})`
    );
  }
  const value = String(pkg[set[0]]);
  switch (set[0]) {
    case 'version':
      return { kind: 'upToNextMajorVersion', minimumVersion: value };
    case 'upToNextMinor':
      return { kind: 'upToNextMinorVersion', minimumVersion: value };
    case 'exact':
      return { kind: 'exactVersion', version: value };
    case 'branch':
      return { kind: 'branch', branch: value };
    default:
      return { kind: 'revision', revision: value };
  }
}

function planOne(
  pkg: SwiftPackageConfig,
  { props, paths }: { props: IOSTargetProps; paths: ProjectPaths }
): SwiftPackagePlan {
  const label = `${props.name}: ios.swiftPackages entry ${JSON.stringify(pkg.url ?? pkg.path)}`;
  if (Boolean(pkg.url) === Boolean(pkg.path)) {
    throw new Error(`${label}: set either url or path`);
  }
  if (!Array.isArray(pkg.products) || pkg.products.length === 0) {
    throw new Error(`${label}: list at least one product`);
  }
  const products = [...new Set(pkg.products)];
  if (pkg.url) {
    return {
      kind: 'remote',
      url: pkg.url,
      requirement: remoteRequirement(pkg, label),
      products,
    };
  }
  const absolute = path.resolve(
    paths.projectRoot,
    props.directory,
    pkg.path as string
  );
  return {
    kind: 'local',
    relativePath: path
      .relative(paths.platformProjectRoot, absolute)
      .split(path.sep)
      .join('/'),
    products,
  };
}

/** Normalize `ios.swiftPackages` into package references the apply step can add. */
export function planSwiftPackages({
  props,
  paths,
  requiresCode,
}: {
  props: IOSTargetProps;
  paths: ProjectPaths;
  requiresCode: boolean;
}): SwiftPackagePlan[] {
  const packages = props.swiftPackages ?? [];
  if (packages.length > 0 && !requiresCode) {
    throw new Error(
      `${props.name}: ios.swiftPackages needs a target that compiles code (type "${props.type}" does not)`
    );
  }
  return packages.map((pkg) => planOne(pkg, { props, paths }));
}
