# Widgets and Live Activities

**Source of truth for** WidgetKit / ActivityKit ownership in expo-targets.

<!-- doc-meta: owner=eng | last-reviewed=2026-12-05 -->

## Ownership

expo-targets owns **native WidgetKit home-screen widgets** and **ActivityKit Live Activities** as first-class Apple targets. They share the same config-plugin spine as other extensions. Showcase tables use plain production checkmarks for `widget` on iOS and Android; ownership and Live Activity ceilings live here and in [limits.md](./limits.md), not as README footnotes.

Official [`expo-widgets`](https://docs.expo.dev/versions/latest/sdk/widgets/) remains a valid choice for React / Expo-UI-first widgets on SDK 56+. It is **not** a soft-deprecate handoff for this library. Prefer this package when you already use expo-targets for share / clip / messages and want one config-plugin spine.

## Dual engines

Do **not** configure both the `expo-widgets` **config plugin** and expo-targets widget targets in the same app. `expo-targets doctor` **fails** (not warns) when both are present. Pick one generator per app.

expo-targets can depend on `expo-widgets` **as a private library** for the layout sandbox. That is fine. Do **not** add `"expo-widgets"` to `plugins` when you use expo-targets widgets.

## UI modes

| Mode | Config | iOS | Android |
| --- | --- | --- | --- |
| **native** | no `entry` | SwiftUI deepen under `targets/<name>/ios/` | Glance / RemoteViews deepen under `targets/<name>/android/` (chrome + Bump) |
| **expo-ui** | `entry` + `createTarget(name, Layout)` with `'widget'` directive | expo-widgets layout sandbox (`WidgetsEntryView`) | Default: same `setData` props → Glance deepen with chrome + Bump. With `android.widgetType: "expo-ui"`: the layout renders through expo-widgets' Android widget runtime ([below](#android-expo-ui-widgets)) |

`type: 'widget' | 'watch-widget'` + `entry` **infers** `expo-ui` (full React Native Views are illegal in WidgetKit).

### Host verbs (expo-widgets → expo-targets)

| expo-widgets | expo-targets |
| --- | --- |
| `createWidget(name, Layout)` | `createTarget(name, Layout)` + `entry`, or `createTarget('Folder').widget('Kind', Layout)` |
| `updateSnapshot(props)` | `setData(props)` on a widget **kind** handle, or folder `setData` for every kind (refresh implied) |
| `updateTimeline(entries)` | `setTimeline(entries)` — `{ date, props }` |
| `getTimeline()` | `getTimeline()` |
| `reload()` | `refresh()` |

Example: `examples/widgets/targets/hello-expo-ui`.

## Two filesystem zones

| Zone | Path | Write policy | Git |
| --- | --- | --- | --- |
| CNG generated (sealed) | `ios/<App>/ExpoTargetsGenerated/` | Always rewrite on prebuild | Gitignored |
| Sealed target build | `ios/<App>/ExpoTargetsGenerated/<Product>/` | Always rewrite (Info.plist, assets, stubs) | Gitignored |
| User deepen | `targets/<name>/ios/` | Never overwrite if exists; scaffolder creates once | Commit |

Never edit `ExpoTargetsGenerated/`. Host Live Activity **attributes** + **bridge** (and App Shortcuts shells) are **flat** `*.swift` at the ExpoTargetsGenerated root. Per-target sealed artifacts (Info.plist, entitlements, Assets, RN stubs, Safari Resources) live in a **product subdirectory** named with the sanitized Xcode product name. Put `ActivityConfiguration` UI under `targets/<widget>/ios/`.

Host CNG deletes only root-level `*.swift` under `ExpoTargetsGenerated/`. It never recursively wipes product subdirs.

## Live Activity config

```json
{
  "type": "widget",
  "name": "OrderWidget",
  "ios": {
    "kinds": [
      { "name": "OrderWidget" }
    ],
    "liveActivity": {
      "attributesName": "OrderAttributes",
      "static": { "orderId": "string" },
      "contentState": { "status": "string", "progress": "double" }
    }
  }
}
```

`attributesName` is the source of truth. The plugin sets host `NSSupportsLiveActivities=true` when any target sets `ios.liveActivity` or `ios.liveActivities`. Export a handle from the widget target entry — unknown names throw with the configured list:

```ts
// targets/order-widget/index.ts
import { createTarget } from 'expo-targets';

export const orderWidget = createTarget('OrderWidget');
export const orderLive = orderWidget.liveActivity('OrderAttributes');

// app code
import { areLiveActivitiesEnabled, LiveActivity } from 'expo-targets';
import { orderLive } from '../targets/order-widget';

if (!(await areLiveActivitiesEnabled())) {
  // ActivityKit unavailable (Low Power, Focus, unsupported device, …)
}

const id = await orderLive.start({
  attributes: { orderId: '12' },
  contentState: { status: 'preparing', progress: 0.1 },
  // replaceExisting defaults to true (ends this attributesName only)
});
await orderLive.update(id, { status: 'ready', progress: 1 });
await LiveActivity.endAll();
```

### Push updates, alerts and dismissal

Set `"pushType": "token"` on the `liveActivity` config so ActivityKit issues an APNs update token for each activity. Then send the tokens to your server:

```ts
// Register before start so the first token is not missed. Tokens can rotate.
const tokenSub = orderLive.addPushTokenListener(({ activityId, token }) => {
  api.saveLiveActivityToken(activityId, token); // hex string
});
// iOS 17.2+: token your server uses to start an activity remotely.
const startSub = orderLive.addPushToStartTokenListener(({ token }) => {
  api.savePushToStartToken(token);
});
// active | stale | ended | dismissed | pending
const stateSub = orderLive.addStateListener(({ activityId, state }) => {
  if (state === 'dismissed') api.forgetLiveActivity(activityId);
});

const id = await orderLive.start({
  attributes: { orderId: '12' },
  contentState: { status: 'preparing', progress: 0.1 },
  staleDate: Date.now() + 15 * 60_000, // Date or ms since epoch
  relevanceScore: 50,
  // channelId: 'abc', // iOS 18+ broadcast push, overrides pushType
});
await orderLive.getPushToken(id); // current token or null

await orderLive.update(
  id,
  { status: 'ready', progress: 1 },
  { alert: { title: 'Order ready', body: 'Pick up at counter 2' } }
);

await orderLive.end(id, {
  contentState: { status: 'picked up', progress: 1 },
  dismissalPolicy: 'default', // 'immediate' (default) | 'default' | Date | ms
});
```

The APNs payload's `content-state` keys are the `contentState` fields from the config, because the generated Swift `ContentState` is `Codable` with those names:

```json
{
  "aps": {
    "timestamp": 1765000000,
    "event": "update",
    "content-state": { "status": "ready", "progress": 1 },
    "alert": { "title": "Order ready", "body": "Pick up at counter 2" }
  }
}
```

Send it with `apns-push-type: liveactivity` and topic `<bundle id>.push-type.liveactivity`. On Android, these calls resolve to `null` or return a no-op subscription; use the FCM notification path instead. For expo-ui Live Activities, `getPushToken` works but the listeners and options apply to native (CNG) Live Activities only.

### Android Live Updates

On Android, a Live Activity posts an ongoing notification. Add `android` to the `liveActivity` config to make it an Android 16 Live Update: a promoted notification with a status-bar chip, shown at the top of the Lock Screen and shade, with a `ProgressStyle` bar. Each string names a `contentState` (or `static`) key, read on every `start` and `update`:

```json
"liveActivity": {
  "attributesName": "OrderAttributes",
  "contentState": { "status": "string", "progress": "double", "eta": "string", "arrivesAt": "double" },
  "android": {
    "progress": "progress",
    "progressMax": 1,
    "points": [0.25, 0.5],
    "chipText": "eta",
    "countdownTo": "arrivesAt"
  }
}
```

| Key | Effect |
| --- | --- |
| `title` / `text` | Keys for the title and body. Defaults: `title` then the attributesName, and `status` |
| `progress` / `progressMax` | Key for 0 to `progressMax` (default 100). A missing value shows an indeterminate bar |
| `points` | Milestone dots, in `progress` units |
| `chipText` | Key for the chip text. It shows in full only under 7 characters |
| `countdownTo` | Key for an epoch-ms time. The chip and notification count down to it |
| `promoted` | Ask for the chip. Default `true` |

`progressMax` must be a whole number on Android, so scale fractional progress (for example `progressMax: 100` with 0 to 100 values). Values in the `android` option of `start` and `update` win over the mapped keys, and work without any config:

```ts
await orderLive.update(id, { status: 'On the way' }, {
  android: { progress: 60, chipText: '5 min', countdownTo: Date.now() + 5 * 60_000 },
});

import { canPostLiveUpdates, openLiveUpdateSettings } from 'expo-targets';
if (!(await canPostLiveUpdates())) await openLiveUpdateSettings();
```

The library manifest declares `POST_PROMOTED_NOTIFICATIONS` (install-time). The channel is `IMPORTANCE_LOW`, which still promotes. Before Android 16 the same calls post a regular ongoing notification with a plain progress bar and the countdown, and `canPostLiveUpdates()` returns false. The user can turn Live Updates off per app, and OEMs may add their own rules. Use them for ongoing, user-started, time-sensitive work (rides, deliveries, timers), as Google's [guidelines](https://developer.android.com/develop/ui/views/notifications/live-update) say.

### Scheduled start and buttons

On iOS 26, `startAt` schedules an activity. The system starts it at that time even when the app is in the background, and shows `alert` when it does. Until then its state is `pending`. `style: 'transient'` (iOS 18+) keeps an activity in the Dynamic Island only:

```ts
const id = await orderLive.start({
  attributes: { orderId: '12' },
  contentState: { status: 'Kickoff soon', progress: 0 },
  startAt: kickoff, // Date or ms since epoch
  alert: { title: 'Game on', body: 'Kickoff is starting' },
  replaceExisting: false,
});
```

`startAt` throws on Android, and the native module rejects it before iOS 26. Scheduled activities count toward the system's limit on running activities.

Buttons in a native Live Activity can fire JS events without opening the app. Prebuild generates `ExpoTargetsLiveActivityAction` (a `LiveActivityIntent`, iOS 17+) whenever a widget target has a native Live Activity:

```swift
Button(intent: ExpoTargetsLiveActivityAction(
  "pause", activityId: context.activityID, attributes: OrderAttributes.self, params: ["step": 2]
)) {
  Label("Pause", systemImage: "pause.fill")
}
```

```ts
const sub = orderLive.addActionListener(({ action, activityId, params }) => {
  if (action === 'pause') orderLive.update(activityId, { status: 'Paused', progress: 0.5 });
});
// Taps that arrived before a listener existed (cold start):
const missed = await LiveActivity.getPendingActions();
```

iOS runs the intent in the app process. Taps reach the listener while JS runs; otherwise they wait in `getPendingActions()` (up to 50). Leave out `attributes:` and every handle's listener sees the tap. To run a config-declared App Intent instead, use `ExpoTargetsRunIntent` (below).

## Scaffolding

```bash
npx expo-targets add
# choose Widget / Live Activity — then native | expo-ui
# or: npx expo-targets add widget my-widget --ui expo-ui
# optional: --configurable (Edit Widget) · --live-activity
```

- **native (default)** — SwiftUI / Glance deepen under `targets/<name>/ios|android/`. When `ios.kinds` lists gallery widgets and the user did not add a `*Bundle.swift`, CNG writes a sealed `@main` WidgetBundle into ExpoTargetsGenerated. That bundle constructs each kind and `<name>LiveActivity()` when `ios.liveActivity` or `ios.liveActivities` is set. With two or more Live Activities, add your own `<name>Bundle.swift` that lists each Live Activity widget; a user bundle replaces the sealed one.
- **expo-ui** — writes `entry` + `createTarget(name, Layout)` with the `'widget'` directive; CNG emits `ExpoUiWidget` (+ optional AppIntentConfiguration / `WidgetLiveActivity`).
- **Configurable (Edit Widget)** — native scaffolds `AppIntentConfiguration` under user deepen; expo-ui uses `ios.configuration` → sealed AppIntent + `environment.configuration` in Layout.
- **Live Activity** — writes `ios.liveActivity` (one) or `ios.liveActivities` (multiple in the same `.appex`). Native: one `LiveActivity.swift` deepen UI block per attributes type + typed CNG attributes. Expo-ui: same entry registers `createLiveActivityLayout` + Bundle includes `WidgetLiveActivity()` (blob attrs; skip typed CNG).

See [`examples/trick`](../examples/trick) for a full host + widget pairing and
[`examples/widgets`](../examples/widgets) for static, expo-ui, and RemoteViews examples.

## Configurable widgets (Edit Widget)

iOS "Edit Widget" (long-press → Edit) uses WidgetKit **App Intent**
configuration (`AppIntentConfiguration`, iOS 17+).

### Native deepen

The scaffolder can emit this under `targets/<name>/ios/` (user deepen, not CNG).

Scaffolded shape (intent name is `<PascalName>ConfigurationIntent`):

```swift
// targets/hello-widget/ios/Widget.swift (user deepen — not CNG)
struct HelloWidgetConfigurationIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "Display"
  @Parameter(title: "List") var listId: String?
}

struct HelloWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: kind, intent: HelloWidgetConfigurationIntent.self, provider: Provider()) { entry in
      HelloWidgetView(entry: entry)
    }
    .configurationDisplayName("Hello Widget")
  }
}

// Provider (AppIntentTimelineProvider): intent.listId → App Group UserDefaults suite, then read back.
```

From the host app, keep the widget in sync after in-app picks (use the **kind** handle when `ios.kinds` lists multiple products):

```ts
const popl = createTarget("PoplWidgets");
const widget = popl.widget("HelloWidget"); // or createTarget("HelloWidget") for 1:1
widget.storage.set("listId", selectedId);
widget.refresh();
// or: widget.setData({ listId: selectedId });
```

### Expo-ui

Set `ios.configuration` on the target (or `add widget … --ui expo-ui --configurable`). CNG emits AppIntentConfiguration; Layout reads `environment.configuration`:

```json
{
  "ios": {
    "configuration": {
      "title": "Hello Expo UI Configuration",
      "parameters": {
        "listId": { "title": "List", "type": "string", "default": "default" }
      }
    }
  }
}
```

```tsx
function Layout(props, environment) {
  'widget';
  const listId = environment.configuration?.listId;
  return <Text>{listId}</Text>;
}
```

Use the same `appGroup` as `target.config.json`.

### Buttons + push

- `addUserInteractionListener` — widget Button presses (iOS AppIntent → host; Android Glance/RemoteViews Bump → `ExpoTargetsStorage` `onUserInteraction` with the same event shape).
- `createLiveActivityLayout(name, slots)` — multi-slot LA UI in the same entry as the home Layout; host code uses `createTarget('Folder').liveActivity('AttributesName')` to start/update/end.
- `ios.liveActivity.pushType: "token"` — native CNG requests ActivityKit push tokens. Read them with the handle's `addPushTokenListener` / `getPushToken`, and push-to-start tokens with the handle's `addPushToStartTokenListener` (see [Push updates](#push-updates-alerts-and-dismissal)). The top-level `addPushToStartTokenListener` still covers expo-ui (expo-widgets) Live Activities. Simulator cannot prove APNs — agent-device CLAIMS for DI / push / StandBy.

## Push reloads (iOS 26)

Set `"widgetPush": true` under `ios` on a widget target to let your server reload its widgets over APNs. Prebuild adds `aps-environment` to the widget extension and generates `ExpoTargetsWidgetPushHandler`. Attach it to your widget with the generated modifier, which is a no-op before iOS 26:

```swift
StaticConfiguration(kind: "HelloWidget", provider: Provider()) { entry in
  HelloWidgetView(entry: entry)
}
.supportedFamilies([.systemSmall, .systemMedium])
.expoTargetsWidgetPush()
```

Without Swift changes, sealed bundles (expo-ui widgets, or `ios.kinds` without your own `*Bundle.swift`) include `ExpoTargetsWidgetPushWidget`, a helper with no families that never shows in the gallery and only carries the handler. With your own bundle you can add it instead of the modifier:

```swift
if #available(iOS 26.0, *) {
  ExpoTargetsWidgetPushWidget()
}
```

WidgetKit gives the token to the widget extension, which stores it in the App Group. Read it from the widget handle:

```ts
const sub = helloWidget.addPushTokenListener(({ token, widgets }) => {
  api.saveWidgetToken(token, widgets); // widgets: [{ kind, family }]
});
helloWidget.getPushToken(); // hex string or null
```

The listener fires with the stored token, then each time the app comes to the foreground with a new one. The token arrives after the extension runs with a widget installed, so it can be null on first launch. Send a reload with:

```text
apns-push-type: widgets
apns-topic: <app bundle id>.push-type.widgets

{ "aps": { "content-changed": true } }
```

WidgetKit reloads all of the extension's timelines, like `refresh()`. Pushes are budgeted like timeline reloads and can't use broadcast channels. On Android and before iOS 26, `getPushToken()` returns null and the listener never fires.

## Control Center controls

iOS 18 controls (Control Center, Lock Screen, Action button) live in the widget `.appex` and are declared on `ios.controls`. Each row is a button that opens the host app, optionally at `url`, or a toggle (`"kind": "toggle"`).

```json
{
  "type": "widget",
  "name": "HelloWidget",
  "appGroup": "group.com.yourcompany.yourapp",
  "ios": {
    "controls": [
      {
        "name": "LogExpenseControl",
        "title": "Log expense",
        "systemImageName": "plus.circle",
        "url": "https://yourapp.example/add"
      }
    ]
  }
}
```

CNG output:

| File | Membership | Contents |
| --- | --- | --- |
| `ExpoTargetsGenerated/LogExpenseControlOpenIntent.swift` | app **and** widget | `AppIntent` with `openAppWhenRun`; returns `OpenURLIntent(url)` when `url` is set |
| `ExpoTargetsGenerated/LogExpenseControl.swift` | widget | `ControlWidget` (`StaticControlConfiguration` + `ControlWidgetButton`) and a `ControlValueProvider` |
| Sealed `*Bundle.swift` | widget | `if #available(iOS 18.0, *) { LogExpenseControl() }` |

With a user-owned `*Bundle.swift` (native 1:1 widgets), add that `if #available` line yourself.

The title and symbol can change at runtime. The value provider reads the App Group keys `<name>:title` and `<name>:systemImageName`, falling back to the config. The host writes them through the control handle, which reloads that control kind:

```ts
const control = createTarget('HelloWidget').control('LogExpenseControl');
control.setData({ title: 'Coffee', systemImageName: 'cup.and.saucer' });
control.refresh(); // reload without writing
```

**URLs.** Apple documents universal links as the supported way to open an app from an App Intent; custom-scheme `OpenURLIntent` was reported broken on iOS 18.0 and fixed in 18.1 ([forum](https://developer.apple.com/forums/thread/762586)).

### Controls, widgets and Live Activities that run an intent

A button control can run an intent declared under `intents` on an `app-intent` target ([configuration.md](./configuration.md#intents-in-config-handled-in-js)) instead of opening the app. Set `intent`, and optionally constant `params`:

```json
{ "name": "LogWaterControl", "title": "Log water", "systemImageName": "drop", "intent": "LogWater", "params": { "amount": 1 } }
```

The JS handler from `useAppIntent('LogWater', …)` answers it without bringing the app forward. Users can place the control in Control Center, on the Lock Screen or on the Action button. A control that names an intent no `app-intent` target declares fails prebuild.

Native SwiftUI widgets and Live Activities use the same path through `ExpoTargetsRunIntent` (iOS 17+):

```swift
Button(intent: ExpoTargetsRunIntent("LogWater", params: ["amount": 1])) {
  Label("Log water", systemImage: "drop")
}
```

`ExpoTargetsRunIntent` is a `LiveActivityIntent`, so iOS performs it in the app process, where the JS handler lives, even when a widget or Live Activity fires it. After the handler returns, all widget timelines and controls reload. If JS is not running, the call is queued for `AppIntents.getPending()`. The struct is generated into the app and into every widget extension, but only when some `app-intent` target declares `intents`. Expo UI widget buttons keep using expo-widgets' `onPress`.

### Toggle controls

A row with `"kind": "toggle"` becomes a `ControlWidgetToggle`. Tapping it runs a generated `SetValueIntent` in the widget extension, without opening the app, which stores the new value in the App Group under `<name>:isOn` (1 or 0). `onSystemImageName` sets the symbol shown while on; `url` is ignored.

```json
{ "name": "FocusControl", "kind": "toggle", "title": "Focus", "systemImageName": "moon", "onSystemImageName": "moon.fill" }
```

```ts
const focus = createTarget('HelloWidget').control('FocusControl');
const on = Boolean(focus.getData<{ isOn?: number }>().isOn); // read the user's choice
focus.setData({ isOn: true }); // set it from the app (reloads the control)
```

The generated intent file is `FocusControlToggleIntent.swift`, with the same app-and-widget membership as the open intent. Configurable controls (`ControlConfigurationIntent`) stay in user deepen for now.

Simulator cannot prove Control Center placement or the Action button — agent-device CLAIMS (see [limits.md](./limits.md)).

## Newer platforms and sizes

These pass through to WidgetKit. expo-ui widgets get them from config; native widgets use the same APIs in their own Swift.

| Option | Where | Effect |
| --- | --- | --- |
| `"systemExtraLargePortrait"` in `supportedFamilies` | kind row or `ios` | iOS 27 extra-large portrait size (Home Screen, Today View; visionOS 26). Older iOS leaves it out. Needs Xcode 27 |
| `mountingStyles: ["elevated" \| "recessed"]` | kind row or `ios` | How an iPhone app's widget sits on a wall in visionOS 26 (`supportedMountingStyles`, iOS 26+). Default: both |

```json
{ "name": "Board", "supportedFamilies": ["systemLarge", "systemExtraLargePortrait"], "mountingStyles": ["recessed"] }
```

For native widgets, gate the size with `if #available(iOS 27.0, *)` when you build the families array. visionOS-only APIs such as `widgetTexture(.paper)` and `@Environment(\.levelOfDetail)` apply when the widget runs on visionOS; read `levelOfDetail` in your view and show less detail at `.simplified`, which visionOS uses when a person is far from the widget. expo-targets builds iOS targets, so a native visionOS app target is out of scope.

**watchOS relevance widgets.** `watch-widget` targets compile your Swift, so watchOS 26 `RelevanceConfiguration` with a `RelevanceEntriesProvider` works as written; put it in your bundle behind `if #available(watchOS 26.0, *)`. The system then surfaces the widget in the Smart Stack when its relevance clues (dates, locations, workouts) match. See Apple's [Increasing the visibility of widgets in Smart Stacks](https://developer.apple.com/documentation/widgetkit/widget-suggestions-in-smart-stacks).

## Android widgets

### Android expo-ui widgets

Set `android.widgetType: "expo-ui"` on a widget target that has an `entry` to render its layout on Android through expo-widgets' widget runtime (Expo SDK 58+) instead of a Glance stub. expo-targets hands these widgets to expo-widgets' Android plugin and generates no Glance or RemoteViews provider for them, so each widget still has one generator.

```json
{
  "type": "widget",
  "name": "HelloCompose",
  "platforms": ["android"],
  "entry": "./targets/hello-compose/index.tsx",
  "android": {
    "widgetType": "expo-ui",
    "minWidth": "180dp",
    "minHeight": "110dp",
    "resizeMode": "horizontal|vertical"
  }
}
```

```tsx
// targets/hello-compose/index.tsx (index.android.tsx when the target also ships iOS)
import { Button, Column, Text } from '@expo/ui/jetpack-compose';
import { createTarget } from 'expo-targets';

function HelloComposeLayout(props: { message?: string }) {
  'widget';
  return (
    <Column>
      <Text>{props.message ?? 'No message yet'}</Text>
      <Button onClick={(() => ({ message: 'tapped' })) as () => void}>
        <Text>Bump</Text>
      </Button>
    </Column>
  );
}

export const helloCompose = createTarget('HelloCompose', HelloComposeLayout);
// app code: helloCompose.setData({ message: 'hi' }) updates the widget
```

- **Layout components.** Android widgets render Jetpack Compose components from `@expo/ui/jetpack-compose`, not the SwiftUI ones. For a target on both platforms, put the iOS layout in `index.ios.tsx` and the Android one in `index.android.tsx`; Metro picks the right file.
- **Widget names.** One Android widget per `android.providers[]` row, else per `ios.kinds` row, else the target name. Names must be Kotlin identifiers and unique across targets.
- **Sizes.** `minWidth`, `minHeight`, `targetCellWidth`, `targetCellHeight` and `resizeMode` come from the provider row or the scalar `android.*` fields.
- **APIs.** `setData` and `refresh` update the widget; `setTimeline` and `getTimeline` stay iOS-only, as in expo-widgets.
- **Requirements.** expo-widgets 58 or newer in the app. Keep the expo-widgets config plugin out of `plugins` (doctor fails when both generate widgets).

### Glance and RemoteViews

Android home-screen widgets (Glance / RemoteViews) are **first-class** in expo-targets (Kotlin Compose deepen under `targets/<name>/android/*.kt`, same layout as `ios/*.swift`). Same agent-device DoD as iOS when green.

**Parity with iOS expo-ui is Glance deepen, not a JS sandbox.** App Widget cannot run the `'widget'` layout. The demo contract is:

- Opaque chrome (white background)
- Seeded `message` + `taps` from host `setData`
- `Bump` button → increments taps, refreshes the tile, emits `addUserInteractionListener` (`source` / `target`)

See `examples/widgets` (`HelloExpoUi` has two expo-ui kinds plus `ios.liveActivity`; `HelloRemoteViewsBundle` has two Android providers). Scaffolded Glance targets get the same chrome + Bump stub.

For QR tiles, set `android.qr: true` (injects ZXing) and call `ExpoTargetsQr.encode(text, sizePx)` from RemoteViews deepen. Or list extra Gradle coordinates in `android.implementation`.

One `type: widget` folder can list many iOS picker products in `ios.kinds` (one `.appex`) and many Android `AppWidgetProvider` rows in `android.providers[]`. `supportedFamilies` on a kind is sizes of that row, not extra products.

One generator per widget: an `expo-ui` Android widget is generated by expo-widgets, every other one by expo-targets. ActivityKit / Dynamic Island / StandBy remain iOS-only; `LiveActivity.*` on Android maps to an **ongoing-notification helper** (same JS API; see `examples/widgets`). See [limits.md](./limits.md) and [configuration.md](./configuration.md) Android matrix.

## Related

- [api.md](./api.md) — `LiveActivity` runtime
- [configuration.md](./configuration.md) — `ios.kinds`, `ios.liveActivity`, and `ios.liveActivities` schema
- [limits.md](./limits.md) — lib floor vs Apple gates
- [deprecations.md](./deprecations.md) — roadmap policy
- [getting-started.md](./getting-started.md)
