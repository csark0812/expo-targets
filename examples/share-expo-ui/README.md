# Share (Expo UI)

React Native share extension whose UI is native SwiftUI / Jetpack Compose through `@expo/ui`. The host shares a text marker into the extension and reads the saved payload back from App Group storage.

It lives in its own host because iOS 27 merges every share extension of one app into a single share-sheet tile and opens either of them, so the [`share`](../share) host keeps one extension.

Suite how-to: [../README.md](../README.md). Getting started: [../../docs/getting-started.md](../../docs/getting-started.md).

```bash
npm install
npx expo prebuild --platform ios
npx expo run:ios
```

From the monorepo root, run `bun install` once before `npm install` in this folder.

Do not commit generated `ios/` / `android/`. Never edit `ExpoTargetsGenerated/`.
