# Capability limits

**Source of truth for** lib floor vs Apple/account gates for extension types.

<!-- doc-meta: owner=eng | last-reviewed=2026-12-05 -->

## Max Sim-greenable policy

agent-device deep greens prove the **Sim-greenable** subset (**P**): behavior that is AX- and/or journey-assertable on a stated iOS Simulator plus the pinned `agent-device` version in root `package.json`. Not device-only chrome. Not entitlement-gated Settings flows.

- Phase ids must `green` on **P**. Expanding Notification Content → custom UI is **never** an `os-limit` leftover.
- Public Apple APIs that cannot be proven on Simulator are documented leftovers (no dead product).
- Operator matrix under Release / `ensure-install` is the ship gate; CI does not gate agent-device ([PR_PROOF.md](../examples/.agent-device/PR_PROOF.md)).

### S3a spike gate

Before you document “not Sim-greenable,” attach a spike under `examples/.agent-device/artifacts/spikes/<id>-<feature>-<timestamp>.md` (steps tried, AX/labels sample, duration, id(s)). Owner = PR author. Journey-greenable is not an automatic leftover.

### Leftover register

Each open leftover:

| Field | Meaning |
| ----- | ------- |
| `id` | REQUIRED matrix id |
| `feature` | Surface that did not green |
| `home` | `limits.md` \| later PR \| `wont-do` |
| `spike` | Path under `artifacts/spikes/` |
| `owner` | PR author |

**D1 done** when this policy and register section exist and every open leftover for the shipping PR has a row. **D1-scaffold** (stubs only) is not D1 done.

| id | feature | home | spike | owner |
| -- | ------- | ---- | ----- | ----- |
| widgets / widgets-expo-ui | Edit Widget gallery + SpringBoard Button tap AX | CLAIMS (optional operator marker `text-expo-ui-interaction`) | — | eng |
| live-activity | Dynamic Island / ActivityKit push / StandBy / push-to-start | limits.md (CLAIMS) | — | eng |
| live-activity | Watch chrome when pair boots without AX | CLAIMS after S3a | TBD on operator miss | eng |
| controls | Control Center / Lock Screen / Action button placement + tap → host URL | limits.md (CLAIMS) | — | eng |
| message-filter | Messages Unknown Senders / Text Message Filter list / inbound SMS invoke | CLAIMS | [legacy spike](../examples/.devicewright/artifacts/spikes/message-filter-ql-spotlight-2026-08-04.md) | eng |
| spotlight | CSImportExtension indexer → App Group / Spotlight hit | CLAIMS | [legacy spike](../examples/.devicewright/artifacts/spikes/message-filter-ql-spotlight-2026-08-04.md) | eng |
| call-directory | Phone → Call Blocking & Identification lists ET CallDir Target | CLAIMS | [legacy spike](../examples/.devicewright/artifacts/spikes/unwanted-communication-call-directory-2026-08-04.md) | eng |
| unwanted-communication | Phone → SMS/Call Reporting lists ET Unwanted Target | CLAIMS | [legacy spike](../examples/.devicewright/artifacts/spikes/unwanted-communication-call-directory-2026-08-04.md) | eng |
| file-provider | Files domain open → seed *file* visible in AX | CLAIMS | [legacy spike](../examples/.devicewright/artifacts/spikes/file-provider-app-intent-2026-08-04.md) | eng |
| app-intent | Shortcuts tap ET Greet → run + App Group `ai:*` | CLAIMS | [legacy spike](../examples/.devicewright/artifacts/spikes/file-provider-app-intent-2026-08-04.md) | eng |
| android-settings-* | Autofill / CallScreening / Print / VPN / IME / message-filter / unwanted-communication Settings lists | limits.md (Android hard-stop) | [legacy leftover](../examples/.devicewright/artifacts/leftovers/android-settings-system-services-2026-08-06.md) | eng |

Entitlement / Settings items use `home: wont-do` or the hard-stop table below. **Revisit** when agent-device / Simulator coverage improves (plan edit + spike re-run).

### Currently-green expansion backlog

Deepen already-green ids before you add shallow types: share/action(+native); safari(+native)/content-blocker; widgets/keyboard/photo-editing/clip(+native)/stickers. **file-provider** deepens via open→App Group `fp:*` (seed *UI* still empty on Air). **app-intent** keeps Shortcuts list floor (Unable to run App Shortcut on Air — see spike). Exit per id = required **P** surfaces green; S3a rows only for proven non-P features.

## Config-only vs stubs

| Kind                                   | Meaning                                                                                                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Asset-only (`requiresCode: false`)** | Only [`stickers`](../packages/expo-targets/plugin/src/domain/characteristics.ts) — system principal, no custom Swift required.                                                                         |
| **Scaffold + stub**                    | Plugin generates the Xcode target; older examples used `NSObject` placeholders. Prefer minimal real Apple subclasses (this repo’s direction).                                                          |
| **Policy freeze**                      | Do **not** add new `ExtensionType` values that only emit an empty Xcode target. Same PR must ship registry + scaffold + example + agent-device REQUIRED row. See [deprecations.md](./deprecations.md). |

## Lib floor vs hard stop

| Family                                                                            | Lib floor (shippable here)                                         | Hard stop                                          |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------- |
| Share / action / messages / clip / stickers / safari / content-blocker / keyboard | Deep agent-device greens on Simulator                              | —                                                  |
| Notification service / content                                                    | Real principals; category push; expand → custom UI marker          | Simulator often skips NSE process                  |
| Photo editing                                                                     | Real `PHContentEditingController`; Photos Edit + pluginkit         | Sim rarely lists third-party editors               |
| File Provider                                                                     | Real `NSFileProviderReplicatedExtension` + host domain add; Files list + open→App Group | Seed *file* AX / full sync depth                   |
| Widgets + Live Activities                                                         | Native WidgetKit + ActivityKit (owned here); LA start+update+end   | Dual-engine with `expo-widgets` unsupported; DI/push/StandBy CLAIMS |
| Wallet                                                                            | Real PassKit issuer handler                                        | `payment-pass-provisioning` Apple allow-list       |
| Network Extensions                                                                | Real `NE*Provider` subclasses that fail closed without entitlement | Network Extension entitlement / VPN Personal / MDM |
| Credentials / SSO / Call Directory / Family Controls / location-push              | Minimal real principals + host contract                            | Entitlement and/or Settings-only enablement        |
| Watch / watch-widget                                                              | `watch` + `watch-widget`: watchOS SDK/family 4; widget nests under Watch `.app` PlugIns | Device-only Embed Watch Content; Smart Stack needs user-added complication |
| Android                                                                           | API-ceiling dual through W3 + **W4-in-1.0 partials** + **Wear strong**: widgets; share/action; notifications + LA ongoing-notif; DocumentsProvider; Autofill; IME; CallScreening; Print; VpnService; App Actions / Wallet / AppSearch / ACTION_EDIT / bg-download / message-filter / unwanted-communication; Wear companion + tiles | Apple-only types stay `—`; FCM leftover until shade-green; Settings/Play leftovers: IME / Autofill / CallScreening / VPN / print (see `artifacts/leftovers/android-settings-system-services-2026-08-06.md`) |

**Android ceilings (showcase honesty):** Home-screen widgets are first-class Glance / RemoteViews. `LiveActivity.*` maps to an ongoing notification, promoted to an Android 16 Live Update chip with `ProgressStyle` when `ios.liveActivity.android` or the `android` option is set (no Dynamic Island / StandBy / push-to-start). Share/action use dedicated Activities; RN `entry` host TTI is baseline-green (spike `android-rn-host-tti-2026-08-10.md`) while agent-device parity remains capability-gated — README `‡` waits on the FCM notification close. Notifications run in the host process (not a sealed NSE) with `ExpoTargetsFcmMessagingService` when Firebase Messaging is on the classpath; rich UI uses RemoteViews with Android 12 system chrome clamp. See [widgets.md](./widgets.md).

Frozen agent-device `os-limit` allowlist: [`examples/.agent-device/claims.ts`](../examples/.agent-device/claims.ts).

## Showcase

[`examples/trick`](../examples/trick) packs deepened targets + File Provider domain registration + Live Activity host controls (start / update / end). README showcase marks `‡` / `§` drop only after Android FCM shade greens for notification-service **and** notification-content (RN share/action TTI is baseline-green; agent-device parity remains capability-gated — spike `android-rn-host-tti-2026-08-10.md`). Missing `FCM_*` is an operator result for those two parity rows. The product retains its local NotificationCompat path, but local-only delivery cannot satisfy the matrix oracle or remove the showcase marks.
