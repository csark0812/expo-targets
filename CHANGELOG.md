# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.6.15] - 2026-12-07

### Changed

- IOS 27 matrix: Files browse root, content blocker under Safari Extensions ([#143](https://github.com/csark0812/expo-targets/pull/143))

## [2.6.14] - 2026-12-07

### Changed

- IOS 27 matrix: restore example App Groups, fix Safari, notification and standalone rows ([#142](https://github.com/csark0812/expo-targets/pull/142))

## [2.6.13] - 2026-12-05

### Changed

- Only data-sharing target types inherit the host App Group ([#141](https://github.com/csark0812/expo-targets/pull/141))

## [2.6.12] - 2026-12-05

### Changed

- Give the Expo UI share extension its own example host ([#140](https://github.com/csark0812/expo-targets/pull/140))

## [2.6.11] - 2026-12-05

### Added

- Widget sizes and platforms: `systemExtraLargePortrait` in `supportedFamilies` (iOS 27, added behind `#available`), and `mountingStyles` for how expo-ui widgets sit on visionOS walls (iOS 26). Docs cover visionOS texture and level of detail, and watchOS 26 relevance widgets in `watch-widget` targets.

## [2.6.10] - 2026-12-05

### Changed

- Keep expo-asset and platform-file imports linked in RN extensions ([#139](https://github.com/csark0812/expo-targets/pull/139))

## [2.6.9] - 2026-12-05

### Changed

- Stop RN extensions embedding each other's JS bundle ([#138](https://github.com/csark0812/expo-targets/pull/138))

## [2.6.8] - 2026-12-05

### Changed

- Fix cutover gate point-evidence rule and iOS 27 agent journeys ([#133](https://github.com/csark0812/expo-targets/pull/133))

## [2.6.7] - 2026-12-05

### Added

- iOS 26: scheduled Live Activities. `start({ startAt, alert })` starts an activity later, even with the app in the background; `style: 'transient'` (iOS 18+) keeps it in the Dynamic Island.
- iOS 17: Live Activity buttons that fire JS events. Prebuild generates `ExpoTargetsLiveActivityAction` for native Live Activities; listen with `handle.addActionListener()` and read missed taps with `LiveActivity.getPendingActions()`.

## [2.6.6] - 2026-12-05

### Added

- iOS 26: widget push reloads. `ios.widgetPush: true` on a widget target adds `aps-environment` and a generated WidgetKit push handler; the widget handle's `getPushToken()`, `getPushInfo()` and `addPushTokenListener()` read the APNs token for your server.

## [2.6.5] - 2026-12-05

### Added

- Android: Live Activities can post as Android 16 Live Updates (promoted status-bar chip, `ProgressStyle` bar, short chip text, countdown). Map `contentState` keys with `ios.liveActivity.android`, or pass `android` values to `start` / `update`. New `canPostLiveUpdates()` and `openLiveUpdateSettings()`.

## [2.6.4] - 2026-12-05

### Changed

- Rebase agent-device fork onto upstream 0.21.46 ([#122](https://github.com/csark0812/expo-targets/pull/122))

## [2.6.3] - 2026-12-05

### Added

- Android (experimental): AppFunctions for config App Intents. `android.appFunctions: true` on an `app-intent` target exposes its JS-handled intents to Gemini and other agents on Android 16+ through androidx.appfunctions. They run the same `useAppIntent` handlers.

## [2.6.2] - 2026-12-05

### Fixed

- Xcode 27 builds for auth-services, location-push, shield-action, bg-download ([#132](https://github.com/csark0812/expo-targets/pull/132))

## [2.6.1] - 2026-12-05

### Fixed

- iOS: `bg-download` is now an ExtensionKit extension (`@main` `BADownloaderExtension`, `EXAppExtensionAttributes`, embedded in `Extensions/`). installd rejected the old appex because it set `NSExtensionPrincipalClass`. ExtensionKit targets never get an `NSExtension` dict; a custom `NSExtensionPrincipalClass` moves to `EXPrincipalClass`.
- iOS: scaffolded handlers build on Xcode 27. `authentication-services` implements `beginAuthorization(with:)`, `location-push` takes a `[String: Any]` payload, and `shield-action` imports ManagedSettings and overrides `ShieldActionDelegate`.
- iOS: a React Native `safari` target with an `entry` builds again on Xcode 27. The "Export Safari Web Bundle" phase now runs before Copy Bundle Resources, which copies the `popup.js` it writes; it used to run after it, and Xcode failed with "Cycle inside <Target>". Run `expo prebuild` again to move the phase in an existing project.
- iOS: that phase (and `npx expo-targets export-safari`) no longer fails with "Could not locate a valid AppDelegate at root: …/ios". It looked for the Xcode project inside `ios/ios`.

## [2.6.0] - 2026-12-05

### Added

- iOS: Swift in `targets/_shared/ios/` compiles into every code target, like apple-targets' `_shared` folder. Opt a target out with `ios.shared: false`.
- iOS: `ios.swiftPackages` links Swift Package Manager products (remote by URL and version, or local by path) into a target.
- iOS: target localization. `ios.locales` writes `<lang>.lproj/InfoPlist.strings` (inline strings or Expo-style JSON), and `*.xcstrings` String Catalogs at the root of `targets/<name>/ios/` join the target's resources.

## [2.5.2] - 2026-12-05

### Added

- iOS: in-app search for Siri, Shortcuts and Apple Intelligence. `appSearch: true` on an `app-intent` target generates a `ShowInAppSearchResultsIntent` with the `.system.search` schema, and `useAppSearch` receives the term.

## [2.5.1] - 2026-12-05

### Added

- iOS: entities for App Intents. `entities` on an `app-intent` target plus `entity` parameters let Siri, Shortcuts and Spotlight (iOS 18+, `spotlight: true`) offer app data that JS supplies with `AppIntents.setEntities`.
- iOS: `snippet` on a config intent shows a user-owned SwiftUI view with the result in Siri, Shortcuts and Spotlight. Its buttons can run other intents through `ExpoTargetsRunIntent`.
- Android: launcher shortcuts for config App Intents. An `app-intent` target with `android` in `platforms` turns each intent with `shortcuts` into a static shortcut that runs the same `useAppIntent` handler and shows its dialog as a toast.
- iOS: Focus filters. `focusFilter` on an `app-intent` target generates a `SetFocusFilterIntent`, and `useFocusFilter` / `AppIntents.getFocusFilter()` give JS the values the user set for the current Focus.

## [2.5.0] - 2026-12-05

### Added

- iOS: `ios.keychainSharing` shares the host app's keychain with a target. It copies the host's `keychain-access-groups`, or joins the host's app id group when it declares none.
- Releases now write CHANGELOG.md: the publish workflow moves `## [Unreleased]` notes under the new version, or files the merged PR's title when there are none.
- iOS: App Intents declared in config and handled in JS. `intents` on an `app-intent` target generates typed `AppIntent` structs (string, int, double, bool, date, url and enum parameters), Siri phrases and dialogs. `useAppIntent` / `AppIntents.setHandler` answer them, and `AppIntents.getPending()` returns calls made while JS was not running. On iOS 26+ an intent continues in the foreground when JS is not running.
- iOS: controls, widgets and Live Activities can run a config intent. Set `intent` (and `params`) on a button control, or use `Button(intent: ExpoTargetsRunIntent("Name", params: …))` in native SwiftUI. The intent runs in the app process as a `LiveActivityIntent`, and widgets and controls reload afterwards.

### Fixed

- Publishing works again. The publish workflow now runs on Node 22.13.0 with npm 11, so the Node 22.13 regression test passes there. No release went out after PR 111.
- iOS: an app-intent target with two or more App Shortcuts generated an `AppShortcutsProvider` that did not compile (entries were separated by commas).

- A native widget target with two or more `ios.liveActivities` entries prebuilds again. The plugin passed the first entry as `liveActivity` next to the authored `ios.liveActivities` list, so the sealed WidgetBundle planner saw both forms and failed with "Use ios.liveActivities OR ios.liveActivity on a widget target, not both."
- `npx expo-targets doctor` reads the app config through `@expo/config` (`getConfig`), like Expo CLI. An ESM `app.config.js` (`export default`) no longer reports a missing plugin or App Groups. A config that fails to evaluate is reported as an error instead of being read as empty.
- iOS: the generated Live Activity bridge's `update` now returns `false` for an activity that was dismissed or ended, instead of `true` ([#107](https://github.com/csark0812/expo-targets/issues/107))

## [2.2.0] - 2026-12-04

### Added

- Android: expo-ui widgets through expo-widgets' Android runtime ([#113](https://github.com/csark0812/expo-targets/pull/113))

## [2.1.0] - 2026-12-04

### Added

- Native build CI and Live Activity push API ([#110](https://github.com/csark0812/expo-targets/pull/110))

## [2.0.0] - 2026-12-04

### Changed

- **Breaking:** Deps: bump to Expo SDK 58 / React Native 0.88 ([#109](https://github.com/csark0812/expo-targets/pull/109))

## [1.10.0] - 2026-12-04

### Added

- Widget: iOS 18 Control Center controls via ios.controls ([#108](https://github.com/csark0812/expo-targets/pull/108))

## [1.9.12] - 2026-10-27

### Fixed

- Deps: patch vulnerable transitive dependencies

## [1.9.11] - 2026-10-12

### Fixed

- Keep EAS build number on App Clip and watch targets

### Changed

- Add CLAUDE.md that imports AGENTS.md

## [1.9.10] - 2026-09-28

### Fixed

- Preserve simulator App Group entitlements

## [1.9.9] - 2026-09-28

### Fixed

- Enable Native Action on iOS 27

## [1.9.8] - 2026-09-28

### Fixed

- Ios: keep the loose Clip app icon in the product

## [1.9.7] - 2026-09-28

### Changed

- Finish agent-device et3 cutover ([#103](https://github.com/csark0812/expo-targets/pull/103))

## [1.9.6] - 2026-09-28

### Fixed

- Ios: include every Clip AppIcon size in the product

## [1.9.5] - 2026-09-28

### Fixed

- Ios: compile Clip AppIcon when the catalog is present

### Changed

- Add package status badges

## [1.9.4] - 2026-09-25

### Fixed

- Plugin: load TypeScript target configs on Node 22.13 without NODE_OPTIONS

## [1.9.3] - 2026-09-24

### Fixed

- Ios: copy the host development team onto signed targets

## [1.9.2] - 2026-09-15

### Changed

- Format target.config.js path.join in plugin tests

## [1.9.1] - 2026-09-15

### Fixed

- Metro: read entry from target.config.ts and .js

## [1.9.0] - 2026-09-15

### Added

- Rename expo-target.config.* to target.config.*

## [1.8.7] - 2026-09-01

### Fixed

- Ios: strip invert companion pods with unused packages

### Changed

- Fix linkerCompanions indent for biome
- Format linkerCompanions for biome ci

## [1.8.6] - 2026-09-01

### Fixed

- Ios: keep invert -framework flags as whole argv

## [1.8.5] - 2026-09-01

### Fixed

- Ios: strip XCFramework linker names and keep product from config name

### Changed

- Format planners identity assertion for biome ci

## [1.8.4] - 2026-09-01

### Changed

- Add public adoption evidence ([#93](https://github.com/csark0812/expo-targets/pull/93))

## [1.8.3] - 2026-09-01

### Fixed

- Ios: invert unused autolinked packages off RN entry native link

### Changed

- Split long test describes so biome ci can pass

## [1.8.2] - 2026-09-01

### Fixed

- Ios: init ExpoReactNativeFactory before bundleURL()

## [1.8.1] - 2026-08-31

### Fixed

- Ios: stamp host NSSupportsLiveActivities when a widget declares Live Activity

## [1.8.0] - 2026-08-31

### Added

- Ios: emit sealed @main WidgetBundle for native kinds

## [1.7.2] - 2026-08-28

### Fixed

- Cli: import App Group helpers from plugin build

### Changed

- Split clip App Group describes under Biome line budget

## [1.7.1] - 2026-08-28

### Fixed

- Metro: ship packaged extension-bundle-assets stub ([#87](https://github.com/csark0812/expo-targets/pull/87))

## [1.7.0] - 2026-08-27

### Added

- Absorb Popl CNG workarounds into expo-targets

### Fixed

- Clear Biome complexity, format, and unused-import gates
- Cli: import plugin build artifacts for excluded-package checks

## [1.6.1] - 2026-08-27

### Fixed

- Ios: stop excluded-packages Podfile markers from breaking CocoaPods ([#85](https://github.com/csark0812/expo-targets/pull/85))

## [1.6.0] - 2026-08-26

### Added

- Ios: generate iMessage app icon from targetIcon for messages

## [1.5.0] - 2026-08-26

### Added

- Generate ios.images imagesets and android.images drawables

## [1.4.0] - 2026-08-26

### Added

- Widgets: multi liveActivities config and target-scoped LA handles

## [1.3.1] - 2026-08-26

### Fixed

- Cli: sync codegen ambient types with RuntimeTargetConfig
- Types: narrow createTarget to WidgetFolderTarget for multi-kind folders

## [1.3.0] - 2026-08-26

### Added

- Runtime: align host API with widget folder, kind, and Live Activity

## [1.2.1] - 2026-08-26

### Added

- Android: flatten widget Kotlin to targets/<name>/android ([#84](https://github.com/csark0812/expo-targets/pull/84))

## [1.2.0] - 2026-08-26

### Added

- Widgets: put Live Activity on ios.liveActivity ([#83](https://github.com/csark0812/expo-targets/pull/83))

## [1.1.0] - 2026-08-14

### Added

- Widgets: colocate many iOS kinds and Android providers on one target

## [1.0.5] - 2026-08-14

### Changed

- Readme: note Android RN host in How It Works section
- Readme: clarify RN share/action support on Android

## [1.0.4] - 2026-08-13

### Changed

- Prove Android RN share/action and wire FCM notification receive.
- Cut changelog into 1.0.x and STE-clean registry surfaces

## Release notes for 1.0.4 – 1.9.x

Detailed notes for the 1.0.4 – 1.9.x releases, written by hand at the time. The per-version entries above list each release's commits.

#### Fixed

- SwiftUI App Clip, watch, and watch-widget targets set `GENERATE_INFOPLIST_FILE = NO`. A generated Info.plist overrides `CFBundleVersion` and `CFBundleShortVersionString` from build settings, so Xcode discarded the build number that EAS remote versioning writes into each target Info.plist. EAS workflow builds then failed with "The CFBundleVersion of an App Clip ('1') must match that of its containing parent app". The planned Info.plist now carries the keys that generation added (`LSRequiresIPhoneOS`, `UIApplicationSceneManifest`, `UILaunchScreen` for SwiftUI clips; `WKApplication` for watch apps). Prebuild removes the old "[expo-targets] Sync App Clip CFBundleVersion" build phase and the clip `INFOPLIST_KEY_*_Generation` settings.
- App Clip targets with `AppIcon.appiconset` set `ASSETCATALOG_COMPILER_STANDALONE_ICON_BEHAVIOR` to `default`. The App Clip product type sets this to `none`, which omits `AppIcon60x60@2x.png` and `CFBundleIconFiles`.
- App Clip targets with `AppIcon.appiconset` set `ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS` to `YES`. App Store Connect rejects a Clip that has the icon only inside `Assets.car` and omits `AppIcon60x60@2x.png`.
- App Clip targets that ship `Assets.xcassets/AppIcon.appiconset` set `ASSETCATALOG_COMPILER_APPICON_NAME` and `CFBundleIconName` to `AppIcon`. App Store Connect rejects a Clip icon without both.
- TypeScript `target.config.ts` files load during prebuild on Node 22.13 (EAS) without `NODE_OPTIONS=--experimental-strip-types`.
- iOS targets copy the host `DEVELOPMENT_TEAM` onto every signed target, including Messages. Expo device signing skips `com.apple.product-type.app-extension.messages`.
- Metro `withTargets` reads `entry` from `target.config.ts` and `target.config.js`, not only `target.config.json`.
- Host Info.plist gets `NSSupportsLiveActivities=true` when any widget target sets `ios.liveActivity` or `ios.liveActivities` (Apple requires the key on the app target, not only the widget appex).
- App Clips no longer inherit host App Groups. An empty or absent group list omits `com.apple.security.application-groups` so AdHoc codesign matches Clip profiles that have no App Groups capability.
- Metro `withTargets` no longer writes `expo-targets/extension-bundle-assets` under gitignored `.expo/` during `resolveRequest` (EAS `export:embed` SHA-1 failure). Missing host assets resolve to a packaged empty stub.

#### Added

- `npx expo-targets doctor` fails when `.expo/types/expo-targets.d.ts` is missing or stale; `npx expo-targets generate` stays the no-prebuild fix.
- Host App Groups union target `appGroup` / target entitlement groups into a non-empty host list.
- Widget folder `setData` writes every kind. Live Activity `start({ replaceExisting })` defaults to true for that attributes name only.
- RN `entry` targets infer unused heavy host packages (Sentry, reanimated, screens, netinfo) into `excludedPackages`.
- Opt-in Android `android.qr` / `android.implementation` plus `ExpoTargetsQr.encode`.

#### Changed

- Target config filename is now `target.config.json` / `.ts` / `.js` (was `expo-target.config.*`). Existing `expo-target.config.*` files still load; `npx expo-targets doctor` warns to rename.
- Android widget Kotlin lives at `targets/<name>/android/<File>.kt` (same layout as `ios/*.swift`). The `package` line still holds the FQCN.

#### Added

- Prebuild generates `ios.images` imagesets and `android.images` drawables from a name-to-path map.
- One `widget` target can list many iOS WidgetKit picker products in `ios.kinds` (one `.appex`) and many Android `AppWidgetProvider` rows in `android.providers[]`.
- Live Activity config lives on `ios.liveActivity` (`attributesName`, `static`, `contentState`, `pushType`). `ios.kinds` is gallery WidgetKit only. A `{ "type": "live-activity" }` kinds row fails.

## [1.0.3] - 2026-08-10

### Added

- Phase 2 expo-ui widget parity DoD: `add widget` native | expo-ui scaffold, configurable Edit Widget, Live Activity expo-ui slots (`createLiveActivityLayout`), Button / Bump `addUserInteractionListener`.
- Android Glance / RemoteViews chrome + Bump interaction parity with iOS host events (`source` / `target`).

### Fixed

- Devicewright widgets triad greens on iOS and Android after Phase 2.

## [1.0.2] - 2026-08-10

### Fixed

- Do not invent a `tsconfig` `include` for ambient `.expo/types` when the app only extends `expo/tsconfig.base` (#77).

## [1.0.1] - 2026-08-10

### Added

- Expo-ui widget triad absorb: private `expo-widgets` layout sandbox, dual-engine doctor **fail**, `hello-expo-ui` example, Android pin greens (#78).

## [1.0.0] - 2026-08-10

### Added

- **DX Magic:** `npx expo-targets add` (interactive or `add <type> <name>`); scaffolder in `expo-targets`; RN scaffold emits `createTarget`; ambient LA payload typing via `.expo/types/expo-targets.d.ts`; `setData(data, { refresh? })`; doctor EAS / signing co-pilot.
- Host wiring by default (plugin, App Groups, metro `withTargets`, package.json dep; `--no-wire` escape); `doctor` | `generate` | `export-safari` | `sync`; sealed overwrite warnings; DEBUG Metro harden; Safari PBX web-export; configurable widget scaffold; bare `sync` via `compileModsAsync`.
- App Group extension OTA (`ExtensionUpdates` / `export-extension-bundles`) with Hermes sideload.
- Android API-ceiling dual through W3 + **W4-in-1.0 partials** + **Wear strong**; Devicewright Android REQUIRED matrix through Wear + Locked P (#76).

### Changed

- Metro helper canonical name: `withTargets` (`withTargetsMetro` deprecated alias).
- Getting-started path: install → `npx expo-targets add` → prebuild → run.
- Soft-fail host wiring when `app.config.js` / `ts` cannot be auto-patched (doctor remains the hard gate).
- Product posture: native WidgetKit + Live Activities first-class; do not dual-generate with the `expo-widgets` config plugin. See `docs/widgets.md`.

### Removed

- Standalone `create-expo-target` package from the monorepo (one-shot npm redirect remains a release checklist item — see CONTRIBUTING).
- Upstream ExtensionType registry compare scripts / CI gate.
- `docs/migrate-from-bacons-apple-targets.md`.

## [0.2.8] - 2026-08-05

### Fixed

- **`excludedPackages` for nested RN extensions (#42):** Config was plumbed but ignored. Nested targets now record exclusions in the Podfile and a `post_integrate` hook strips those packages from `expo-configure-project.sh` then regenerates `ExpoModulesProvider.swift` (nested `use_expo_modules!(exclude:)` is a no-op). Fixes blank Messages/share sheets when the host links `expo-updates` / `expo-dev-client`.
- **Messages `displayName` (#22):** `CFBundleDisplayName` and `CFBundleName` both receive the literal `displayName` (not `$(PRODUCT_NAME)` / `*Target`).

### Changed

- **Breaking (iOS sealed build):** Plugin-generated target artifacts move from `targets/*/ios/build/` to `ios/<App>/ExpoTargetsGenerated/<SanitizedProductName>/` (Info.plist, entitlements, Assets, RN/Messages stubs, Safari Resources). Host Live Activity / App Shortcuts Swift stays flat under `ExpoTargetsGenerated/*.swift`. Re-run `expo prebuild` (or `expo-targets sync`). Update any scripts that `cp` into the old path — on apply the plugin deletes that target’s legacy `targets/<name>/ios/build` when present. Do not hand-edit sealed or legacy build dirs. See `docs/widgets.md` and Safari Resources in `docs/configuration.md`.
- Removed Maestro example smoke YAML / `examples:maestro:*` scripts — Devicewright is the sole example journey surface (`examples/.devicewright/`).
- Devicewright expansions (Sim-greenable): share/action(+native) image UTTypes + typed host markers; safari popup/content-script/native-msg host surfaces; content-blocker richer rules + host reload/rule-count; widgets family markers; keyboard type-into-field; photo-edit Done persistence; clip(+native) launchApp invocation; touchpoints updated.
- `docs/limits.md`: max Sim-greenable (**P**) policy, S3a spike gate, leftover register, currently-green expansion backlog.
- Live Activity CLAIMS narrowed to DI / push / StandBy (+ Watch after S3a); NCE expand→custom UI required (removed `notification-content` os-limit row).
- **Product posture:** expo-targets owns Expo’s negative space (share/action/clip/messages/stickers/wallet and related Apple targets). Native WidgetKit + Live Activities are **first-class** here; official [`expo-widgets`](https://docs.expo.dev/versions/latest/sdk/widgets/) remains an alternate React/Expo-UI path — do not dual-generate. See `docs/widgets.md` and `docs/deprecations.md`.
- `docs/widgets.md`: configurable widgets (Edit Widget) via native `AppIntentConfiguration` + App Group / `createTarget` (issue #15).
- `create-expo-target`: Share/Action/Clip/Messages lead the menu; Widget scaffolds native WidgetKit; React Native defaults to **Yes** for share/action/clip.
- Docs governed by `@csark0812/skeleton` (registry + `AGENTS.md`); bumped to `^1.5.7` (audit hang fix).
- iOS config-plugin pipeline split into Observe → Plan → Apply; Biome replaces ESLint/Prettier.

### Removed

- Automated Bun e2e / build-test harness under `tests/e2e` (and CI/publish `bun run test` gates).
- iOS XCTest suite under `packages/expo-targets/ios/Tests`.
- Legacy `apps/*` example suite (replaced by `examples/*`).

### Added

- `@csark0812/devicewright@^0.1.8`; Trick Live Activity `update` + host controls; `live-activity` in REQUIRED_V2 phase 3.
- Share/action examples: image activation + `kind`/`type` payload markers; native-action return-items; content-blocker `blocker-reload` host module; Safari content_script generation in plugin when `ios.manifest.content_scripts` is set.
- Messages `insertAttachment` (temp UTF-8 file → `MSConversation.insertAttachment`) plus example M3 surfaces: expand/compact, session `sendUpdate`, attachment, Send template.
- Messages Devicewright journey: describePoint-first sheet ladder (`messages-sheet.ts`) — RN MSMessages chrome is AX-tree-opaque on iOS 26.
- File Provider example: host `NSFileProviderManager.add` domain module; journey requires Files Browse to list **ET FileProv**.
- App Intent example: real `SayHelloIntent` + `AppShortcutsProvider`; journey requires Shortcuts action visibility.
- Thin `examples/*` suite (SDK 57 hosts) plus Devicewright journeys.
- Skeleton docs SSOT (`@csark0812/skeleton`), `docs/widgets.md`, `docs/deprecations.md`, `docs/limits.md`.
- Sharper RN extension runtime errors when `ExpoTargetsExtension` is missing; `getExtensionNativeModule()` helper.
- `withTargetsMetro` entry validation/logging; `scanTargetsDirectory` export.

## [0.2.0] - 2025-12-09

### Added

- iOS Wallet extension support (config-only, iOS 13+)
- CI/CD workflows with GitHub Actions
- Automated npm publishing on PR merge

## [0.1.0] - 2025-01-XX

### Added

- Initial release
- iOS extension support (widget, clip, stickers, share, action, messages)
- Android widget support (Glance API + RemoteViews)
- JSON configuration system (`expo-target.config.json`)
- `createTarget()` runtime API for data sharing
- `AppGroupStorage` class for cross-extension communication
- Xcode project manipulation via config plugin
- Gradle manipulation for Android widgets
- Color and image asset generation
- Entitlements sync between app and extensions
- React Native support in share/action/clip extensions
- `npx create-expo-target` CLI scaffolding tool
- Metro wrapper for extension entry points
- Example apps and documentation suite

### Supported Target Types (iOS)

- `widget` - Home screen widgets (iOS 14+)
- `clip` - App Clips (iOS 14+)
- `stickers` - iMessage sticker packs
- `share` - Share extensions
- `action` - Action extensions
- `messages` - iMessage apps
- `safari` - Safari extensions (config-only)
- `notification-content` - Notification content (config-only)
- `notification-service` - Notification service (config-only)
- `intent` / `intent-ui` - Siri intents (config-only)

### Supported Target Types (Android)

- `widget` - Home screen widgets (Glance API or RemoteViews)

[Unreleased]: https://github.com/csark0812/expo-targets/compare/v2.2.0...HEAD
[2.2.0]: https://github.com/csark0812/expo-targets/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/csark0812/expo-targets/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/csark0812/expo-targets/compare/v1.10.0...v2.0.0
[1.10.0]: https://github.com/csark0812/expo-targets/compare/v1.9.12...v1.10.0
[1.9.12]: https://github.com/csark0812/expo-targets/compare/v1.9.11...v1.9.12
[1.9.11]: https://github.com/csark0812/expo-targets/compare/v1.9.10...v1.9.11
[1.9.10]: https://github.com/csark0812/expo-targets/compare/v1.9.9...v1.9.10
[1.9.9]: https://github.com/csark0812/expo-targets/compare/v1.9.8...v1.9.9
[1.9.8]: https://github.com/csark0812/expo-targets/compare/v1.9.7...v1.9.8
[1.9.7]: https://github.com/csark0812/expo-targets/compare/v1.9.6...v1.9.7
[1.9.6]: https://github.com/csark0812/expo-targets/compare/v1.9.5...v1.9.6
[1.9.5]: https://github.com/csark0812/expo-targets/compare/v1.9.4...v1.9.5
[1.9.4]: https://github.com/csark0812/expo-targets/compare/v1.9.3...v1.9.4
[1.9.3]: https://github.com/csark0812/expo-targets/compare/v1.9.2...v1.9.3
[1.9.2]: https://github.com/csark0812/expo-targets/compare/v1.9.1...v1.9.2
[1.9.1]: https://github.com/csark0812/expo-targets/compare/v1.9.0...v1.9.1
[1.9.0]: https://github.com/csark0812/expo-targets/compare/v1.8.7...v1.9.0
[1.8.7]: https://github.com/csark0812/expo-targets/compare/v1.8.6...v1.8.7
[1.8.6]: https://github.com/csark0812/expo-targets/compare/v1.8.5...v1.8.6
[1.8.5]: https://github.com/csark0812/expo-targets/compare/v1.8.4...v1.8.5
[1.8.4]: https://github.com/csark0812/expo-targets/compare/v1.8.3...v1.8.4
[1.8.3]: https://github.com/csark0812/expo-targets/compare/v1.8.2...v1.8.3
[1.8.2]: https://github.com/csark0812/expo-targets/compare/v1.8.1...v1.8.2
[1.8.1]: https://github.com/csark0812/expo-targets/compare/v1.8.0...v1.8.1
[1.8.0]: https://github.com/csark0812/expo-targets/compare/v1.7.2...v1.8.0
[1.7.2]: https://github.com/csark0812/expo-targets/compare/v1.7.1...v1.7.2
[1.7.1]: https://github.com/csark0812/expo-targets/compare/v1.7.0...v1.7.1
[1.7.0]: https://github.com/csark0812/expo-targets/compare/v1.6.1...v1.7.0
[1.6.1]: https://github.com/csark0812/expo-targets/compare/v1.6.0...v1.6.1
[1.6.0]: https://github.com/csark0812/expo-targets/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/csark0812/expo-targets/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/csark0812/expo-targets/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/csark0812/expo-targets/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/csark0812/expo-targets/compare/v1.2.1...v1.3.0
[1.2.1]: https://github.com/csark0812/expo-targets/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/csark0812/expo-targets/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/csark0812/expo-targets/compare/v1.0.5...v1.1.0
[1.0.5]: https://github.com/csark0812/expo-targets/compare/v1.0.4...v1.0.5
[1.0.4]: https://github.com/csark0812/expo-targets/compare/v1.0.3...v1.0.4
[1.0.3]: https://github.com/csark0812/expo-targets/compare/v1.0.2...v1.0.3
[1.0.2]: https://github.com/csark0812/expo-targets/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/csark0812/expo-targets/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/csark0812/expo-targets/compare/v0.2.8...v1.0.0
[0.2.8]: https://github.com/csark0812/expo-targets/compare/v0.2.7...v0.2.8
[0.2.0]: https://github.com/csark0812/expo-targets/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/csark0812/expo-targets/releases/tag/v0.1.0
