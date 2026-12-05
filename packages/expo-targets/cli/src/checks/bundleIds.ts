import {
  companionBundleIdInputs,
  resolveTargetBundleIdentifiers,
} from '../../../plugin/build/domain';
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
    const inputs = iosTargets.map((t) => ({
      type: t.config.type as never,
      name: t.config.name || t.dirName,
      bundleIdentifier: t.config.ios?.bundleIdentifier,
      source: t.dirName,
    }));
    resolveTargetBundleIdentifiers(main, [
      ...inputs,
      ...iosTargets.flatMap((t, index) =>
        companionBundleIdInputs(
          t.config as Parameters<typeof companionBundleIdInputs>[0],
          inputs[index].name,
          t.dirName
        )
      ),
    ]);
    return [];
  } catch (error) {
    return [
      {
        ok: false,
        level: 'error',
        title: 'Bundle identifiers',
        message: (error as Error).message,
        fix: 'Give the newer target its own bundle id in the key the message names (a leading dot is relative to the app).',
      },
    ];
  }
}
