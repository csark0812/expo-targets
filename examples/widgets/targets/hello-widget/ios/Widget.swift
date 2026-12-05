import WidgetKit
import SwiftUI
import HelloKit

struct HelloEntry: TimelineEntry {
    let date: Date
    let message: String
    let familyMarker: String
}

struct Provider: TimelineProvider {
    let appGroup = "group.com.expotargets.example.widgets"

    func placeholder(in context: Context) -> HelloEntry {
        HelloEntry(
            date: Date(),
            message: "Hello Widget!",
            familyMarker: familyMarker(for: context.family)
        )
    }

    func getSnapshot(in context: Context, completion: @escaping (HelloEntry) -> ()) {
        completion(
            HelloEntry(
                date: Date(),
                message: loadMessage(),
                familyMarker: familyMarker(for: context.family)
            )
        )
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<HelloEntry>) -> ()) {
        let entry = HelloEntry(
            date: Date(),
            message: loadMessage(),
            familyMarker: familyMarker(for: context.family)
        )
        let nextUpdate = Calendar.current.date(byAdding: .minute, value: 15, to: Date())!
        completion(Timeline(entries: [entry], policy: .after(nextUpdate)))
    }

    private func loadMessage() -> String {
        UserDefaults(suiteName: appGroup)?.string(forKey: "HelloWidget:message") ?? "No message yet"
    }

    private func familyMarker(for family: WidgetFamily) -> String {
        switch family {
        case .systemSmall: return "family:systemSmall"
        case .systemMedium: return "family:systemMedium"
        case .systemLarge: return "family:systemLarge"
        default: return "family:other"
        }
    }
}

struct HelloWidget: Widget {
    let kind: String = "HelloWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: Provider()) { entry in
            HelloWidgetView(entry: entry)
        }
        .configurationDisplayName("Hello Widget")
        .description("A simple message widget")
        .supportedFamilies([.systemSmall, .systemMedium])
        // ios.widgetPush: generated; adds .pushHandler on iOS 26+.
        .expoTargetsWidgetPush()
    }
}

struct HelloWidgetView: View {
    var entry: Provider.Entry

    private var background: Color {
        Color("BackgroundColor", bundle: .main)
    }

    private var accent: Color {
        Color("AccentColor", bundle: .main)
    }

    private var textPrimary: Color {
        Color("TextPrimary", bundle: .main)
    }

    @ViewBuilder
    var body: some View {
        // iOS 17+: without containerBackground, WidgetKit often paints a blank white tile.
        if #available(iOS 17.0, *) {
            content.containerBackground(for: .widget) {
                background
            }
        } else {
            content.background(background)
        }
    }

    private var content: some View {
        VStack(spacing: 12) {
            Image("Logo", bundle: .main)
                .resizable()
                .scaledToFit()
                .frame(width: 32, height: 32)
            Text(entry.message)
                .font(.body)
                .fontWeight(.semibold)
                .foregroundColor(textPrimary)
                .multilineTextAlignment(.center)
                .lineLimit(3)
            Text(entry.familyMarker)
                .font(.caption2)
                .foregroundColor(accent)
            // From targets/_shared/ios: compiled into every code target.
            Text("\(HelloKit.greeting) · \(SharedCopy.poweredBy)")
                .font(.caption2)
                .foregroundColor(textPrimary.opacity(0.6))
            if #available(iOS 17.0, *) {
                // Runs the config-declared LogWater intent in the app's JS.
                Button(intent: ExpoTargetsRunIntent("LogWater", params: ["amount": 1])) {
                    Label("Log water", systemImage: "drop")
                        .font(.caption)
                }
            }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
