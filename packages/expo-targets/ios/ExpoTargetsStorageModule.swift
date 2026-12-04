import ExpoModulesCore
import WidgetKit

public class ExpoTargetsStorageModule: Module {
  /// `UserDefaults(suiteName:)` is not free; reuse one instance per suite.
  private var defaultsBySuite: [String: UserDefaults] = [:]
  private let defaultsLock = NSLock()

  private func defaults(_ suite: String?) -> UserDefaults? {
    let name = suite ?? ""
    return defaultsLock.withLock {
      if let cached = defaultsBySuite[name] {
        return cached
      }
      let created = UserDefaults(suiteName: name)
      defaultsBySuite[name] = created
      return created
    }
  }

  private func resolveKey(_ key: String, targetName: String?) -> String {
    guard let targetName = targetName, !targetName.isEmpty else {
      return key
    }
    return "\(targetName):\(key)"
  }

  public func definition() -> ModuleDefinition {
    Name("ExpoTargetsStorage")

    // UserDefaults persists on its own; `synchronize()` is deprecated and only
    // forced a blocking flush per write.
    Function("setInt") { (key: String, value: Int, suite: String?, targetName: String?) -> Void in
      self.defaults(suite)?.set(value, forKey: self.resolveKey(key, targetName: targetName))
    }

    Function("setString") { (key: String, value: String, suite: String?, targetName: String?) -> Void in
      self.defaults(suite)?.set(value, forKey: self.resolveKey(key, targetName: targetName))
    }

    /// Batch write: one native call for a whole `setData`. Values arrive
    /// pre-split by JS type so each keeps its native type: integral numbers
    /// as Int (what widget readers use), others as Double, plus Bool/String.
    Function("setMany") { (
      strings: [String: String],
      numbers: [String: Double],
      bools: [String: Bool],
      suite: String?,
      targetName: String?
    ) -> Void in
      guard let defaults = self.defaults(suite) else { return }
      for (key, value) in strings {
        defaults.set(value, forKey: self.resolveKey(key, targetName: targetName))
      }
      for (key, value) in numbers {
        let resolved = self.resolveKey(key, targetName: targetName)
        if value.rounded() == value, abs(value) <= 9_007_199_254_740_991 {
          defaults.set(Int(value), forKey: resolved)
        } else {
          defaults.set(value, forKey: resolved)
        }
      }
      for (key, value) in bools {
        defaults.set(value, forKey: self.resolveKey(key, targetName: targetName))
      }
    }

    Function("get") { (key: String, suite: String?, targetName: String?) -> String? in
      self.defaults(suite)?.string(forKey: self.resolveKey(key, targetName: targetName))
    }

    /// Typed read (number / bool / string), unlike `get` which stringifies.
    Function("getValue") { (key: String, suite: String?, targetName: String?) -> Any? in
      self.defaults(suite)?.object(forKey: self.resolveKey(key, targetName: targetName))
    }

    Function("remove") { (key: String, suite: String?, targetName: String?) -> Void in
      self.defaults(suite)?.removeObject(forKey: self.resolveKey(key, targetName: targetName))
    }

    Function("getAllKeys") { (suite: String?, targetName: String?) -> [String] in
      let defaults = self.defaults(suite)
      guard let dict = defaults?.dictionaryRepresentation() else {
        return []
      }
      let allKeys = Array(dict.keys)
      guard let targetName = targetName, !targetName.isEmpty else {
        return allKeys
      }
      let prefix = "\(targetName):"
      return allKeys
        .filter { $0.hasPrefix(prefix) }
        .map { String($0.dropFirst(prefix.count)) }
    }

    Function("getAllData") { (suite: String?, targetName: String?) -> [String: Any] in
      let defaults = self.defaults(suite)
      guard let dict = defaults?.dictionaryRepresentation() else {
        return [:]
      }
      guard let targetName = targetName, !targetName.isEmpty else {
        return dict
      }
      let prefix = "\(targetName):"
      var result: [String: Any] = [:]
      for (key, value) in dict {
        if key.hasPrefix(prefix) {
          result[String(key.dropFirst(prefix.count))] = value
        }
      }
      return result
    }

    Function("clearAll") { (suite: String?, targetName: String?) -> Void in
      let defaults = self.defaults(suite)
      guard let dict = defaults?.dictionaryRepresentation() else {
        return
      }
      if let targetName = targetName, !targetName.isEmpty {
        let prefix = "\(targetName):"
        for key in dict.keys where key.hasPrefix(prefix) {
          defaults?.removeObject(forKey: key)
        }
      } else {
        for key in dict.keys {
          defaults?.removeObject(forKey: key)
        }
      }
    }

    Function("refreshTarget") { (name: String?) -> Void in
      // Refresh widgets
      if #available(iOS 14.0, *) {
        if let targetName = name {
          WidgetCenter.shared.reloadTimelines(ofKind: targetName)
        } else {
          WidgetCenter.shared.reloadAllTimelines()
        }
      }

      // Refresh controls (iOS 18+)
      if #available(iOS 18.0, *) {
        if let targetName = name {
          ControlCenter.shared.reloadControls(ofKind: targetName)
        } else {
          ControlCenter.shared.reloadAllControls()
        }
      }
    }

    Function("getTargetsConfig") { () -> [[String: Any]]? in
      // Read targets config from bundle's Info.plist
      guard let config = Bundle.main.object(forInfoDictionaryKey: "ExpoTargetsConfig") as? [[String: Any]] else {
        return nil
      }
      return config
    }

    /// Host vs appex: ExtensionBundle ships in this pod and is linked into RN
    /// extensions — callers must not treat its presence as "running on host".
    Function("isAppExtension") { () -> Bool in
      if Bundle.main.bundlePath.hasSuffix(".appex") {
        return true
      }
      // Share/action/etc. use package type "XPC!"; host apps use "APPL".
      if let package = Bundle.main.object(forInfoDictionaryKey: "CFBundlePackageType") as? String {
        return package == "XPC!"
      }
      return false
    }

    /// Android-only pin helper; iOS WidgetKit has no pin sheet equivalent.
    Function("requestPinWidget") { (_: String) -> String in
      "unsupported"
    }

    Function("getHostedWidgetCount") { (_: String) -> Int in
      0
    }
  }
}
