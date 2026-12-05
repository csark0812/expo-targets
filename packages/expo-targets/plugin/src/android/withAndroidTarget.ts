import { type ConfigPlugin, withDangerousMod } from '@expo/config-plugins';
import type { TargetConfig } from '../config';
import { generateImageResources } from './generateImageResources';
import { withAndroidTargetSourceSets } from './targetSourceSets';
import { withAndroidAppFunctions } from './withAndroidAppFunctions';
import { withAndroidAppIntents } from './withAndroidAppIntents';
import { withAndroidNotification } from './withAndroidNotification';
import { withAndroidShareAction } from './withAndroidShareAction';
import { withAndroidSystemService } from './withAndroidSystemService';
import { withAndroidWidget } from './withAndroidWidget';
import { isExpoUiAndroidWidget } from './withExpoUiAndroidWidgets';

const withAndroidImages: ConfigPlugin<TargetConfig & { directory: string }> = (
  config,
  targetConfig
) => {
  const images = targetConfig.android?.images;
  if (!images || Object.keys(images).length === 0) {
    return config;
  }

  return withDangerousMod(config, [
    'android',
    (cfg) => {
      generateImageResources({
        projectRoot: cfg.modRequest.projectRoot,
        targetDirectory: targetConfig.directory,
        targetName: targetConfig.name,
        images,
      });
      return cfg;
    },
  ]);
};

/**
 * Main orchestrator for Android target configuration.
 * Routes to type-specific plugins; always merges per-target android/
 * source sets when present (Wave 0+).
 */
export const withAndroidTarget: ConfigPlugin<
  TargetConfig & { directory: string }
> = (config, targetConfig) => {
  if (!targetConfig.platforms?.includes('android')) {
    return config;
  }

  let next = withAndroidImages(config, targetConfig);
  next = withAndroidTargetSourceSets(next, {
    name: targetConfig.name,
    type: targetConfig.type,
    directory: targetConfig.directory,
  });

  switch (targetConfig.type) {
    case 'widget':
      // expo-ui on Android is generated once for all targets by
      // withExpoUiAndroidWidgets (expo-widgets' plugin), not per target here.
      if (isExpoUiAndroidWidget(targetConfig)) {
        return next;
      }
      return withAndroidWidget(next, targetConfig);
    case 'app-intent':
      return withAndroidAppFunctions(
        withAndroidAppIntents(next, targetConfig),
        targetConfig
      );
    case 'share':
    case 'action':
      return withAndroidShareAction(next, targetConfig);
    case 'notification-service':
    case 'notification-content':
      return withAndroidNotification(next, targetConfig);
    case 'file-provider':
    case 'file-provider-ui':
    case 'credentials-provider':
    case 'keyboard':
    case 'call-directory':
    case 'print-service':
    case 'network-packet-tunnel':
      return withAndroidSystemService(next, targetConfig);
    default:
      return next;
  }
};
