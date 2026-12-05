import process from 'node:process';

import { hostAppGroup } from '../../../plugin/build/domain';
import { loadAppConfig } from '../../../plugin/build/targetsRoot';

/**
 * The app's App Group for native templates: the first host group from the
 * app config (any format prebuild reads), else `group.<bundleIdentifier>` —
 * the same group prebuild gives targets.
 */
export function resolveAppGroup(projectRoot: string = process.cwd()): string {
  try {
    const { exp } = loadAppConfig(projectRoot);
    const group = hostAppGroup(exp.ios as Parameters<typeof hostAppGroup>[0]);
    if (group) return group;
  } catch {
    // No readable app config yet (e.g. scaffolding before app.json exists).
  }
  return 'group.com.example.app';
}
