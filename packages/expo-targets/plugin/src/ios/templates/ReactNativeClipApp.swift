import UIKit
import React

/// Latest App Clip invocation URL. Read by the RN view controller when it
/// builds initial props (`invocationURL`).
enum ExpoTargetsClipInvocation {
    static var url: URL?
}

/// Application entry point for React Native App Clips.
/// App Clips are applications (not NSExtensions), so they need `@main`
/// in addition to `ReactNativeViewController`.
@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        // On a cold launch the invocation arrives in launchOptions, before
        // `continue userActivity`; capture it so it is in the first props.
        ExpoTargetsClipInvocation.url = Self.launchURL(from: launchOptions)

        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = ReactNativeViewController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }

    func application(
        _ app: UIApplication,
        open url: URL,
        options: [UIApplication.OpenURLOptionsKey: Any] = [:]
    ) -> Bool {
        ExpoTargetsClipInvocation.url = url
        // Forward to RN so `Linking.addEventListener('url')` sees later URLs.
        return RCTLinkingManager.application(app, open: url, options: options)
    }

    func application(
        _ application: UIApplication,
        continue userActivity: NSUserActivity,
        restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
    ) -> Bool {
        if let url = userActivity.webpageURL {
            ExpoTargetsClipInvocation.url = url
        }
        return RCTLinkingManager.application(
            application,
            continue: userActivity,
            restorationHandler: restorationHandler
        )
    }

    private static func launchURL(
        from launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> URL? {
        if let url = launchOptions?[.url] as? URL {
            return url
        }
        guard let activities = launchOptions?[.userActivityDictionary] as? [AnyHashable: Any] else {
            return nil
        }
        for case let activity as NSUserActivity in activities.values {
            if let url = activity.webpageURL {
                return url
            }
        }
        return nil
    }
}
