import fs from 'node:fs';

import type { Logger } from '../../../logger';
import type { LocalePlan } from '../../plan/types';
import * as File from '../../utils/file';

function escapeStrings(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n');
}

/**
 * String entries of an Expo-style locale JSON: top-level strings, plus the
 * `ios` object's strings (which win).
 */
export function localeStrings(json: unknown): Record<string, string> {
  const strings: Record<string, string> = {};
  const collect = (source: unknown) => {
    if (!source || typeof source !== 'object') return;
    for (const [key, value] of Object.entries(source)) {
      if (typeof value === 'string') strings[key] = value;
    }
  };
  collect(json);
  collect((json as { ios?: unknown } | undefined)?.ios);
  return strings;
}

/** `"KEY" = "value";` lines, sorted so the file is stable across prebuilds. */
export function formatInfoPlistStrings(
  strings: Record<string, string>
): string {
  return `${Object.keys(strings)
    .sort()
    .map((key) => `"${escapeStrings(key)}" = "${escapeStrings(strings[key])}";`)
    .join('\n')}\n`;
}

function readLocale(plan: LocalePlan): Record<string, string> {
  if ('values' in plan.source) {
    return localeStrings(plan.source.values);
  }
  const { jsonPath } = plan.source;
  if (!fs.existsSync(jsonPath)) {
    throw new Error(
      `ios.locales.${plan.language}: file not found: ${jsonPath}`
    );
  }
  return localeStrings(JSON.parse(fs.readFileSync(jsonPath, 'utf8')));
}

/** Write each planned `<lang>.lproj/InfoPlist.strings`. */
export function applyLocalePlans(plans: LocalePlan[], logger?: Logger): void {
  for (const plan of plans) {
    File.writeFileSafe(
      plan.stringsPath,
      formatInfoPlistStrings(readLocale(plan))
    );
  }
  if (plans.length > 0) {
    logger?.log(
      `Generated InfoPlist.strings for ${plans.map((p) => p.language).join(', ')}`
    );
  }
}
