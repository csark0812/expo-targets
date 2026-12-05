# Choosing a library

**Source of truth for** how expo-targets compares with other Expo and React Native widget, Live Activity and extension libraries.

<!-- doc-meta: owner=eng | last-reviewed=2026-12-05 -->

Use this page to pick a library. It reflects each project's public docs as of December 2026; check their READMEs for changes since.

## At a glance

| Library | Covers | Widget UI written in | Live Activity from JS | Android |
| --- | --- | --- | --- | --- |
| **expo-targets** | About 47 Apple target types, plus Android widgets, share/action, keyboard, autofill, VPN, Wear and more | SwiftUI or Kotlin files, or Expo UI through expo-widgets | Start, update, end, push tokens, push-to-start, state, alerts | Yes |
| [@bacons/apple-targets](https://github.com/EvanBacon/expo-apple-targets) | About 45 Apple target types | SwiftUI files | No (write ActivityKit yourself) | No |
| [expo-widgets](https://docs.expo.dev/versions/latest/sdk/widgets/) (official) | One widget extension: home-screen widgets and Live Activities | Expo UI components | Start, update, end, push tokens, push-to-start | Widgets (SDK 58+) |
| [Voltra](https://github.com/callstackincubator/voltra) | Widgets and Live Activities | JSX compiled to SwiftUI and Glance | Yes, including broadcast channels and server rendering | Widgets |
| [react-native-android-widget](https://github.com/sAleksovski/react-native-android-widget) | Android home-screen widgets | JSX primitives from a headless JS task | n/a | Yes |
| [expo-share-intent](https://github.com/achorein/expo-share-intent) | Receiving shares in the main app | No extension UI | n/a | Yes |

## When to pick which

- **Pick expo-targets** when you need more than a widget: React Native inside share, action, App Clip or Messages extensions (with over-the-air updates for the extension bundle), other Apple extension types, or Android system components, all from one config plugin. Widgets can be native SwiftUI/Kotlin or Expo UI.
- **Pick @bacons/apple-targets** when you want native Apple targets only and prefer its exact folder layout. Its synchronized folders and `_shared` folder are here too (`ios.synchronizedFolder`, `targets/_shared/ios`). It has no JS Live Activity API and no Android.
- **Pick expo-widgets alone** when a widget or Live Activity written in Expo UI is all you need. expo-targets already uses it for its Expo UI mode, so do not add its config plugin next to expo-targets widgets (`npx expo-targets doctor` fails on that).
- **Pick Voltra** when Live Activities driven from a server, with Fast Refresh while you design them, are the main feature.
- **Pick react-native-android-widget** for Android-only widgets written in JSX.
- **Pick expo-share-intent** when shared content should open the main app rather than show UI inside the share sheet.

## Moving from @bacons/apple-targets

The layouts are close. In each `targets/<name>/` folder:

1. Keep the folder. `expo-target.config.js|json` still loads; `npx expo-targets doctor` suggests renaming it to `target.config.*`. Add `"platforms": ["ios"]`.
2. Move the Swift files and `pods.rb` from the folder root into `targets/<name>/ios/`.
3. Move Apple-only keys (`colors`, `images`, `icon`, `entitlements`, `frameworks`, `deploymentTarget`, `bundleIdentifier`) under `ios`. Colors and images still become asset catalog entries; check [configuration.md](configuration.md) for each key's exact shape.
4. Replace `ExtensionStorage` calls with `createTarget('<Name>').setData(...)` / `getData()` and `refresh()`.
5. Swap the plugin in `app.json` from `@bacons/apple-targets` to `expo-targets`, then run `npx expo prebuild --clean` and `npx expo-targets doctor`.

apple-targets references target folders as Xcode 16 synchronized folders. Set `"ios": { "synchronizedFolder": true }` to get the same behavior. SF Symbol SVG templates listed under `ios.images` become `.symbolset` assets. Move `targets/_shared/*.swift` to `targets/_shared/ios/`; every code target compiles it.
