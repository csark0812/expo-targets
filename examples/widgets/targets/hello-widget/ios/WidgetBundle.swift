import SwiftUI
import WidgetKit

@main
struct HelloWidgetBundle: WidgetBundle {
  var body: some Widget {
    HelloWidget()
    HelloWidgetLiveActivity()
    if #available(iOS 18.0, *) {
      HelloWidgetControl()
    }
    // ios.widgetPush: generated helper that carries the WidgetKit push handler.
    if #available(iOS 26.0, *) {
      ExpoTargetsWidgetPushWidget()
    }
  }
}
