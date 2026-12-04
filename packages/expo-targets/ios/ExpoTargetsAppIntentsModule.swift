import ExpoModulesCore
import Foundation

/// JS bridge for config-declared App Intents. See `ExpoTargetsAppIntentDispatcher`.
public class ExpoTargetsAppIntentsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoTargetsAppIntents")

    Events("onIntent")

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
    }

    OnDestroy {
      Task { @MainActor in
        ExpoTargetsAppIntentDispatcher.shared.reset()
      }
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
