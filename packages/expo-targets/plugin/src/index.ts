import type { ConfigPlugin } from '@expo/config-plugins';

import { withAndroidAppBuildGradle } from './android/withAndroidAppBuildGradle';
import { withExpoTargetsGenerated } from './ios/cng/withExpoTargetsGenerated';
import { resolveTargetsRoot } from './targetsRoot';
import { withTargetsDir } from './withTargetsDir';

export type { ExpoConfig } from '@expo/config-types';
// Export types for use in config files
export type {
  AndroidWidgetProviderConfig,
  AppIntentHostConfig,
  AppShortcutConfig,
  IosKindConfig,
  LiveActivityAndroidConfig,
  LiveActivityConfig,
  TargetConfig,
  TargetConfigFunction,
  UiMode,
} from './config';

const withExpoTargets: ConfigPlugin<{
  debug?: boolean;
  targetsRoot?: string;
}> = (config, options) => {
  // Register CNG xcodeproj wiring *before* withTargetsDir so it runs *after*
  // extension targets exist (Expo mod interception is LIFO). Plans read
  // config.extra.targets at mod time (populated by withTargetsDir at compose).
  const targetsRoot = resolveTargetsRoot(options?.targetsRoot);
  config = withExpoTargetsGenerated(config, { targetsRoot });
  config = withTargetsDir(config, { ...options, targetsRoot });
  config = withAndroidAppBuildGradle(config);
  return config;
};

export default withExpoTargets;
