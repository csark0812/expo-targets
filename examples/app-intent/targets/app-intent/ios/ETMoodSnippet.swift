import AppIntents
import SwiftUI

/// User-owned snippet shown with the ETLogMood result in Siri and Shortcuts.
/// Prebuild never overwrites this file.
struct ETMoodSnippet: View {
  let params: [String: Any]
  let value: String

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text("Mood: \(value.isEmpty ? (params["mood"] as? String ?? "?") : value)")
        .font(.headline)
      if #available(iOS 17.0, *) {
        // Buttons in a snippet can run any config intent.
        Button(intent: ExpoTargetsRunIntent("ETLogMood", params: ["mood": "great"])) {
          Label("Log great instead", systemImage: "face.smiling")
        }
      }
    }
    .padding()
  }
}
