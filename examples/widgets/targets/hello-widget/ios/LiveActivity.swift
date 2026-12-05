import ActivityKit
import SwiftUI
import WidgetKit

/// User-owned Live Activity UI — safe to edit; prebuild will not overwrite.
/// Attributes type `HelloWidgetAttributes` is CNG-generated into ios/*/ExpoTargetsGenerated/.
struct HelloWidgetLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: HelloWidgetAttributes.self) { context in
      VStack(alignment: .leading, spacing: 4) {
        Text("Live Activity")
          .font(.headline)
        Text(context.state.status)
          .font(.subheadline)
        if #available(iOS 17.0, *) {
          // Fires handle.addActionListener in JS without opening the app.
          Button(
            intent: ExpoTargetsLiveActivityAction(
              "done", activityId: context.activityID, attributes: HelloWidgetAttributes.self
            )
          ) {
            Label("Done", systemImage: "checkmark")
          }
        }
      }
      .padding()
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.center) {
          Text(context.state.status)
        }
        DynamicIslandExpandedRegion(.bottom) {
          if #available(iOS 17.0, *) {
            Button(intent: ExpoTargetsRunIntent("LogWater", params: ["amount": 1])) {
              Label("Log water", systemImage: "drop")
            }
          }
        }
      } compactLeading: {
        Image(systemName: "circle.fill")
      } compactTrailing: {
        Text("…")
          .font(.caption2)
      } minimal: {
        Image(systemName: "circle.fill")
      }
    }
  }
}
