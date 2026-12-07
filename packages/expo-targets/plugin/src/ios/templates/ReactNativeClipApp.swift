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
///
/// The clip adopts the UIScene lifecycle: apps linked against the iOS 27 SDK
/// trap at launch without it. The window and every invocation (cold-launch
/// URL / user activity and later ones) belong to `ExpoTargetsClipSceneDelegate`.
@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        return true
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(
            name: "Default Configuration",
            sessionRole: connectingSceneSession.role
        )
        configuration.delegateClass = ExpoTargetsClipSceneDelegate.self
        return configuration
    }
}

@objc(ExpoTargetsClipSceneDelegate)
class ExpoTargetsClipSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(
        _ scene: UIScene,
        willConnectTo session: UISceneSession,
        options connectionOptions: UIScene.ConnectionOptions
    ) {
        guard let windowScene = scene as? UIWindowScene else { return }
        // On a cold launch the invocation arrives in the connection options,
        // before any `continue` callback; capture it so it is in the first props.
        ExpoTargetsClipInvocation.url = Self.invocationURL(from: connectionOptions)

        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = ReactNativeViewController()
        window.makeKeyAndVisible()
        self.window = window
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        guard let url = URLContexts.first?.url else { return }
        ExpoTargetsClipInvocation.url = url
        // Forward to RN so `Linking.addEventListener('url')` sees later URLs.
        RCTLinkingManager.application(UIApplication.shared, open: url, options: [:])
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        if let url = userActivity.webpageURL {
            ExpoTargetsClipInvocation.url = url
        }
        _ = RCTLinkingManager.application(
            UIApplication.shared,
            continue: userActivity,
            restorationHandler: { _ in }
        )
    }

    private static func invocationURL(from options: UIScene.ConnectionOptions) -> URL? {
        if let url = options.urlContexts.first?.url {
            return url
        }
        return options.userActivities.compactMap(\.webpageURL).first
    }
}
