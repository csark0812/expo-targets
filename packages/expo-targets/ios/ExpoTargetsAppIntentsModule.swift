import ExpoModulesCore
import Foundation

/// JS bridge for config-declared App Intents. See `ExpoTargetsAppIntentDispatcher`.
public class ExpoTargetsAppIntentsModule: Module {
  private var focusObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("ExpoTargetsAppIntents")

    Events("onIntent", "onFocusFilter")

    OnCreate {
      Task { @MainActor [weak self] in
        ExpoTargetsAppIntentDispatcher.shared.attach { callId, name, paramsJson in
          self?.sendEvent("onIntent", [
            "callId": callId,
            "name": name,
            "params": paramsJson,
          ])
        }
      }
      self.focusObserver = NotificationCenter.default.addObserver(
        forName: ExpoTargetsFocusFilterStore.didChange, object: nil, queue: .main
      ) { [weak self] note in
        self?.sendEvent("onFocusFilter", ["params": note.userInfo?["params"] as? String ?? "{}"])
      }
    }

    OnDestroy {
      if let observer = self.focusObserver {
        NotificationCenter.default.removeObserver(observer)
      }
      Task { @MainActor in
        ExpoTargetsAppIntentDispatcher.shared.reset()
      }
    }

    Function("getFocusFilter") { () -> String? in
      ExpoTargetsFocusFilterStore.current()
    }

    AsyncFunction("registerHandler") { (name: String) async in
      await ExpoTargetsAppIntentDispatcher.shared.register(name)
    }

    AsyncFunction("unregisterHandler") { (name: String) async in
      await ExpoTargetsAppIntentDispatcher.shared.unregister(name)
    }

    AsyncFunction("resolve") {
      (callId: String, dialog: String?, value: String?, error: String?) async in
      await ExpoTargetsAppIntentDispatcher.shared.resolve(
        callId: callId,
        reply: ExpoTargetsAppIntentReply(dialog: dialog, value: value, error: error)
      )
    }

    AsyncFunction("getPending") { () async -> String in
      await ExpoTargetsAppIntentDispatcher.shared.pendingJson()
    }

    AsyncFunction("setEntities") { (kind: String, json: String) in
      try ExpoTargetsAppIntentCatalog.set(kind: kind, json: json)
      ExpoTargetsAppIntentCatalog.reindex(kind: kind)
    }

    AsyncFunction("getEntities") { (kind: String) -> String in
      ExpoTargetsAppIntentDispatcher.json(ExpoTargetsAppIntentCatalog.records(kind: kind))
    }

    AsyncFunction("clearPending") { (ids: [String]?) async in
      await ExpoTargetsAppIntentDispatcher.shared.clearPending(ids: ids)
    }
  }
}
