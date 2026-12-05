import fs from 'node:fs';
import path from 'node:path';
import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
} from '@expo/config-plugins';
import type { TargetConfig } from '../config';
import {
  activityClassName,
  resolveAndroidShortcuts,
  SHORTCUTS_RESOURCE,
  shortcutStringsXml,
  shortcutsXml,
} from './appIntentShortcuts';

type AppIntentProps = TargetConfig & { directory: string };

const SHORTCUTS_META = 'android.app.shortcuts';

function mainActivityClass(manifest: any, packageName: string): string {
  const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  return activityClassName(activity.$['android:name'], packageName);
}

/** Points the launcher activity at the generated shortcuts, unless the app has its own. */
function addShortcutsMeta(manifest: any): boolean {
  const activity: any = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  activity['meta-data'] = activity['meta-data'] || [];
  const hit = activity['meta-data'].find(
    (m: any) => m.$?.['android:name'] === SHORTCUTS_META
  );
  const resource = `@xml/${SHORTCUTS_RESOURCE}`;
  if (hit && hit.$['android:resource'] !== resource) return false;
  if (!hit) {
    activity['meta-data'].push({
      $: { 'android:name': SHORTCUTS_META, 'android:resource': resource },
    });
  }
  return true;
}

function writeResources(
  projectRoot: string,
  files: { xml: string; strings: string }
): void {
  const res = path.join(projectRoot, 'android/app/src/main/res');
  fs.mkdirSync(path.join(res, 'xml'), { recursive: true });
  fs.mkdirSync(path.join(res, 'values'), { recursive: true });
  fs.writeFileSync(
    path.join(res, 'xml', `${SHORTCUTS_RESOURCE}.xml`),
    files.xml
  );
  fs.writeFileSync(
    path.join(res, 'values', `${SHORTCUTS_RESOURCE}_strings.xml`),
    files.strings
  );
}

/**
 * `type: "app-intent"` on Android: launcher shortcuts for config intents.
 * The JS handlers (`useAppIntent`) are the same as on iOS.
 */
export const withAndroidAppIntents: ConfigPlugin<AppIntentProps> = (
  config,
  props
) => {
  const { shortcuts, skipped } = resolveAndroidShortcuts(props.intents ?? []);
  if (skipped.length > 0) {
    console.warn(
      `[expo-targets] ${props.name}: no Android shortcut for ${skipped.join(', ')}.`
    );
  }
  if (shortcuts.length === 0) return config;
  const packageName = AndroidConfig.Package.getPackage(config);
  if (!packageName) {
    throw new Error(
      `[expo-targets] ${props.name}: set android.package to generate App Intent shortcuts.`
    );
  }
  return withAndroidManifest(config, (cfg) => {
    const activityClass = mainActivityClass(cfg.modResults, packageName);
    if (!addShortcutsMeta(cfg.modResults)) {
      console.warn(
        `[expo-targets] ${props.name}: the main activity already declares ${SHORTCUTS_META}; App Intent shortcuts were not added.`
      );
      return cfg;
    }
    writeResources(cfg.modRequest.projectRoot, {
      xml: shortcutsXml(shortcuts, { packageName, activityClass }),
      strings: shortcutStringsXml(shortcuts),
    });
    return cfg;
  });
};
