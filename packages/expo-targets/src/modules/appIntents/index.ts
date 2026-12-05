import type { EventSubscription } from 'expo';
import * as Expo from 'expo';
import { useEffect, useRef } from 'react';

/**
 * Config-declared App Intents (`intents` on a `type: "app-intent"` target).
 * Siri and Shortcuts run the generated Swift intent, which hands its
 * parameters to the handler registered here and speaks the returned dialog.
 * See docs/app-intents.md.
 */

/** Parameter values as JS receives them (dates are ISO strings, URLs strings, enums their `value`). */
export type AppIntentParams = Record<
  string,
  string | number | boolean | { id: string; title: string; subtitle?: string }
>;

/** What a handler may return. */
export type AppIntentResult = {
  /** Spoken or shown by Siri / Shortcuts. Falls back to the config `dialog`. */
  dialog?: string;
  /** Output value for the next Shortcuts action. */
  value?: string;
};

export type AppIntentHandler<P extends AppIntentParams = AppIntentParams> = (
  params: P,
  info: { callId: string; name: string }
  // biome-ignore lint/suspicious/noConfusingVoidType: handlers may return nothing
) => AppIntentResult | void | Promise<AppIntentResult | void>;

/**
 * One item of app data Siri, Shortcuts and Spotlight can offer for an
 * `entity` parameter (`entities` in config). Handlers receive
 * `{ id, title, subtitle? }`.
 */
export type AppIntentEntity = {
  id: string;
  title: string;
  subtitle?: string;
  /** Extra words Siri and Shortcuts match on. */
  synonyms?: string[];
};

/** A call that arrived while no JS handler was registered. */
export type PendingAppIntent = {
  id: string;
  name: string;
  params: AppIntentParams;
  /** Milliseconds since epoch. */
  at: number;
};

type IntentEvent = { callId: string; name: string; params: string };

type NativeAppIntents = {
  registerHandler: (name: string) => Promise<void>;
  unregisterHandler: (name: string) => Promise<void>;
  resolve: (
    callId: string,
    dialog: string | null,
    value: string | null,
    error: string | null
  ) => Promise<void>;
  getPending: () => Promise<string>;
  setEntities?: (kind: string, json: string) => Promise<void>;
  getEntities?: (kind: string) => Promise<string>;
  clearPending: (ids: string[] | null) => Promise<void>;
  getFocusFilter?: () => string | null;
  addListener: ((
    eventName: 'onIntent',
    listener: (event: IntentEvent) => void
  ) => EventSubscription) &
    ((
      eventName: 'onFocusFilter',
      listener: (event: { params: string }) => void
    ) => EventSubscription);
};

let cachedNative: NativeAppIntents | null | undefined;
let subscription: EventSubscription | null = null;
const handlers = new Map<string, AppIntentHandler>();

function native(): NativeAppIntents | null {
  if (cachedNative === undefined) {
    // Namespace import: test suites mock `expo` with partial exports.
    cachedNative =
      Expo.requireOptionalNativeModule?.<NativeAppIntents>(
        'ExpoTargetsAppIntents'
      ) ?? null;
  }
  return cachedNative;
}

function parseParams(json: string): AppIntentParams {
  try {
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function handleEvent(mod: NativeAppIntents, event: IntentEvent) {
  const handler = handlers.get(event.name);
  if (!handler) {
    await mod.resolve(event.callId, null, null, null);
    return;
  }
  try {
    const result =
      (await handler(parseParams(event.params), {
        callId: event.callId,
        name: event.name,
      })) || {};
    await mod.resolve(
      event.callId,
      result.dialog ?? null,
      result.value ?? null,
      null
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await mod.resolve(event.callId, null, null, message);
  }
}

function ensureSubscribed(mod: NativeAppIntents) {
  if (subscription) return;
  subscription = mod.addListener('onIntent', (event) => {
    void handleEvent(mod, event);
  });
}

/**
 * Register the JS handler for a config-declared intent. Returns an
 * unsubscribe function. A later call for the same name replaces the handler.
 * No-op where the native module is missing (Android until AppFunctions, web).
 */
function setHandler<P extends AppIntentParams = AppIntentParams>(
  name: string,
  handler: AppIntentHandler<P>
): () => void {
  const mod = native();
  handlers.set(name, handler as AppIntentHandler);
  if (!mod) return () => handlers.delete(name);
  ensureSubscribed(mod);
  void mod.registerHandler(name);
  return () => {
    if (handlers.get(name) !== (handler as AppIntentHandler)) return;
    handlers.delete(name);
    void mod.unregisterHandler(name);
  };
}

/** Calls Siri or Shortcuts made while JS was not running, oldest first. */
async function getPending(): Promise<PendingAppIntent[]> {
  const mod = native();
  if (!mod) return [];
  try {
    const items = JSON.parse(await mod.getPending()) as {
      id: string;
      name: string;
      params: string;
      at: number;
    }[];
    return items.map((i) => ({ ...i, params: parseParams(i.params) }));
  } catch {
    return [];
  }
}

/** Drop pending calls by id, or all of them when `ids` is omitted. */
async function clearPending(ids?: string[]): Promise<void> {
  await native()?.clearPending(ids ?? null);
}

function checkEntities(kind: string, entities: AppIntentEntity[]): void {
  const ids = new Set<string>();
  for (const e of entities) {
    if (!(e.id && e.title)) {
      throw new Error(
        `[expo-targets] ${kind}: every entity needs an id and a title.`
      );
    }
    if (ids.has(e.id)) {
      throw new Error(`[expo-targets] ${kind}: duplicate entity id "${e.id}".`);
    }
    ids.add(e.id);
  }
}

/**
 * Replace the catalog for an entity kind (`entities[].name` in config).
 * Refreshes App Shortcut phrases and, for `spotlight: true`, the Spotlight
 * index. The whole list is rejected when an id or title is empty or an id
 * repeats. Catalogs live in UserDefaults: keep them to a few hundred items.
 */
async function setEntities(
  kind: string,
  entities: AppIntentEntity[]
): Promise<void> {
  checkEntities(kind, entities);
  await native()?.setEntities?.(kind, JSON.stringify(entities));
}

/** The catalog last written for `kind`. */
async function getEntities(kind: string): Promise<AppIntentEntity[]> {
  const json = await native()?.getEntities?.(kind);
  if (!json) return [];
  try {
    return JSON.parse(json) as AppIntentEntity[];
  } catch {
    return [];
  }
}

/**
 * The values the user set for the current Focus (config `focusFilter`), or
 * `null` before any Focus has applied the filter.
 */
function getFocusFilter(): AppIntentParams | null {
  const json = native()?.getFocusFilter?.();
  return json ? parseParams(json) : null;
}

export const AppIntents = {
  /** True where the native module is linked (iOS builds with expo-targets). */
  isAvailable: (): boolean => native() !== null,
  setHandler,
  setEntities,
  getEntities,
  getPending,
  clearPending,
  getFocusFilter,
};

/**
 * Handle a config-declared intent while the calling component is mounted.
 * The latest `handler` is always used, without re-registering.
 */
export function useAppIntent<P extends AppIntentParams = AppIntentParams>(
  name: string,
  handler: AppIntentHandler<P>
): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(
    () => setHandler<P>(name, (params, info) => ref.current(params, info)),
    [name]
  );
}

/**
 * Follow the Focus filter (config `focusFilter`): called with the current
 * values on mount, then each time the user's Focus changes them.
 */
export function useFocusFilter<P extends AppIntentParams = AppIntentParams>(
  listener: (params: P | null) => void
): void {
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => {
    const mod = native();
    ref.current(getFocusFilter() as P | null);
    if (!mod) return;
    const sub = mod.addListener('onFocusFilter', (event) => {
      ref.current(parseParams(event.params) as P);
    });
    return () => sub.remove();
  }, []);
}

/** Intent name the generated in-app search intent (config `appSearch`) calls. */
const APP_SEARCH_HANDLER = 'ExpoTargetsAppSearch';

/**
 * Handle in-app search from Siri, Shortcuts and Apple Intelligence (config
 * `appSearch: true`). iOS opens the app and calls `handler` with the term.
 */
export function useAppSearch(handler: (term: string) => void): void {
  useAppIntent<{ term: string }>(APP_SEARCH_HANDLER, ({ term }) => {
    handler(String(term ?? ''));
  });
}

/** @internal test hook: reset state and optionally inject the native module. */
export function __resetAppIntentsForTests(mod?: unknown) {
  cachedNative = mod === undefined ? undefined : (mod as NativeAppIntents);
  subscription?.remove();
  subscription = null;
  handlers.clear();
}
