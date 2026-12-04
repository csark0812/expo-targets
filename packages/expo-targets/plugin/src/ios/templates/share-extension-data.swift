// Share / Action Extension Data Loading

private var sharedText: String?
private var sharedURL: String?
private var sharedImages: [String] = []
private var sharedFiles: [String] = []
private var preprocessedWebData: [String: Any]?

private func loadSharedContent() async {
    guard let extensionItem = extensionContext?.inputItems.first as? NSExtensionItem,
          let attachments = extensionItem.attachments else {
        return
    }

    await withTaskGroup(of: Void.self) { group in
        for attachment in attachments {
            if attachment.hasItemConformingToTypeIdentifier("public.plain-text") {
                group.addTask {
                    let data = await self.loadAttachmentItem(attachment, typeIdentifier: "public.plain-text")
                    if let text = data as? String {
                        await MainActor.run { self.sharedText = text }
                    }
                }
            }

            if attachment.hasItemConformingToTypeIdentifier("public.url") {
                group.addTask {
                    let data = await self.loadAttachmentItem(attachment, typeIdentifier: "public.url")
                    if let url = data as? URL {
                        await MainActor.run { self.sharedURL = url.absoluteString }
                    }
                }
            }

            // An image file also conforms to public.file-url; report it once, as an image.
            if attachment.hasItemConformingToTypeIdentifier("public.image") {
                group.addTask {
                    if let url = await self.loadImageFile(attachment) {
                        await MainActor.run { self.sharedImages.append(url.absoluteString) }
                    }
                }
            } else if attachment.hasItemConformingToTypeIdentifier("public.file-url") {
                group.addTask {
                    let data = await self.loadAttachmentItem(attachment, typeIdentifier: "public.file-url")
                    if let url = data as? URL {
                        await MainActor.run { self.sharedFiles.append(url.absoluteString) }
                    }
                }
            }
        }
    }

    {{PREPROCESSING_DATA_LOAD}}
}

private func loadAttachmentItem(_ attachment: NSItemProvider, typeIdentifier: String) async -> NSSecureCoding? {
    await withCheckedContinuation { continuation in
        attachment.loadItem(forTypeIdentifier: typeIdentifier, options: nil) { data, error in
            continuation.resume(returning: error == nil ? data : nil)
        }
    }
}

/// A file URL for a shared image without decoding it. Providers hand images
/// over as a URL, raw `Data` (screenshots) or a `UIImage`; only the last needs
/// re-encoding, and a 12 MP photo decoded to PNG costs ~50 MB in an extension
/// limited to ~120 MB, so prefer the provider's own file representation.
private func loadImageFile(_ attachment: NSItemProvider) async -> URL? {
    if let copied = await copyFileRepresentation(attachment, typeIdentifier: "public.image") {
        return copied
    }
    let data = await loadAttachmentItem(attachment, typeIdentifier: "public.image")
    if let url = data as? URL {
        return url
    }
    let bytes: Data?
    if let raw = data as? Data {
        bytes = raw
    } else if let image = data as? UIImage {
        bytes = image.jpegData(compressionQuality: 0.9)
    } else {
        bytes = nil
    }
    guard let bytes else { return nil }
    let tempURL = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".jpg")
    return (try? bytes.write(to: tempURL)) != nil ? tempURL : nil
}

/// `loadFileRepresentation` only guarantees the file during its callback, so copy it out.
private func copyFileRepresentation(_ attachment: NSItemProvider, typeIdentifier: String) async -> URL? {
    await withCheckedContinuation { continuation in
        _ = attachment.loadFileRepresentation(forTypeIdentifier: typeIdentifier) { url, _ in
            guard let url else {
                continuation.resume(returning: nil)
                return
            }
            let dest = FileManager.default.temporaryDirectory
                .appendingPathComponent(UUID().uuidString)
                .appendingPathExtension(url.pathExtension)
            continuation.resume(returning: (try? FileManager.default.copyItem(at: url, to: dest)) != nil ? dest : nil)
        }
    }
}

private func getSharedDataProps() -> [String: Any] {
    var data: [String: Any] = [:]

    if let text = sharedText {
        data["text"] = text
    }

    if let url = sharedURL {
        data["url"] = url
    }

    if !sharedImages.isEmpty {
        data["images"] = sharedImages
    }

    if !sharedFiles.isEmpty {
        data["files"] = sharedFiles
    }

    if let preprocessedData = preprocessedWebData {
        data["preprocessedWebData"] = preprocessedData
    }

    return data
}
