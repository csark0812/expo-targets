import type { EventSubscription } from 'expo';
import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';
import type {
  LiveActivityAndroidConfig,
  LiveActivityConfig,
  TargetConfig,
} from '../../../plugin/src/config';
import { resolveLiveActivityConfigs } from '../../../plugin/src/ios/utils/resolveIosKinds';
import type {
  LiveActivityAttributesName,
  LiveActivityPayloadFor,
} from '../../generatedNames';
import {
  getExpoUiLiveActivityByAttributes,
  getExpoUiLiveActivityInstance,
  registerExpoUiLiveActivityAttributes,
} from '../../liveActivityLayout';
import { listTargets } from '../targetsConfig';

type NativeLiveActivity = {
  start: (
    attributesName: string,
    attributesJson: string,
    contentStateJson: string
  ) => Promise<string>;
  update: (activityId: string, contentStateJson: string) => Promise<boolean>;
  end: (activityId: string) => Promise<void>;
  endAll: () => Promise<void>;
  endAllForAttributes?: (attributesName: string) => Promise<void>;
  areActivitiesEnabled: () => Promise<boolean>;
  // iOS only (absent on Android and on hosts built before these existed).
  startWithOptions?: (
    attributesName: string,
    attributesJson: string,
    contentStateJson: string,
    optionsJson: string
  ) => Promise<string>;
  updateWithOptions?: (
    activityId: string,
    contentStateJson: string,
    optionsJson: string
  ) => Promise<boolean>;
  endWithOptions?: (activityId: string, optionsJson: string) => Promise<void>;
  getPushToken?: (activityId: string) => Promise<string | null>;
  observe?: (attributesName: string) => Promise<boolean>;
  // Android only.
  canPostLiveUpdates?: () => Promise<boolean>;
  openLiveUpdateSettings?: () => Promise<void>;
  observeActions?: () => Promise<boolean>;
  getPendingActions?: () => Promise<LiveActivityActionEvent[]>;
  addListener?: (
    eventName: LiveActivityEventName,
    listener: (event: never) => void
  ) => EventSubscription;
};

type LiveActivityEventName =
  | 'onPushToken'
  | 'onPushToStartToken'
  | 'onStateChange'
  | 'onAction';

/** A tap on an `ExpoTargetsLiveActivityAction` button in a Live Activity. */
export type LiveActivityActionEvent = {
  action: string;
  activityId: string;
  /** Empty when the Swift button did not pass `attributes:`. */
  attributesName: string;
  params: Record<string, unknown>;
  /** Milliseconds since epoch. */
  timestamp: number;
};

/** Date, or milliseconds since epoch. */
export type LiveActivityDate = Date | number;

/** Shared by start, update and end. */
export type LiveActivityContentOptions = {
  /** When the content goes stale; the system shows it as outdated after this. */
  staleDate?: LiveActivityDate;
  /** Orders this activity against others from the app (higher shows first). */
  relevanceScore?: number;
};

export type LiveActivityAlert = {
  title: string;
  body: string;
  /** `'default'` or a sound file name in the app bundle. */
  sound?: string;
};

/**
 * Android Live Update values for one start or update. They win over the keys
 * mapped in `ios.liveActivity.android`. Ignored on iOS.
 */
export type LiveActivityAndroidValues = {
  title?: string;
  text?: string;
  /** 0 to `progressMax`. */
  progress?: number;
  progressMax?: number;
  /** Show a moving bar instead of a value. */
  indeterminate?: boolean;
  /** Milestone dots, in `progress` units. */
  points?: number[];
  /** Status-bar chip text. Fits fully under 7 characters. */
  chipText?: string;
  /** The chip counts down to this time. */
  countdownTo?: LiveActivityDate;
  /** Ask for promotion to a Live Update chip. Default true. */
  promoted?: boolean;
};

export type LiveActivityUpdateOptions = LiveActivityContentOptions & {
  /** Lights the screen and shows an alert (Dynamic Island expands). */
  alert?: LiveActivityAlert;
  /** Android Live Update values (Android 16 chip and progress bar). */
  android?: LiveActivityAndroidValues;
};

export type LiveActivityEndOptions<S = LiveActivityContentState> =
  LiveActivityContentOptions & {
    /** Final content shown until the activity is dismissed. */
    contentState?: S;
    /**
     * `'immediate'` (default, matches earlier releases), `'default'` (system
     * keeps it on the Lock Screen up to 4 hours), or a date to remove it by.
     */
    dismissalPolicy?: 'immediate' | 'default' | LiveActivityDate;
  };

export type LiveActivityPushTokenEvent = {
  activityId: string;
  attributesName: string;
  /** Hex APNs token for updating this activity. */
  token: string;
};

export type LiveActivityPushToStartTokenEvent = {
  attributesName: string;
  /** Hex APNs push-to-start token (iOS 17.2+). */
  token: string;
};

export type LiveActivityState =
  | 'active'
  | 'ended'
  | 'dismissed'
  | 'stale'
  | 'pending';

export type LiveActivityStateEvent = {
  activityId: string;
  attributesName: string;
  state: LiveActivityState;
};

export type LiveActivityContentState = Record<
  string,
  string | number | boolean
>;

export type LiveActivityStartOptions = {
  attributes: LiveActivityContentState;
  contentState: LiveActivityContentState;
  /**
   * When true (default), end activities for this attributesName before start.
   * Does not call global `endAll`.
   */
  replaceExisting?: boolean;
} & LiveActivityStartExtras;

export type LiveActivityStartExtras = LiveActivityContentOptions & {
  /** Broadcast push channel id (iOS 18+). Overrides `pushType` for this start. */
  channelId?: string;
  /** Android Live Update values (Android 16 chip and progress bar). */
  android?: LiveActivityAndroidValues;
  /**
   * iOS 26+: start at this time, even if the app is in the background. The
   * activity is `pending` until then. Pass `alert` to set the start alert.
   */
  startAt?: LiveActivityDate;
  /** Alert the system shows when a scheduled activity starts (`startAt`). */
  alert?: LiveActivityAlert;
  /**
   * iOS 18+: `'transient'` shows only in the Dynamic Island and ends when the
   * person leaves it. Default `'standard'`.
   */
  style?: 'standard' | 'transient';
};

export type LiveActivityHandle<
  N extends LiveActivityAttributesName = LiveActivityAttributesName,
> = {
  attributesName: N;
  start: (
    options: {
      attributes: LiveActivityPayloadFor<N>['attributes'];
      contentState: LiveActivityPayloadFor<N>['contentState'];
      replaceExisting?: boolean;
    } & LiveActivityStartExtras
  ) => Promise<string>;
  update: (
    activityId: string,
    contentState: LiveActivityPayloadFor<N>['contentState'],
    options?: LiveActivityUpdateOptions
  ) => Promise<boolean>;
  end: (
    activityId: string,
    options?: LiveActivityEndOptions<LiveActivityPayloadFor<N>['contentState']>
  ) => Promise<void>;
  /** Current APNs update token (hex), or null (no `pushType: "token"`, Android, not issued yet). */
  getPushToken: (activityId: string) => Promise<string | null>;
  /** Fires when iOS issues or rotates an activity's update token. Send each to your server. */
  addPushTokenListener: (
    listener: (event: LiveActivityPushTokenEvent) => void
  ) => EventSubscription;
  /** Fires with the push-to-start token for this attributes type (iOS 17.2+). */
  addPushToStartTokenListener: (
    listener: (event: LiveActivityPushToStartTokenEvent) => void
  ) => EventSubscription;
  /** Fires when an activity of this type becomes active, stale, ended or dismissed. */
  addStateListener: (
    listener: (event: LiveActivityStateEvent) => void
  ) => EventSubscription;
  /**
   * Fires when someone taps an `ExpoTargetsLiveActivityAction` button in an
   * activity of this type (iOS 17+). Taps from buttons without `attributes:`
   * reach every handle's listener.
   */
  addActionListener: (
    listener: (event: LiveActivityActionEvent) => void
  ) => EventSubscription;
};

function getNative(): NativeLiveActivity {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    throw new Error(
      '[expo-targets] LiveActivity is only available on iOS and Android.'
    );
  }
  return requireNativeModule<NativeLiveActivity>('ExpoTargetsLiveActivity');
}

function liveActivityConfigs(): {
  target: TargetConfig;
  config: LiveActivityConfig;
}[] {
  const rows: { target: TargetConfig; config: LiveActivityConfig }[] = [];
  for (const target of listTargets()) {
    if (target.type !== 'widget') {
      continue;
    }
    for (const config of resolveLiveActivityConfigs(target)) {
      if (config.attributesName) {
        rows.push({ target, config });
      }
    }
  }
  return rows;
}

function resolveMatch(attributesName: string): {
  target: TargetConfig;
  config: LiveActivityConfig;
} {
  const matches = liveActivityConfigs().filter(
    (x) => x.config.attributesName === attributesName
  );
  if (matches.length === 0) {
    const names = liveActivityConfigs()
      .map((x) => x.config.attributesName)
      .join(', ');
    throw new Error(
      `[expo-targets] Unknown Live Activity attributesName "${attributesName}". ` +
        `Configured: ${names || '(none)'}. ` +
        `Use createTarget('Folder').liveActivity('${attributesName}') from the widget target entry.`
    );
  }
  return matches[0];
}

function resolveAttributesConfig(attributesName: string): LiveActivityConfig {
  return resolveMatch(attributesName).config;
}

function ensureExpoUiAttributesLink(attributesName: string): void {
  const { target } = resolveMatch(attributesName);
  if (target.entry) {
    registerExpoUiLiveActivityAttributes(attributesName, target.name);
  }
}

function mergeExpoUiProps(options: {
  attributes: Record<string, unknown>;
  contentState: Record<string, unknown>;
}): Record<string, unknown> {
  return { ...options.attributes, ...options.contentState };
}

async function endActivitiesForAttributes(
  attributesName: string
): Promise<void> {
  const native = getNative();
  if (typeof native.endAllForAttributes === 'function') {
    await native.endAllForAttributes(attributesName);
    return;
  }
  await native.endAll();
}

function assertScheduledStartSupported(
  attributesName: string,
  target: TargetConfig,
  startAt: LiveActivityDate | undefined
): void {
  if (startAt === undefined) {
    return;
  }
  if (Platform.OS !== 'ios') {
    throw new Error(
      '[expo-targets] LiveActivity startAt (scheduled start) is iOS 26+ only.'
    );
  }
  if (target.entry) {
    throw new Error(
      `[expo-targets] startAt needs a native (CNG) Live Activity; "${attributesName}" is an expo-ui one.`
    );
  }
}

function startExpoUiLiveActivity(
  attributesName: string,
  target: TargetConfig,
  options: { attributes?: unknown; contentState?: unknown }
): string {
  ensureExpoUiAttributesLink(attributesName);
  const factory = getExpoUiLiveActivityByAttributes(attributesName);
  if (!factory) {
    throw new Error(
      `[expo-targets] liveActivity("${attributesName}") for expo-ui widget ` +
        `"${target.name}" requires createLiveActivityLayout('${target.name}', Layout) ` +
        `in the widget entry (same file as createTarget).`
    );
  }
  const instance = factory.start(
    mergeExpoUiProps({
      attributes: (options.attributes ?? {}) as Record<string, unknown>,
      contentState: (options.contentState ?? {}) as Record<string, unknown>,
    })
  );
  return instance.id;
}

/** Start a Live Activity by configured attributesName (used by target handles). */
export async function startLiveActivity<N extends LiveActivityAttributesName>(
  attributesName: N,
  options: {
    attributes: LiveActivityPayloadFor<N>['attributes'];
    contentState: LiveActivityPayloadFor<N>['contentState'];
    replaceExisting?: boolean;
  } & LiveActivityStartExtras
): Promise<string> {
  if (options.replaceExisting !== false) {
    await endActivitiesForAttributes(attributesName);
  }
  const { target, config } = resolveMatch(attributesName);
  assertScheduledStartSupported(attributesName, target, options.startAt);
  if (target.entry) {
    return startExpoUiLiveActivity(attributesName, target, options);
  }
  const native = getNative();
  const attributesJson = JSON.stringify(options.attributes ?? {});
  const contentStateJson = JSON.stringify(options.contentState ?? {});
  const extras = encodeOptions({
    staleDate: options.staleDate,
    relevanceScore: options.relevanceScore,
    channelId: options.channelId,
    android: androidPayload(config.android, options.android),
    startAt: options.startAt,
    style: options.style,
    alert: options.alert,
  });
  if (extras && typeof native.startWithOptions === 'function') {
    return native.startWithOptions(
      attributesName,
      attributesJson,
      contentStateJson,
      extras
    );
  }
  return native.start(attributesName, attributesJson, contentStateJson);
}

function toMs(date: LiveActivityDate | undefined): number | undefined {
  if (date === undefined) {
    return;
  }
  return date instanceof Date ? date.getTime() : date;
}

type AndroidPayload = {
  mapping?: LiveActivityAndroidConfig;
  values?: Record<string, unknown>;
};

/**
 * `{ mapping, values }` for the Android native module, or undefined on iOS and
 * when neither is set. The mapping is sent on start; Android keeps it per activity.
 */
export function androidPayload(
  mapping: LiveActivityAndroidConfig | undefined,
  values: LiveActivityAndroidValues | undefined,
  platform: string = Platform.OS
): AndroidPayload | undefined {
  if (platform !== 'android' || !(mapping || values)) {
    return;
  }
  const out: AndroidPayload = {};
  if (mapping) out.mapping = mapping;
  if (values) {
    const { countdownTo, ...rest } = values;
    out.values =
      countdownTo === undefined
        ? rest
        : { ...rest, countdownTo: toMs(countdownTo) };
  }
  return out;
}

/** JSON for the native *WithOptions calls, or null when nothing is set. */
export function encodeOptions(options: {
  android?: AndroidPayload;
  startAt?: LiveActivityDate;
  style?: 'standard' | 'transient';
  staleDate?: LiveActivityDate;
  relevanceScore?: number;
  channelId?: string;
  alert?: LiveActivityAlert;
  contentState?: unknown;
  dismissalPolicy?: 'immediate' | 'default' | LiveActivityDate;
}): string | null {
  const { contentState, dismissalPolicy, staleDate, startAt, ...plain } =
    options;
  const out: Record<string, unknown> = {
    staleDate: toMs(staleDate),
    ...plain,
    startAt: toMs(startAt),
    contentStateJson:
      contentState === undefined ? undefined : JSON.stringify(contentState),
    dismissalPolicy:
      typeof dismissalPolicy === 'string'
        ? dismissalPolicy
        : toMs(dismissalPolicy),
  };
  for (const key of Object.keys(out)) {
    if (out[key] === undefined) delete out[key];
  }
  return Object.keys(out).length > 0 ? JSON.stringify(out) : null;
}

export async function updateLiveActivity<N extends LiveActivityAttributesName>(
  activityId: string,
  contentState: LiveActivityPayloadFor<N>['contentState'],
  options?: LiveActivityUpdateOptions
): Promise<boolean> {
  const expoUi = getExpoUiLiveActivityInstance(activityId);
  if (expoUi) {
    await expoUi.update(
      (contentState ?? {}) as unknown as Record<string, unknown>
    );
    return true;
  }
  const native = getNative();
  const contentStateJson = JSON.stringify(contentState ?? {});
  const extras = options
    ? encodeOptions({
        ...options,
        android: androidPayload(undefined, options.android),
      })
    : null;
  if (extras && typeof native.updateWithOptions === 'function') {
    return native.updateWithOptions(activityId, contentStateJson, extras);
  }
  return native.update(activityId, contentStateJson);
}

export async function endLiveActivity(
  activityId: string,
  options?: LiveActivityEndOptions<unknown>
): Promise<void> {
  const expoUi = getExpoUiLiveActivityInstance(activityId);
  if (expoUi) {
    await expoUi.end();
    return;
  }
  const native = getNative();
  const extras = options
    ? encodeOptions({ ...options, android: undefined })
    : null;
  if (extras && typeof native.endWithOptions === 'function') {
    return native.endWithOptions(activityId, extras);
  }
  return native.end(activityId);
}

/** APNs update token (hex) for a running activity, or null. */
export async function getLiveActivityPushToken(
  activityId: string
): Promise<string | null> {
  const expoUi = getExpoUiLiveActivityInstance(activityId);
  if (expoUi) {
    return expoUi.getPushToken();
  }
  const native = getNative();
  if (typeof native.getPushToken !== 'function') {
    return null;
  }
  return native.getPushToken(activityId);
}

const noopSubscription: EventSubscription = { remove: () => {} };

function addLiveActivityListener<E extends { attributesName: string }>(
  attributesName: string,
  eventName: LiveActivityEventName,
  listener: (event: E) => void
): EventSubscription {
  if (Platform.OS !== 'ios') {
    return noopSubscription;
  }
  const native = getNative();
  if (
    typeof native.addListener !== 'function' ||
    typeof native.observe !== 'function'
  ) {
    return noopSubscription;
  }
  const subscription = native.addListener(eventName, ((event: E) => {
    if (event.attributesName === attributesName) {
      listener(event);
    }
  }) as (event: never) => void);
  void native.observe(attributesName);
  return subscription;
}

/**
 * All Live Activity button taps (any attributes type). The first listener
 * starts delivery; taps that came while JS was not listening stay in
 * `getPendingLiveActivityActions()`.
 */
export function addLiveActivityActionListener(
  listener: (event: LiveActivityActionEvent) => void
): EventSubscription {
  if (Platform.OS !== 'ios') {
    return noopSubscription;
  }
  const native = getNative();
  if (
    typeof native.addListener !== 'function' ||
    typeof native.observeActions !== 'function'
  ) {
    return noopSubscription;
  }
  const subscription = native.addListener('onAction', ((
    event: LiveActivityActionEvent
  ) => listener(event)) as (event: never) => void);
  void native.observeActions();
  return subscription;
}

/** Taps that arrived while no listener was bound. Reading clears them. */
export async function getPendingLiveActivityActions(): Promise<
  LiveActivityActionEvent[]
> {
  if (Platform.OS !== 'ios') {
    return [];
  }
  const native = getNative();
  return typeof native.getPendingActions === 'function'
    ? native.getPendingActions()
    : [];
}

export async function endAllLiveActivities(): Promise<void> {
  return getNative().endAll();
}

export async function areLiveActivitiesEnabled(): Promise<boolean> {
  return getNative().areActivitiesEnabled();
}

/**
 * Android 16+: whether the user lets the app post Live Updates (status-bar
 * chips). False on iOS and older Android, where activities still post as
 * regular ongoing notifications.
 */
export async function canPostLiveUpdates(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false;
  }
  const native = getNative();
  return typeof native.canPostLiveUpdates === 'function'
    ? native.canPostLiveUpdates()
    : false;
}

/** Android: open the app's Live Updates setting. No-op on iOS. */
export async function openLiveUpdateSettings(): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }
  await getNative().openLiveUpdateSettings?.();
}

/** Target-scoped Live Activity handle (preferred host API). */
export function buildLiveActivityHandle<N extends LiveActivityAttributesName>(
  attributesName: N
): LiveActivityHandle<N> {
  resolveAttributesConfig(attributesName);
  ensureExpoUiAttributesLink(attributesName);
  return {
    attributesName,
    start: (options) => startLiveActivity(attributesName, options),
    update: (activityId, contentState, options) =>
      updateLiveActivity(activityId, contentState, options),
    end: (activityId, options) => endLiveActivity(activityId, options),
    getPushToken: getLiveActivityPushToken,
    addPushTokenListener: (listener) =>
      addLiveActivityListener(attributesName, 'onPushToken', listener),
    addPushToStartTokenListener: (listener) =>
      addLiveActivityListener(attributesName, 'onPushToStartToken', listener),
    addStateListener: (listener) =>
      addLiveActivityListener(attributesName, 'onStateChange', listener),
    addActionListener: (listener) =>
      addLiveActivityActionListener((event) => {
        if (!event.attributesName || event.attributesName === attributesName) {
          listener(event);
        }
      }),
  };
}

/**
 * @deprecated Use `createTarget('Folder').liveActivity('AttributesName')` from the widget target entry.
 */
export function createLiveActivity<N extends LiveActivityAttributesName>(
  attributesName: N
): LiveActivityHandle<N> {
  return buildLiveActivityHandle(attributesName);
}

/** OS / session helpers. Prefer target handles for start/update/end. */
export const LiveActivity = {
  /** @deprecated Use `createTarget('Folder').liveActivity('AttributesName')`. */
  create: createLiveActivity,

  /** @deprecated Use the handle from `.liveActivity(...)`. */
  start: startLiveActivity,

  update: updateLiveActivity,
  end: endLiveActivity,
  endAll: endAllLiveActivities,
  getPushToken: getLiveActivityPushToken,
  areActivitiesEnabled: areLiveActivitiesEnabled,
  canPostLiveUpdates,
  openLiveUpdateSettings,
  addActionListener: addLiveActivityActionListener,
  getPendingActions: getPendingLiveActivityActions,
};
