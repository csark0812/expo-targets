import ActivityKit
import ExpoModulesCore
import Foundation

#if canImport(Darwin)
import Darwin
#endif

public class ExpoTargetsLiveActivityModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoTargetsLiveActivity")

    Events("onPushToken", "onPushToStartToken", "onStateChange", "onAction")

    /// Start delivering Live Activity button taps (`ExpoTargetsLiveActivityAction`).
    AsyncFunction("observeActions") { () -> Bool in
      ExpoTargetsLiveActivityActions.bind { [weak self] eventName, payload in
        self?.sendEvent(eventName, payload)
      }
      return true
    }

    /// Taps that arrived while JS was not listening (cleared on read).
    AsyncFunction("getPendingActions") { () -> [[String: Any]] in
      ExpoTargetsLiveActivityActions.drainPending()
    }

    AsyncFunction("start") {
      (attributesName: String, attributesJson: String, contentStateJson: String) -> String in
      guard #available(iOS 16.2, *) else {
        throw liveActivityError(16, "Live Activities require iOS 16.2+")
      }
      guard ActivityAuthorizationInfo().areActivitiesEnabled else {
        throw liveActivityError(1, "Live Activities disabled in Settings")
      }
      ensureGeneratedBridgeRegistered(attributesName)
      guard let handler = ExpoTargetsLiveActivityBridge.handler(for: attributesName) else {
        let names = ExpoTargetsLiveActivityBridge.registeredNames.joined(separator: ", ")
        throw liveActivityError(
          2,
          "No Live Activity bridge registered for \"\(attributesName)\". " +
            "Registered: \(names.isEmpty ? "(none — run prebuild so ExpoTargetsGenerated is emitted)" : names)"
        )
      }
      return try await handler.start(attributesJson, contentStateJson)
    }

    AsyncFunction("startWithOptions") {
      (attributesName: String, attributesJson: String, contentStateJson: String, optionsJson: String)
        -> String in
      guard #available(iOS 16.2, *) else {
        throw liveActivityError(16, "Live Activities require iOS 16.2+")
      }
      guard ActivityAuthorizationInfo().areActivitiesEnabled else {
        throw liveActivityError(1, "Live Activities disabled in Settings")
      }
      ensureGeneratedBridgeRegistered(attributesName)
      guard let handler = ExpoTargetsLiveActivityBridge.handler(for: attributesName) else {
        throw liveActivityError(
          2, "No Live Activity bridge registered for \"\(attributesName)\". Run prebuild."
        )
      }
      if let startWithOptions = handler.startWithOptions {
        return try await startWithOptions(attributesJson, contentStateJson, optionsJson)
      }
      return try await handler.start(attributesJson, contentStateJson)
    }

    AsyncFunction("updateWithOptions") {
      (activityId: String, contentStateJson: String, optionsJson: String) -> Bool in
      guard #available(iOS 16.2, *) else { return false }
      for handler in ExpoTargetsLiveActivityBridge.allHandlers() {
        if let updateWithOptions = handler.updateWithOptions {
          if try await updateWithOptions(activityId, contentStateJson, optionsJson) { return true }
        } else if try await handler.update(activityId, contentStateJson) {
          return true
        }
      }
      return false
    }

    AsyncFunction("endWithOptions") { (activityId: String, optionsJson: String) in
      guard #available(iOS 16.2, *) else { return }
      for handler in ExpoTargetsLiveActivityBridge.allHandlers() {
        if let endWithOptions = handler.endWithOptions {
          if try await endWithOptions(activityId, optionsJson) { return }
        } else {
          try await handler.end(activityId)
        }
      }
    }

    AsyncFunction("getPushToken") { (activityId: String) -> String? in
      guard #available(iOS 16.2, *) else { return nil }
      for handler in ExpoTargetsLiveActivityBridge.allHandlers() {
        if let token = handler.pushToken?(activityId) { return token }
      }
      return nil
    }

    /// Start watching push tokens, push-to-start tokens and state for one
    /// attributes type. Safe to call repeatedly (re-binds the emitter on reload).
    AsyncFunction("observe") { (attributesName: String) -> Bool in
      guard #available(iOS 16.2, *) else { return false }
      ensureGeneratedBridgeRegistered(attributesName)
      guard let observe = ExpoTargetsLiveActivityBridge.handler(for: attributesName)?.observe else {
        return false
      }
      observe { [weak self] eventName, payload in
        self?.sendEvent(eventName, payload)
      }
      return true
    }

    AsyncFunction("update") { (activityId: String, contentStateJson: String) -> Bool in
      guard #available(iOS 16.2, *) else { return false }
      for handler in ExpoTargetsLiveActivityBridge.allHandlers() {
        if try await handler.update(activityId, contentStateJson) {
          return true
        }
      }
      return false
    }

    AsyncFunction("end") { (activityId: String) in
      guard #available(iOS 16.2, *) else { return }
      for handler in ExpoTargetsLiveActivityBridge.allHandlers() {
        try await handler.end(activityId)
      }
    }

    AsyncFunction("endAll") { () in
      guard #available(iOS 16.2, *) else { return }
      for handler in ExpoTargetsLiveActivityBridge.allHandlers() {
        try await handler.endAll()
      }
    }

    AsyncFunction("endAllForAttributes") { (attributesName: String) in
      guard #available(iOS 16.2, *) else { return }
      ensureGeneratedBridgeRegistered(attributesName)
      guard let handler = ExpoTargetsLiveActivityBridge.handler(for: attributesName) else {
        return
      }
      try await handler.endAll()
    }

    AsyncFunction("areActivitiesEnabled") { () -> Bool in
      guard #available(iOS 16.2, *) else { return false }
      return ActivityAuthorizationInfo().areActivitiesEnabled
    }
  }
}

/**
 Force-load CNG bridge symbols that live in the *main app* executable.
 Called from this pod/framework — `dlsym(RTLD_DEFAULT)` does **not** search the
 main binary, so we `dlopen` `Bundle.main.executablePath` explicitly.
 */
private func ensureGeneratedBridgeRegistered(_ attributesName: String) {
  let className = "ExpoTargetsLABridge_\(attributesName)"
  let sel = NSSelectorFromString("ensureRegistered")
  let moduleName =
    (Bundle.main.infoDictionary?["CFBundleName"] as? String)
    ?? (Bundle.main.infoDictionary?["CFBundleExecutable"] as? String)
    ?? ""
  for name in [className, "\(moduleName).\(className)"] where !name.isEmpty {
    if let cls = NSClassFromString(name) as? NSObject.Type, cls.responds(to: sel) {
      cls.perform(sel)
      return
    }
  }

  let symbol = "expo_targets_la_bootstrap_\(attributesName)"
  typealias BootstrapFn = @convention(c) () -> Void
  if let exec = Bundle.main.executablePath {
    let handle =
      dlopen(exec, RTLD_LAZY | RTLD_NOLOAD) ?? dlopen(exec, RTLD_LAZY)
    if let handle, let sym = dlsym(handle, symbol) {
      unsafeBitCast(sym, to: BootstrapFn.self)()
      return
    }
  }
}

private func liveActivityError(_ code: Int, _ message: String) -> NSError {
  NSError(
    domain: "ExpoTargetsLiveActivity",
    code: code,
    userInfo: [NSLocalizedDescriptionKey: message]
  )
}
