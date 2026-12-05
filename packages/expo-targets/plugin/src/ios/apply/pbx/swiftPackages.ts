import type { XcodeProject } from '@expo/config-plugins';

import type { SwiftPackagePlan } from '../../plan/types';
import type { XcodeTarget } from './types';

/**
 * Swift Package Manager references (`ios.swiftPackages`).
 *
 * A package reference lives on the PBXProject and is shared by every target
 * that uses it; each target links products through an
 * XCSwiftPackageProductDependency plus a PBXBuildFile in its Frameworks phase.
 */

const REMOTE = 'XCRemoteSwiftPackageReference';
const LOCAL = 'XCLocalSwiftPackageReference';
const PRODUCT = 'XCSwiftPackageProductDependency';

type Objects = Record<string, any>;
type Ref = { value: string; comment?: string };

function objectsOf(project: XcodeProject): Objects {
  return (project as any).hash.project.objects;
}

function section(objects: Objects, isa: string): Record<string, any> {
  if (!objects[isa]) {
    objects[isa] = {};
  }
  return objects[isa];
}

function entries(objects: Objects, isa: string): [string, any][] {
  return Object.entries(objects[isa] ?? {}).filter(
    ([key]) => !key.endsWith('_comment')
  );
}

function quote(value: string): string {
  return /^[A-Za-z0-9_$./]+$/.test(value)
    ? value
    : `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function unquote(value: unknown): string {
  return typeof value === 'string' ? value.replace(/^"(.*)"$/, '$1') : '';
}

function packageName(plan: SwiftPackagePlan): string {
  const source = plan.kind === 'remote' ? plan.url : plan.relativePath;
  return (
    source
      .replace(/\/+$/, '')
      .split('/')
      .pop()
      ?.replace(/\.git$/, '') ?? source
  );
}

function referenceComment(plan: SwiftPackagePlan): string {
  return `${plan.kind === 'remote' ? REMOTE : LOCAL} "${packageName(plan)}"`;
}

function findReference(
  objects: Objects,
  plan: SwiftPackagePlan
): string | undefined {
  if (plan.kind === 'remote') {
    return entries(objects, REMOTE).find(
      ([, ref]) => unquote(ref.repositoryURL) === plan.url
    )?.[0];
  }
  return entries(objects, LOCAL).find(
    ([, ref]) => unquote(ref.relativePath) === plan.relativePath
  )?.[0];
}

function writeReference(
  objects: Objects,
  uuid: string,
  plan: SwiftPackagePlan
): void {
  const isa = plan.kind === 'remote' ? REMOTE : LOCAL;
  section(objects, isa)[uuid] =
    plan.kind === 'remote'
      ? {
          isa,
          repositoryURL: quote(plan.url),
          requirement: Object.fromEntries(
            Object.entries(plan.requirement).map(([key, value]) => [
              key,
              quote(value),
            ])
          ),
        }
      : { isa, relativePath: quote(plan.relativePath) };
  objects[isa][`${uuid}_comment`] = referenceComment(plan);
}

/** Add (or update) the project-level package reference; returns its id. */
function ensureReference(
  project: XcodeProject,
  objects: Objects,
  plan: SwiftPackagePlan
): string {
  const uuid = findReference(objects, plan) ?? (project as any).generateUuid();
  writeReference(objects, uuid, plan);

  const root = (project as any).hash.project.rootObject;
  const pbxProject = objects.PBXProject[root];
  pbxProject.packageReferences = pbxProject.packageReferences ?? [];
  if (!pbxProject.packageReferences.some((ref: Ref) => ref.value === uuid)) {
    pbxProject.packageReferences.push({
      value: uuid,
      comment: referenceComment(plan),
    });
  }
  return uuid;
}

function frameworksPhase(objects: Objects, native: any): any {
  const phases = objects.PBXFrameworksBuildPhase ?? {};
  const ref = (native.buildPhases ?? []).find(
    (phase: Ref) => phases[phase.value]
  );
  return ref ? phases[ref.value] : undefined;
}

function ensureProduct({
  project,
  objects,
  native,
  referenceUuid,
  referenceComment: refComment,
  productName,
}: {
  project: XcodeProject;
  objects: Objects;
  native: any;
  referenceUuid: string;
  referenceComment: string;
  productName: string;
}): void {
  const products = section(objects, PRODUCT);
  const deps: Ref[] = (native.packageProductDependencies =
    native.packageProductDependencies ?? []);
  const existing = deps.find(
    (dep) =>
      unquote(products[dep.value]?.productName) === productName &&
      products[dep.value]?.package === referenceUuid
  );
  const uuid = existing?.value ?? (project as any).generateUuid();
  products[uuid] = {
    isa: PRODUCT,
    package: referenceUuid,
    package_comment: refComment,
    productName: quote(productName),
  };
  products[`${uuid}_comment`] = productName;
  if (!existing) {
    deps.push({ value: uuid, comment: productName });
  }
  linkProduct({ project, objects, native, productUuid: uuid, productName });
}

function linkProduct({
  project,
  objects,
  native,
  productUuid,
  productName,
}: {
  project: XcodeProject;
  objects: Objects;
  native: any;
  productUuid: string;
  productName: string;
}): void {
  const phase = frameworksPhase(objects, native);
  if (!phase) {
    throw new Error(
      `Target ${unquote(native.name)} has no Frameworks phase to link ${productName}`
    );
  }
  const buildFiles = section(objects, 'PBXBuildFile');
  phase.files = phase.files ?? [];
  const linked = phase.files.some(
    (ref: Ref) => buildFiles[ref.value]?.productRef === productUuid
  );
  if (linked) return;
  const uuid = (project as any).generateUuid();
  const comment = `${productName} in Frameworks`;
  buildFiles[uuid] = {
    isa: 'PBXBuildFile',
    productRef: productUuid,
    productRef_comment: productName,
  };
  buildFiles[`${uuid}_comment`] = comment;
  phase.files.push({ value: uuid, comment });
}

/** Drop product dependencies the plan no longer lists, with their build files. */
function pruneProducts(objects: Objects, native: any, keep: Set<string>): void {
  const products = objects[PRODUCT] ?? {};
  const drop = new Set(
    ((native.packageProductDependencies ?? []) as Ref[])
      .map((dep) => dep.value)
      .filter((uuid) => !keep.has(uuid))
  );
  if (drop.size === 0) return;
  native.packageProductDependencies = native.packageProductDependencies.filter(
    (dep: Ref) => !drop.has(dep.value)
  );
  const buildFiles = objects.PBXBuildFile ?? {};
  const phase = frameworksPhase(objects, native);
  if (phase?.files) {
    phase.files = phase.files.filter(
      (ref: Ref) => !drop.has(buildFiles[ref.value]?.productRef)
    );
  }
  for (const [key, file] of entries(objects, 'PBXBuildFile')) {
    if (drop.has(file.productRef)) {
      delete buildFiles[key];
      delete buildFiles[`${key}_comment`];
    }
  }
  for (const uuid of drop) {
    delete products[uuid];
    delete products[`${uuid}_comment`];
  }
}

/** Remove package references that no product dependency uses any more. */
function pruneReferences(project: XcodeProject, objects: Objects): void {
  const used = new Set(
    entries(objects, PRODUCT).map(([, product]) => product.package)
  );
  const root = (project as any).hash.project.rootObject;
  const pbxProject = objects.PBXProject[root];
  for (const isa of [REMOTE, LOCAL]) {
    for (const [uuid] of entries(objects, isa)) {
      if (used.has(uuid)) continue;
      delete objects[isa][uuid];
      delete objects[isa][`${uuid}_comment`];
      pbxProject.packageReferences = (
        pbxProject.packageReferences ?? []
      ).filter((ref: Ref) => ref.value !== uuid);
    }
  }
}

/**
 * Make the target link exactly the planned package products. Idempotent, and
 * a package removed from the config is removed from the project.
 */
export function applySwiftPackages({
  project,
  target,
  packages,
}: {
  project: XcodeProject;
  target: XcodeTarget;
  packages: SwiftPackagePlan[];
}): void {
  const objects = objectsOf(project);
  const native = objects.PBXNativeTarget[target.uuid];
  for (const plan of packages) {
    const referenceUuid = ensureReference(project, objects, plan);
    for (const productName of plan.products) {
      ensureProduct({
        project,
        objects,
        native,
        referenceUuid,
        referenceComment: referenceComment(plan),
        productName,
      });
    }
  }
  const keep = new Set(
    ((native.packageProductDependencies ?? []) as Ref[])
      .map((dep) => dep.value)
      .filter((uuid) =>
        packages.some(
          (plan) =>
            objects[PRODUCT]?.[uuid]?.package ===
              findReference(objects, plan) &&
            plan.products.includes(unquote(objects[PRODUCT][uuid].productName))
        )
      )
  );
  pruneProducts(objects, native, keep);
  pruneReferences(project, objects);
  if (native.packageProductDependencies?.length === 0) {
    delete native.packageProductDependencies;
  }
}
