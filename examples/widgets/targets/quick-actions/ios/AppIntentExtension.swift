import AppIntents

/// Empty AppIntentsExtension. The `LogWater` intent is generated into the host
/// app from target.config.json `intents` and answered by the JS handler in App.tsx.
@main
struct QuickActionsExtension: AppIntentsExtension {}
