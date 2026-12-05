import { TYPE_CHARACTERISTICS } from '../../domain';
import { planAssets } from './assets';
import { planBuildSettings } from './buildSettings';
import { planBundleReactNative } from './bundleReactNative';
import { planBundleResources } from './bundleResources';
import { planEmbed } from './embed';
import { resolveIdentity } from './identity';
import { planInfoPlist } from './infoPlist';
import { planLocales } from './locales';
import { planSafariResources } from './safari';
import { planSafariWebBundle } from './safariWebBundle';
import { planSwiftPackages } from './swiftPackages';
import { planSwiftSources } from './swiftSources';
import { planSynchronizedFolder } from './synchronizedFolder';
import type { TargetIdentity, TargetPlanInput, XcodeTargetPlan } from './types';

/** Swift sources, extra bundle resources, and the optional synchronized folder. */
function planSources({
  props,
  workspace,
  paths,
  identity,
  typeConfig,
}: Pick<TargetPlanInput, 'props' | 'workspace' | 'paths'> & {
  identity: TargetIdentity;
  typeConfig: { requiresCode: boolean };
}): Pick<
  XcodeTargetPlan,
  'swiftFiles' | 'bundleResources' | 'synchronizedFolder'
> {
  const swiftFiles = planSwiftSources({
    workspace,
    props,
    identity,
    platformProjectRoot: paths.platformProjectRoot,
  });
  const bundleResources = planBundleResources({ workspace, paths });
  return {
    swiftFiles,
    bundleResources,
    synchronizedFolder: planSynchronizedFolder({
      props,
      workspace,
      swiftFiles,
      bundleResources,
      platformProjectRoot: paths.platformProjectRoot,
      requiresCode: typeConfig.requiresCode,
    }),
  };
}

/**
 * Turn resolved props plus an observed workspace into a complete target plan.
 * Everything downstream (file writes, PBX mutation) reads only this object.
 */
export function composeXcodeTargetPlan({
  props,
  expoConfig,
  workspace,
  paths,
  mainBuildSettings,
}: TargetPlanInput): XcodeTargetPlan {
  const typeConfig = TYPE_CHARACTERISTICS[props.type];
  const identity = resolveIdentity({
    props,
    mainBundleIdentifier: expoConfig.ios?.bundleIdentifier,
  });
  const infoPlist = planInfoPlist({
    props,
    expoConfig,
    paths,
    hasAppIconCatalog: workspace.hasAppIconCatalog,
  });
  const safariWebBundle = planSafariWebBundle(props, paths, identity);

  return {
    identity,
    workspace,
    requiresCode: typeConfig.requiresCode,
    requiresEntitlements: typeConfig.requiresEntitlements,
    infoPlist,
    buildSettings: planBuildSettings({
      props,
      identity,
      expoConfig,
      mainBuildSettings,
      paths,
      infoPlistReferencePath: infoPlist.referencePath,
      hasAppIconCatalog: workspace.hasAppIconCatalog,
    }),
    ...planSources({ props, workspace, paths, identity, typeConfig }),
    assets: planAssets({ workspace, props, identity, paths }),
    safari: planSafariResources({ workspace, props, paths }),
    embed: planEmbed(props.type),
    bundleReactNative: planBundleReactNative(props),
    safariWebBundle,
    swiftPackages: planSwiftPackages({
      props,
      paths,
      requiresCode: typeConfig.requiresCode,
    }),
    locales: planLocales({ props, workspace, paths }),
  };
}
