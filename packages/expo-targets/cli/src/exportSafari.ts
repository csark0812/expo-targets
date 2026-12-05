import * as fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { getProjectName } from '../../plugin/build/ios/apply/pbx';
import { exportSafariWebBundle } from '../../plugin/build/ios/safari/exportSafariWebBundle';
import { sanitizeTargetName } from '../../plugin/build/ios/utils/paths';

import { loadProject } from './project';
import type { DiscoveredTarget } from './types';

export interface ExportSafariOptions {
  /** Only this target (`name` in target.config). Used by the Xcode phase. */
  target?: string;
  /** Only the target whose `entry` is this file (legacy Xcode phase). */
  entryFile?: string;
}

const normalizeEntry = (entry: string) => entry.replace(/^\.\//, '');

function selectSafariTargets(
  targets: DiscoveredTarget[],
  options: ExportSafariOptions
): DiscoveredTarget[] {
  return targets.filter(
    ({ config }) =>
      config.type === 'safari' &&
      config.entry &&
      (!options.target || config.name === options.target) &&
      (!options.entryFile ||
        normalizeEntry(config.entry) === normalizeEntry(options.entryFile))
  );
}

function exportOne(
  target: DiscoveredTarget,
  paths: {
    projectRoot: string;
    platformProjectRoot: string;
    projectName: string;
  }
): boolean {
  const result = exportSafariWebBundle({
    ...paths,
    target: {
      entryFile: normalizeEntry(target.config.entry!),
      productName: sanitizeTargetName(target.config.name || target.dirName),
    },
  });
  if (!(result.skipped || fs.existsSync(result.popupJsPath))) {
    console.error(`Safari web export did not write ${result.popupJsPath}`);
    return false;
  }
  const name =
    target.config.displayName || target.config.name || target.dirName;
  console.log(
    `${result.skipped ? 'Skipped' : 'Exported'} Safari web bundle for ${name} → ${result.popupJsPath}`
  );
  return true;
}

/**
 * Export Safari RN Web entries to each target's sealed `Resources/popup.js`.
 * The one entry point for both `expo-targets export-safari` and the
 * "Export Safari Web Bundle" Xcode phase. `SKIP_SAFARI_EXPORT=1` is honoured
 * by `exportSafariWebBundle` itself.
 */
export function runExportSafari(
  projectRoot = process.cwd(),
  options: ExportSafariOptions = {}
): number {
  const targets = selectSafariTargets(
    loadProject(projectRoot).targets,
    options
  );
  if (targets.length === 0) {
    const filter = options.target ?? options.entryFile;
    if (filter) {
      console.error(`No safari target with entry matches ${filter}`);
      return 1;
    }
    console.log('No safari targets with entry found');
    return 0;
  }

  const platformProjectRoot = path.join(projectRoot, 'ios');
  const paths = {
    projectRoot,
    platformProjectRoot,
    // getProjectName takes the project root and looks inside ios/ itself.
    projectName: getProjectName(projectRoot),
  };
  return targets.every((target) => exportOne(target, paths)) ? 0 : 1;
}
