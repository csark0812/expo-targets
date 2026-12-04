import ExpoModulesCore
import UIKit

public class ExpoTargetsExtensionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoTargetsExtension")

    Function("closeExtension") { () -> Void in
      DispatchQueue.main.async {
        NotificationCenter.default.post(name: NSNotification.Name("ExpoTargetsCloseExtension"), object: nil)
      }
    }

    Function("openHostApp") { (path: String) -> Void in
      DispatchQueue.main.async {
        let userInfo: [String: String] = ["path": path]
        NotificationCenter.default.post(name: NSNotification.Name("ExpoTargetsOpenHostApp"), object: nil, userInfo: userInfo)
      }
    }

    Function("getSharedData") { () -> [String: Any]? in
      guard let extensionContext = self.findExtensionContext() else { return nil }
      let attachments = extensionContext.inputItems
        .compactMap { ($0 as? NSExtensionItem)?.attachments }
        .flatMap { $0 }
      guard !attachments.isEmpty else { return nil }

      // `loadItem` completions run on arbitrary queues; all writes go through `lock`.
      let lock = NSLock()
      var result: [String: Any] = [:]
      var images: [String] = []
      let group = DispatchGroup()

      for attachment in attachments {
        if attachment.hasItemConformingToTypeIdentifier("public.plain-text") {
          group.enter()
          attachment.loadItem(forTypeIdentifier: "public.plain-text", options: nil) { data, _ in
            defer { group.leave() }
            if let text = data as? String {
              lock.withLock { result["text"] = text }
            }
          }
        }

        if attachment.hasItemConformingToTypeIdentifier("public.url") {
          group.enter()
          attachment.loadItem(forTypeIdentifier: "public.url", options: nil) { data, _ in
            defer { group.leave() }
            if let url = data as? URL {
              lock.withLock { result["url"] = url.absoluteString }
            }
          }
        }

        if attachment.hasItemConformingToTypeIdentifier("public.image") {
          group.enter()
          attachment.loadItem(forTypeIdentifier: "public.image", options: nil) { data, _ in
            defer { group.leave() }
            if let path = Self.imageFileURL(from: data)?.absoluteString {
              lock.withLock { images.append(path) }
            }
          }
        }
      }

      // Synchronous JS API: bound the wait so a stuck provider cannot hang JS.
      _ = group.wait(timeout: .now() + 10)
      return lock.withLock {
        if !images.isEmpty {
          result["images"] = images
        }
        return result.isEmpty ? nil : result
      }
    }
  }

  /// Images arrive as a file URL, raw `Data` (screenshots) or a `UIImage`.
  /// Non-URL forms are written to a temp file so JS always gets a path.
  private static func imageFileURL(from item: NSSecureCoding?) -> URL? {
    if let url = item as? URL {
      return url
    }
    let data: Data?
    if let raw = item as? Data {
      data = raw
    } else if let image = item as? UIImage {
      data = image.jpegData(compressionQuality: 0.9)
    } else {
      data = nil
    }
    guard let data else { return nil }
    let url = FileManager.default.temporaryDirectory
      .appendingPathComponent("expo-targets-share-\(UUID().uuidString)")
      .appendingPathExtension("jpg")
    do {
      try data.write(to: url, options: .atomic)
      return url
    } catch {
      return nil
    }
  }

  private func findExtensionContext() -> NSExtensionContext? {
    // First, try to find through window hierarchy
    let windows: [UIWindow]
    if #available(iOS 15.0, *) {
      let scenes = UIApplication.shared.connectedScenes
      let windowScenes = scenes.compactMap { $0 as? UIWindowScene }
      windows = windowScenes.flatMap { $0.windows }
    } else {
      windows = UIApplication.shared.windows
    }

    for window in windows {
      if let rootVC = window.rootViewController {
        if let context = findExtensionContext(in: rootVC) {
          return context
        }
      }
    }

    // Fallback: search through responder chain from any visible window
    for window in windows {
      var responder: UIResponder? = window.rootViewController
      while responder != nil {
        if let viewController = responder as? UIViewController {
          if let context = viewController.extensionContext {
            return context
          }
          // Also check nested view controllers
          if let context = findExtensionContext(in: viewController) {
            return context
          }
        }
        responder = responder?.next
      }
    }

    return nil
  }

  private func findExtensionContext(in viewController: UIViewController) -> NSExtensionContext? {
    // Check the view controller itself
    if let context = viewController.extensionContext {
      return context
    }

    // Check presented view controllers
    if let presented = viewController.presentedViewController {
      if let context = findExtensionContext(in: presented) {
        return context
      }
    }

    // Check child view controllers
    for childVC in viewController.children {
      if let context = findExtensionContext(in: childVC) {
        return context
      }
    }

    // Check container view controllers
    if let navController = viewController as? UINavigationController {
      if let topVC = navController.topViewController {
        if let context = findExtensionContext(in: topVC) {
          return context
        }
      }
      if let visibleVC = navController.visibleViewController {
        if let context = findExtensionContext(in: visibleVC) {
          return context
        }
      }
    }

    if let tabController = viewController as? UITabBarController {
      if let selectedVC = tabController.selectedViewController {
        if let context = findExtensionContext(in: selectedVC) {
          return context
        }
      }
    }

    return nil
  }

  @discardableResult
  private func openURL(_ url: URL) -> Bool {
    // Use responder chain to find UIApplication
    // extensionContext.open() doesn't work reliably in share extensions
    var responder: UIResponder? = UIApplication.shared.delegate as? UIResponder

    while responder != nil {
      if let application = responder as? UIApplication {
        application.open(url, options: [:], completionHandler: nil)
        return true
      }
      responder = responder?.next
    }

    // Fallback: try UIApplication.shared directly
    if UIApplication.shared.canOpenURL(url) {
      UIApplication.shared.open(url, options: [:], completionHandler: nil)
      return true
    }

    return false
  }
}

