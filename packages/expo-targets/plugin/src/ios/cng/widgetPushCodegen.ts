import type { TargetConfig } from '../../config';

/** Swift type the sealed bundle adds under `if #available(iOS 26.0, *)`. */
export const WIDGET_PUSH_WIDGET = 'ExpoTargetsWidgetPushWidget';
export const WIDGET_PUSH_HANDLER = 'ExpoTargetsWidgetPushHandler';
/** App Group keys, namespaced `<target name>:<key>` like `createTarget().storage`. */
export const WIDGET_PUSH_TOKEN_KEY = '__widgetPushToken';
export const WIDGET_PUSH_WIDGETS_KEY = '__widgetPushWidgets';

export function widgetPushEnabled(target: Pick<TargetConfig, 'type' | 'ios'>) {
  return target.type === 'widget' && target.ios?.widgetPush === true;
}

/**
 * WidgetKit push (iOS 26). The handler stores the APNs token (hex) and the
 * installed widgets in the App Group, where the app reads them.
 * `.expoTargetsWidgetPush()` attaches it to a real widget on iOS 26+ (an
 * opaque result may differ per `#available` branch, SE-0360). The helper
 * widget has no families, so it never shows in the gallery; sealed bundles
 * add it so the extension gets a token with no Swift changes.
 */
export function generateWidgetPushSwift(options: {
  targetName: string;
  appGroup: string;
}): string {
  const suite = JSON.stringify(options.appGroup);
  const prefix = `${options.targetName}:`;
  return `import Foundation
import SwiftUI
import WidgetKit

extension WidgetConfiguration {
  /// Attaches the WidgetKit push handler on iOS 26+; no-op before.
  @MainActor
  func expoTargetsWidgetPush() -> some WidgetConfiguration {
    if #available(iOS 26.0, *) {
      return self.pushHandler(${WIDGET_PUSH_HANDLER}.self)
    } else {
      return self
    }
  }
}

@available(iOS 26.0, *)
struct ${WIDGET_PUSH_HANDLER}: WidgetPushHandler {
  func pushTokenDidChange(_ pushInfo: WidgetPushInfo, widgets: [WidgetInfo]) {
    guard let defaults = UserDefaults(suiteName: ${suite}) else { return }
    let token = pushInfo.token.map { String(format: "%02x", $0) }.joined()
    defaults.set(token, forKey: ${JSON.stringify(prefix + WIDGET_PUSH_TOKEN_KEY)})
    let rows: [[String: String]] = widgets.map {
      ["kind": $0.kind, "family": String(describing: $0.family)]
    }
    if let data = try? JSONSerialization.data(withJSONObject: rows),
       let json = String(data: data, encoding: .utf8) {
      defaults.set(json, forKey: ${JSON.stringify(prefix + WIDGET_PUSH_WIDGETS_KEY)})
    }
  }
}

struct ExpoTargetsWidgetPushEntry: TimelineEntry {
  let date: Date
}

struct ExpoTargetsWidgetPushProvider: TimelineProvider {
  func placeholder(in context: Context) -> ExpoTargetsWidgetPushEntry {
    ExpoTargetsWidgetPushEntry(date: Date())
  }

  func getSnapshot(in context: Context, completion: @escaping (ExpoTargetsWidgetPushEntry) -> Void) {
    completion(ExpoTargetsWidgetPushEntry(date: Date()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<ExpoTargetsWidgetPushEntry>) -> Void) {
    completion(Timeline(entries: [ExpoTargetsWidgetPushEntry(date: Date())], policy: .never))
  }
}

@available(iOS 26.0, *)
struct ${WIDGET_PUSH_WIDGET}: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "ExpoTargetsWidgetPush", provider: ExpoTargetsWidgetPushProvider()) { _ in
      EmptyView()
    }
    .configurationDisplayName("")
    .supportedFamilies([])
    .pushHandler(${WIDGET_PUSH_HANDLER}.self)
  }
}
`;
}
