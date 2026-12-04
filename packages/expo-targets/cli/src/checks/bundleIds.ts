import { resolveTargetBundleIdentifiers } from '../../../plugin/build/domain';
import type { CheckResult, ProjectContext } from '../types';

/** Same rule prebuild uses; surfaces a duplicate before a build fails. */
export function checkBundleIds(ctx: ProjectContext): CheckResult[] {
  const ios = ctx.expo.ios as { bundleIdentifier?: string } | undefined;
  const main = ios?.bundleIdentifier;
  if (!main) {
    return [];
  }
  const iosTargets = ctx.targets.filter(
    (t) => t.config.type && t.config.platforms?.includes('ios')
  );
  try {
    resolveTargetBundleIdentifiers(
      main,
      iosTargets.map((t) => ({
        type: t.config.type as never,
        name: t.config.name || t.dirName,
        bundleIdentifier: t.config.ios?.bundleIdentifier,
        source: t.dirName,
      }))
    );
    return [];
  } catch (error) {
    return [
      {
        ok: false,
        level: 'error',
        title: 'Bundle identifiers',
        message: (error as Error).message,
        fix: 'Give one of the targets its own ios.bundleIdentifier (a leading dot is relative to the app).',
      },
    ];
  }
}
