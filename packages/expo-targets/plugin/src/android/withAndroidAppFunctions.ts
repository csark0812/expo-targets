import fs from 'node:fs';
import path from 'node:path';
import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withProjectBuildGradle,
} from '@expo/config-plugins';
import type { TargetConfig } from '../config';
import {
  APP_FUNCTIONS_SERVICE,
  APP_FUNCTIONS_SUBPACKAGE,
  APP_FUNCTIONS_VERSION,
  APP_FUNCTIONS_XML,
  appFunctionIntents,
  generateAppFunctionsKotlin,
  KSP_VERSION,
  validateAppFunctionIntents,
} from './appFunctionsCodegen';
import { upsertComponent } from './manifest';

type Props = TargetConfig & { directory: string };

const KSP_CLASSPATH = `classpath('com.google.devtools.ksp:symbol-processing-gradle-plugin:${KSP_VERSION}')`;
const KSP_APPLY = 'apply plugin: "com.google.devtools.ksp"';
const DEPS_MARKER = '// expo-targets: AppFunctions';

/** Adds the KSP Gradle plugin to the root buildscript classpath. */
export function addKspClasspath(contents: string): string {
  if (contents.includes('symbol-processing-gradle-plugin')) return contents;
  return contents.replace(
    /(buildscript\s*\{[\s\S]*?dependencies\s*\{)/,
    `$1\n    ${KSP_CLASSPATH}`
  );
}

/** Applies KSP and adds the AppFunctions library to the app module. */
export function addAppFunctionsDeps(contents: string): string {
  if (contents.includes(DEPS_MARKER)) return contents;
  const withPlugin = contents.replace(
    /(apply plugin: ["']com\.facebook\.react["'])/,
    `$1\n${KSP_APPLY}`
  );
  return withPlugin.replace(
    /(\ndependencies\s*\{)/,
    `$1
    ${DEPS_MARKER}
    implementation("androidx.appfunctions:appfunctions:${APP_FUNCTIONS_VERSION}")
    ksp("androidx.appfunctions:appfunctions-compiler:${APP_FUNCTIONS_VERSION}")`
  );
}

function serviceComponent(className: string) {
  return {
    $: {
      'android:name': className,
      'android:permission': 'android.permission.BIND_APP_FUNCTION_SERVICE',
      'android:exported': 'true',
    },
    property: [
      {
        $: {
          'android:name': 'android.app.appfunctions.schema',
          'android:value': 'app_functions_schema.xsd',
        },
      },
      {
        $: {
          'android:name': 'android.app.appfunctions.v2',
          'android:value': `${APP_FUNCTIONS_XML}.xml`,
        },
      },
    ],
    'intent-filter': [
      {
        action: [
          {
            $: {
              'android:name': 'android.app.appfunctions.AppFunctionService',
            },
          },
        ],
      },
    ],
  };
}

/**
 * Experimental: `android.appFunctions` on an `app-intent` target. Generates an
 * AppFunction entry point whose functions call the JS intent handlers.
 */
export const withAndroidAppFunctions: ConfigPlugin<Props> = (config, props) => {
  const intents = appFunctionIntents(props.intents ?? []);
  if (!props.android?.appFunctions || intents.length === 0) return config;
  validateAppFunctionIntents(intents, `Target "${props.name}"`);
  const packageName = AndroidConfig.Package.getPackage(config);
  if (!packageName) {
    throw new Error(
      `[expo-targets] ${props.name}: set android.package to generate AppFunctions.`
    );
  }
  const kotlinPackage = `${packageName}.${APP_FUNCTIONS_SUBPACKAGE}`;

  let next = withProjectBuildGradle(config, (cfg) => {
    cfg.modResults.contents = addKspClasspath(cfg.modResults.contents);
    return cfg;
  });
  next = withAppBuildGradle(next, (cfg) => {
    cfg.modResults.contents = addAppFunctionsDeps(cfg.modResults.contents);
    return cfg;
  });
  next = withAndroidManifest(next, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(
      cfg.modResults
    );
    upsertComponent(
      app,
      'service',
      serviceComponent(`${kotlinPackage}.${APP_FUNCTIONS_SERVICE}`)
    );
    return cfg;
  });
  return withDangerousMod(next, [
    'android',
    (cfg) => {
      const dir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app/src/main/java',
        ...kotlinPackage.split('.')
      );
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, `${APP_FUNCTIONS_SERVICE}Base.kt`),
        generateAppFunctionsKotlin(packageName, intents)
      );
      return cfg;
    },
  ]);
};
