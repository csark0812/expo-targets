import Foundation

/// What a JS intent handler returned.
public struct ExpoTargetsAppIntentReply {
  public let dialog: String?
  public let value: String?
  public let error: String?

  public init(dialog: String? = nil, value: String? = nil, error: String? = nil) {
    self.dialog = dialog
    self.value = value
    self.error = error
  }
}

public struct ExpoTargetsAppIntentFailure: LocalizedError {
  public let message: String
  public var errorDescription: String? { message }

  public init(message: String) {
    self.message = message
  }
}

/// Routes config-declared App Intents (generated `AppIntent` structs in the
/// main app) to JS handlers registered through `ExpoTargetsAppIntentsModule`.
///
/// - JS registered a handler: emit `onIntent`, await `resolve` up to `timeoutMs`.
/// - No handler yet: wait briefly (JS may still be booting in the background),
///   then on iOS 26+ continue in the foreground and wait again.
/// - Still none: queue the call for `AppIntents.getPending()`.
@MainActor
public final class ExpoTargetsAppIntentDispatcher {
  public static let shared = ExpoTargetsAppIntentDispatcher()

  public typealias Emitter = (_ callId: String, _ name: String, _ paramsJson: String) -> Void

  static let pendingKey = "expo-targets.appIntents.pending"
  static let maxPending = 100
  static let bootWaitMs = 2_000

  private var handlers = Set<String>()
  private var waiting: [String: CheckedContinuation<ExpoTargetsAppIntentReply?, Never>] = [:]
  private var emitter: Emitter?

  // MARK: JS side (ExpoTargetsAppIntentsModule)

  func attach(_ emitter: @escaping Emitter) {
    self.emitter = emitter
  }

  func register(_ name: String) {
    handlers.insert(name)
  }

  func unregister(_ name: String) {
    handlers.remove(name)
  }

  /// JS reloaded or the module went away: drop handlers, release waiters.
  func reset() {
    handlers.removeAll()
    emitter = nil
    let pending = waiting
    waiting.removeAll()
    for (_, continuation) in pending { continuation.resume(returning: nil) }
  }

  func resolve(callId: String, reply: ExpoTargetsAppIntentReply) {
    guard let continuation = waiting.removeValue(forKey: callId) else { return }
    continuation.resume(returning: reply)
  }

  // MARK: Generated intents

  public func perform(
    name: String,
    params: [String: Any],
    timeoutMs: Int,
    waitForLaunch: Bool,
    continueInForeground: (() async throws -> Void)?
  ) async throws -> ExpoTargetsAppIntentReply {
    if !isReady(name) {
      let first = waitForLaunch ? timeoutMs : min(Self.bootWaitMs, timeoutMs)
      await waitForHandler(name, timeoutMs: first)
    }
    if !isReady(name), let continueInForeground {
      do {
        try await continueInForeground()
        await waitForHandler(name, timeoutMs: timeoutMs)
      } catch {
        // notAllowed (locked device, CarPlay…): fall through to the queue.
      }
    }
    guard isReady(name) else {
      enqueue(name: name, params: params)
      return ExpoTargetsAppIntentReply()
    }

    let callId = UUID().uuidString
    let paramsJson = Self.json(params)
    let reply: ExpoTargetsAppIntentReply? = await withCheckedContinuation { continuation in
      waiting[callId] = continuation
      emitter?(callId, name, paramsJson)
      Task { @MainActor [weak self] in
        try? await Task.sleep(nanoseconds: UInt64(max(timeoutMs, 0)) * 1_000_000)
        self?.timeOut(callId)
      }
    }
    guard let reply else { return ExpoTargetsAppIntentReply() }
    if let error = reply.error { throw ExpoTargetsAppIntentFailure(message: error) }
    return reply
  }

  private func isReady(_ name: String) -> Bool {
    emitter != nil && handlers.contains(name)
  }

  private func timeOut(_ callId: String) {
    guard let continuation = waiting.removeValue(forKey: callId) else { return }
    continuation.resume(returning: nil)
  }

  private func waitForHandler(_ name: String, timeoutMs: Int) async {
    var waited = 0
    while !isReady(name) && waited < timeoutMs {
      try? await Task.sleep(nanoseconds: 100_000_000)
      waited += 100
    }
  }

  // MARK: Pending queue (calls JS could not answer)

  func enqueue(name: String, params: [String: Any]) {
    var items = pendingItems()
    items.append([
      "id": UUID().uuidString,
      "name": name,
      "params": Self.json(params),
      "at": Date().timeIntervalSince1970 * 1000,
    ])
    if items.count > Self.maxPending {
      items.removeFirst(items.count - Self.maxPending)
    }
    UserDefaults.standard.set(items, forKey: Self.pendingKey)
  }

  func pendingItems() -> [[String: Any]] {
    UserDefaults.standard.array(forKey: Self.pendingKey) as? [[String: Any]] ?? []
  }

  func pendingJson() -> String {
    Self.json(pendingItems())
  }

  func clearPending(ids: [String]?) {
    guard let ids else {
      UserDefaults.standard.removeObject(forKey: Self.pendingKey)
      return
    }
    let drop = Set(ids)
    let kept = pendingItems().filter { !drop.contains($0["id"] as? String ?? "") }
    UserDefaults.standard.set(kept, forKey: Self.pendingKey)
  }

  // MARK: Helpers for generated code

  nonisolated public static func isoString(_ date: Date) -> String {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return formatter.string(from: date)
  }

  /// Fills `${param}` in a config `dialog` template.
  nonisolated public static func render(_ template: String, _ params: [String: Any]) -> String {
    var out = template
    for (key, value) in params {
      out = out.replacingOccurrences(of: "${\(key)}", with: "\(value)")
    }
    return out
  }

  nonisolated static func json(_ value: Any) -> String {
    guard JSONSerialization.isValidJSONObject(value),
      let data = try? JSONSerialization.data(withJSONObject: value),
      let text = String(data: data, encoding: .utf8)
    else { return "{}" }
    return text
  }
}

/// Entity catalogs JS writes with `AppIntents.setEntities` and generated
/// `EntityQuery` types read. Kept in UserDefaults, so keep catalogs compact.
public enum ExpoTargetsAppIntentCatalog {
  static func key(_ kind: String) -> String { "expo-targets.appIntents.entities.\(kind)" }

  public static func records(kind: String) -> [[String: Any]] {
    UserDefaults.standard.array(forKey: key(kind)) as? [[String: Any]] ?? []
  }

  static func set(kind: String, json: String) throws {
    guard let data = json.data(using: .utf8),
      let records = try JSONSerialization.jsonObject(with: data) as? [[String: Any]]
    else {
      throw ExpoTargetsAppIntentFailure(message: "setEntities expects an array of objects")
    }
    UserDefaults.standard.set(records, forKey: key(kind))
  }

  /// Generated `ExpoTargetsEntityIndexer` (main app) refreshes App Shortcut
  /// parameters and the Spotlight index for `kind`.
  static func reindex(kind: String) {
    guard let indexer = NSClassFromString("ExpoTargetsEntityIndexer") else { return }
    _ = (indexer as AnyObject).perform(NSSelectorFromString("reindex:"), with: kind as NSString)
  }
}

/// The parameters of the config `focusFilter`, as the user set them for the
/// current Focus. Saved on every change, so JS can read them at launch, and
/// posted so a running app hears the change at once.
public enum ExpoTargetsFocusFilterStore {
  static let key = "expo-targets.appIntents.focusFilter"
  public static let didChange = Notification.Name("ExpoTargetsFocusFilterDidChange")

  public static func apply(_ params: [String: Any]) {
    let json = ExpoTargetsAppIntentDispatcher.json(params)
    UserDefaults.standard.set(json, forKey: key)
    NotificationCenter.default.post(name: didChange, object: nil, userInfo: ["params": json])
  }

  public static func current() -> String? {
    UserDefaults.standard.string(forKey: key)
  }
}
