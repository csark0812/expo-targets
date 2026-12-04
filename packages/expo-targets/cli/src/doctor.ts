import process from 'node:process';

import { checkAppGroups } from './checks/appGroups';
import { checkBundleIds } from './checks/bundleIds';
import { warnLegacyConfigName } from './checks/configFilename';
import { warnDualWidgets } from './checks/dualWidgets';
import {
  checkEasCredentialErrors,
  checkEasCredentialWarnings,
} from './checks/easCredentials';
import { checkEntries } from './checks/entries';
import { checkGeneratedTypes } from './checks/generatedTypes';
import { nativeUnlinkSummaries } from './checks/heavyExclusions';
import { checkLiveActivitiesConfig } from './checks/liveActivitiesConfig';
import { checkLiveActivityHostApi } from './checks/liveActivityHostApi';
import { checkLiveActivityKind } from './checks/liveActivityKind';
import { checkMetro } from './checks/metro';
import { checkNameSync } from './checks/nameSync';
import { checkPlugin } from './checks/plugin';
import { warnSealedZone } from './checks/sealedZone';
import { checkUiMode } from './checks/uiMode';
import { warnUnusedWidgetBundle } from './checks/unusedWidgetBundle';
import { warnExtensionBundleExport } from './checks/updateScript';
import { loadProject } from './project';
import type { CheckResult } from './types';

export interface DoctorReport {
  errors: CheckResult[];
  warnings: CheckResult[];
  passed: string[];
}

type ProjectContext = ReturnType<typeof loadProject>;

function checkConfigError(ctx: ProjectContext): CheckResult[] {
  if (!ctx.configError) {
    return [];
  }
  return [
    {
      ok: false,
      level: 'error',
      title: 'App config',
      message: `Could not read the Expo app config: ${ctx.configError}`,
      fix: 'Run `npx expo config` to see the same error from Expo CLI.',
    },
  ];
}

/** Each check runs once; its results feed both the report and the "passed" list. */
function runChecks(ctx: ProjectContext): {
  results: CheckResult[];
  passed: string[];
} {
  const plugin = checkPlugin(ctx);
  const metro = checkMetro(ctx);
  const appGroups = checkAppGroups(ctx);
  const entries = checkEntries(ctx);
  const nameSync = checkNameSync(ctx);

  const results: CheckResult[] = [
    ...checkConfigError(ctx),
    ...(plugin ? [plugin] : []),
    ...(metro ? [metro] : []),
    ...appGroups,
    ...checkBundleIds(ctx),
    ...entries,
    ...nameSync,
    ...checkLiveActivityKind(ctx),
    ...checkLiveActivitiesConfig(ctx),
    ...checkEasCredentialErrors(ctx),
    ...checkGeneratedTypes(ctx),
    ...warnLegacyConfigName(ctx),
    ...warnUnusedWidgetBundle(ctx),
    ...warnSealedZone(ctx),
    ...warnDualWidgets(ctx),
    ...checkLiveActivityHostApi(ctx),
    ...checkUiMode(ctx),
    ...warnExtensionBundleExport(ctx),
    ...checkEasCredentialWarnings(ctx),
  ];

  const passed: string[] = [];
  if (!plugin) {
    passed.push('Expo plugin registered');
  }
  if (!metro) {
    passed.push('Metro config');
  }
  if (appGroups.length === 0 && ctx.targets.length > 0) {
    passed.push('App Groups');
  }
  if (entries.length === 0) {
    passed.push('Entry files');
  }
  if (nameSync.length === 0) {
    passed.push('Name sync');
  }
  passed.push(...nativeUnlinkSummaries(ctx));
  return { results, passed };
}

export function runDoctor(projectRoot = process.cwd()): DoctorReport {
  const { results, passed } = runChecks(loadProject(projectRoot));
  // Severity comes from each result, not from which check produced it.
  return {
    errors: results.filter((r) => r.level === 'error'),
    warnings: results.filter((r) => r.level !== 'error'),
    passed,
  };
}

function printSection(
  label: string,
  items: CheckResult[],
  prefix: string
): void {
  if (items.length === 0) {
    return;
  }
  console.log(`\n${label}:`);
  for (const item of items) {
    console.log(`  ${prefix} [${item.title}] ${item.message}`);
    if (item.fix) {
      console.log(`    → ${item.fix.split('\n').join('\n      ')}`);
    }
  }
}

function printPassed(passed: string[]): void {
  if (passed.length === 0) {
    return;
  }
  console.log('\n✓ Passed:');
  for (const item of passed) {
    console.log(`  • ${item}`);
  }
}

function printSummary(report: DoctorReport): void {
  if (report.errors.length > 0) {
    return;
  }
  if (report.passed.length === 0 && report.warnings.length === 0) {
    console.log('No targets found under targets/.');
    return;
  }
  console.log('\nAll checks passed.');
}

export function printDoctorReport(report: DoctorReport): number {
  printPassed(report.passed);
  printSection('⚠ Warnings', report.warnings, '•');
  printSection('✗ Failed', report.errors, '•');
  printSummary(report);
  return report.errors.length > 0 ? 1 : 0;
}
