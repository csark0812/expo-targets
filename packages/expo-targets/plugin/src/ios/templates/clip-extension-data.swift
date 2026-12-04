// App Clip Data Loading

private var clipInvocationURL: String?

private func loadClipContent() {
    // Seeded by ReactNativeClipApp from the launch user activity or open URL.
    clipInvocationURL = ExpoTargetsClipInvocation.url?.absoluteString
}

private func getClipDataProps() -> [String: Any] {
    var data: [String: Any] = [:]

    if let url = clipInvocationURL {
        data["invocationURL"] = url
    }

    return data
}
