/**
 * Swift principal classes for native-only extension types, one per type.
 * Class names match `defaultPrincipalClassForType`, so the generated
 * Info.plist finds them without a target-level NSExtensionPrincipalClass.
 * Seeded from the example apps' handlers (which build in the device matrix).
 */

export const IOS_HANDLER_TEMPLATES: Record<
  string,
  { fileName: string; source: (appGroup: string) => string }
> = {
  'notification-service': {
    fileName: 'NotificationService.swift',
    source: (appGroup) => `import UserNotifications

class NotificationService: UNNotificationServiceExtension {
  var contentHandler: ((UNNotificationContent) -> Void)?
  var bestAttemptContent: UNMutableNotificationContent?

  private let appGroup = "${appGroup}"

  override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
    self.contentHandler = contentHandler
    bestAttemptContent = (request.content.mutableCopy() as? UNMutableNotificationContent)
    if let bestAttemptContent {
      bestAttemptContent.title = "\\(bestAttemptContent.title) [expo-targets]"
      persistMutationMarker(bestAttemptContent.title)
      contentHandler(bestAttemptContent)
    }
  }

  override func serviceExtensionTimeWillExpire() {
    if let contentHandler, let bestAttemptContent {
      contentHandler(bestAttemptContent)
    }
  }

  /// Journey-readable proof that NSE ran (Simulator lock-screen AX is flaky).
  private func persistMutationMarker(_ title: String) {
    guard let container = FileManager.default.containerURL(
      forSecurityApplicationGroupIdentifier: appGroup
    ) else {
      return
    }
    let url = container.appendingPathComponent("nse-last-title.txt")
    try? title.write(to: url, atomically: true, encoding: .utf8)
  }
}
`,
  },
  'photo-editing': {
    fileName: 'PhotoEditingViewController.swift',
    source: (appGroup) => `import Photos
import PhotosUI
import UIKit
import CoreImage

/// Minimal photo-editing extension — applies a grayscale filter and returns output.
@objc(PhotoEditingViewController)
class PhotoEditingViewController: UIViewController, PHContentEditingController {
  private var input: PHContentEditingInput?
  private let appGroup = "${appGroup}"
  private let imageView = UIImageView()
  private let markerLabel: UILabel = {
    let label = UILabel()
    label.text = "ET PhotoEdit Extension"
    label.textAlignment = .center
    label.font = .systemFont(ofSize: 15, weight: .semibold)
    label.textColor = .white
    label.translatesAutoresizingMaskIntoConstraints = false
    label.accessibilityIdentifier = "photo-edit-marker"
    return label
  }()

  private let formatIdentifier = (Bundle.main.bundleIdentifier ?? "app") + ".grayscale"
  private let formatVersion = "1.0"

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    imageView.contentMode = .scaleAspectFit
    imageView.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(imageView)
    view.addSubview(markerLabel)
    NSLayoutConstraint.activate([
      imageView.topAnchor.constraint(equalTo: view.topAnchor),
      imageView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      imageView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      imageView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      markerLabel.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      markerLabel.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -24),
    ])
  }

  var shouldShowCancelConfirmation: Bool { false }

  func canHandle(_ adjustmentData: PHAdjustmentData) -> Bool {
    adjustmentData.formatIdentifier == formatIdentifier
      && adjustmentData.formatVersion == formatVersion
  }

  func startContentEditing(
    with contentEditingInput: PHContentEditingInput,
    placeholderImage: UIImage
  ) {
    input = contentEditingInput
    imageView.image = grayscale(placeholderImage) ?? placeholderImage
  }

  func finishContentEditing(
    completionHandler: @escaping (PHContentEditingOutput?) -> Void
  ) {
    guard let input else {
      completionHandler(nil)
      return
    }
    let output = PHContentEditingOutput(contentEditingInput: input)
    output.adjustmentData = PHAdjustmentData(
      formatIdentifier: formatIdentifier,
      formatVersion: formatVersion,
      data: Data("grayscale".utf8)
    )

    // Done-persistence marker for host agent-device asserts.
    if let defaults = UserDefaults(suiteName: appGroup) {
      defaults.set("expo-targets uitest photo-edit done", forKey: "photoEdit:lastDone")
      defaults.set(Date().timeIntervalSince1970, forKey: "photoEdit:lastDoneAt")
      defaults.set("grayscale", forKey: "photoEdit:lastFilter")
      defaults.synchronize()
    }

    DispatchQueue.global(qos: .userInitiated).async {
      defer { completionHandler(output) }
      guard
        let url = input.fullSizeImageURL,
        let data = try? Data(contentsOf: url),
        let image = UIImage(data: data),
        let gray = self.grayscale(image),
        let jpeg = gray.jpegData(compressionQuality: 0.92)
      else {
        return
      }
      try? jpeg.write(to: output.renderedContentURL, options: .atomic)
    }
  }

  func cancelContentEditing() {}

  private func grayscale(_ image: UIImage) -> UIImage? {
    guard let ciImage = CIImage(image: image) else { return nil }
    let filter = CIFilter(name: "CIPhotoEffectMono")
    filter?.setValue(ciImage, forKey: kCIInputImageKey)
    guard let output = filter?.outputImage else { return nil }
    let context = CIContext()
    guard let cg = context.createCGImage(output, from: output.extent) else {
      return nil
    }
    return UIImage(cgImage: cg)
  }
}
`,
  },
  'file-provider': {
    fileName: 'FileProviderExtension.swift',
    source: (appGroup) => `import FileProvider
import Foundation
import UniformTypeIdentifiers

private let appGroupId = "${appGroup}"
private let seedIdentifier = NSFileProviderItemIdentifier(
  "NDQ0NDQ0NDQtNDQ0NC00NDQ0LTQ0NDQtNDQ0NDQ0NDQ0NDQ0"
)
private let seedFilename = "et-fp-seed.txt"
private let seedBody = Data("expo-targets file-provider seed\\nET FileProv\\n".utf8)

/// Modern File Provider principal (Replicated + Enumerating) — required on iOS 16+.
/// Do not \`@objc\`-rename: Info.plist uses \`$(PRODUCT_MODULE_NAME).FileProviderExtension\`.
final class FileProviderExtension: NSObject, NSFileProviderReplicatedExtension,
  NSFileProviderEnumerating
{
  private let domain: NSFileProviderDomain

  required init(domain: NSFileProviderDomain) {
    self.domain = domain
    super.init()
  }

  func invalidate() {}

  func item(
    for identifier: NSFileProviderItemIdentifier,
    request: NSFileProviderRequest,
    completionHandler: @escaping (NSFileProviderItem?, Error?) -> Void
  ) -> Progress {
    let progress = Progress(totalUnitCount: 1)
    completionHandler(FileProviderItem(identifier: identifier), nil)
    progress.completedUnitCount = 1
    return progress
  }

  func fetchContents(
    for itemIdentifier: NSFileProviderItemIdentifier,
    version requestedVersion: NSFileProviderItemVersion?,
    request: NSFileProviderRequest,
    completionHandler: @escaping (URL?, NSFileProviderItem?, Error?) -> Void
  ) -> Progress {
    let progress = Progress(totalUnitCount: 1)
    let item = FileProviderItem(identifier: itemIdentifier)
    let url = FileManager.default.temporaryDirectory
      .appendingPathComponent(item.filename)
    do {
      try seedBody.write(to: url, options: .atomic)
      Self.writeAppGroupMarker()
      completionHandler(url, item, nil)
    } catch {
      completionHandler(nil, nil, error)
    }
    progress.completedUnitCount = 1
    return progress
  }

  func createItem(
    basedOn itemTemplate: NSFileProviderItem,
    fields: NSFileProviderItemFields,
    contents url: URL?,
    options: NSFileProviderCreateItemOptions = [],
    request: NSFileProviderRequest,
    completionHandler: @escaping (NSFileProviderItem?, NSFileProviderItemFields, Bool, Error?) ->
      Void
  ) -> Progress {
    // Disk-import / remote create: echo a valid versioned item (do not
    // return unsupported — that aborts Replicated bring-up of root).
    let progress = Progress(totalUnitCount: 1)
    let created = FileProviderItem(identifier: itemTemplate.itemIdentifier)
    completionHandler(created, [], false, nil)
    progress.completedUnitCount = 1
    return progress
  }

  func modifyItem(
    _ item: NSFileProviderItem,
    baseVersion version: NSFileProviderItemVersion,
    changedFields: NSFileProviderItemFields,
    contents newContents: URL?,
    options: NSFileProviderModifyItemOptions = [],
    request: NSFileProviderRequest,
    completionHandler: @escaping (NSFileProviderItem?, NSFileProviderItemFields, Bool, Error?) ->
      Void
  ) -> Progress {
    let progress = Progress(totalUnitCount: 1)
    completionHandler(FileProviderItem(identifier: item.itemIdentifier), [], false, nil)
    progress.completedUnitCount = 1
    return progress
  }

  func deleteItem(
    identifier: NSFileProviderItemIdentifier,
    baseVersion version: NSFileProviderItemVersion,
    options: NSFileProviderDeleteItemOptions = [],
    request: NSFileProviderRequest,
    completionHandler: @escaping (Error?) -> Void
  ) -> Progress {
    let progress = Progress(totalUnitCount: 1)
    completionHandler(nil)
    progress.completedUnitCount = 1
    return progress
  }

  func enumerator(
    for containerItemIdentifier: NSFileProviderItemIdentifier,
    request: NSFileProviderRequest
  ) throws -> NSFileProviderEnumerator {
    FileProviderEnumerator(enumeratedItemIdentifier: containerItemIdentifier)
  }

  private static func writeAppGroupMarker() {
    let defaults = UserDefaults(suiteName: appGroupId)
    defaults?.set("ET FileProv", forKey: "fp:marker")
    defaults?.set(seedFilename, forKey: "fp:lastFile")
    defaults?.set(Date().timeIntervalSince1970, forKey: "fp:lastAt")
    defaults?.synchronize()
  }
}

final class FileProviderItem: NSObject, NSFileProviderItem {
  let itemIdentifier: NSFileProviderItemIdentifier
  let parentItemIdentifier: NSFileProviderItemIdentifier
  let filename: String
  let capabilities: NSFileProviderItemCapabilities
  let documentSize: NSNumber?
  let creationDate: Date?
  let contentModificationDate: Date?
  let itemVersion: NSFileProviderItemVersion
  let contentType: UTType
  let isDownloaded: Bool
  let isDownloading: Bool
  let isUploaded: Bool
  let isUploading: Bool

  init(identifier: NSFileProviderItemIdentifier) {
    itemIdentifier = identifier
    let now = Date()
    creationDate = now
    contentModificationDate = now
    // Replicated API requires itemVersion on every item
    // (__FILEPROVIDER_BAD_ITEM_MISSING_ITEMVERSION__).
    itemVersion = NSFileProviderItemVersion(
      contentVersion: Data("c1".utf8),
      metadataVersion: Data("m1".utf8)
    )
    isDownloaded = true
    isDownloading = false
    isUploaded = true
    isUploading = false
    if identifier == .rootContainer || identifier == .workingSet {
      parentItemIdentifier = .rootContainer
      filename = identifier == .workingSet ? "Working Set" : "ET FileProv"
      contentType = .folder
      capabilities = [.allowsReading, .allowsContentEnumerating]
      documentSize = nil
    } else if identifier == seedIdentifier {
      parentItemIdentifier = .rootContainer
      filename = seedFilename
      contentType = .plainText
      capabilities = [.allowsReading]
      documentSize = NSNumber(value: seedBody.count)
    } else {
      parentItemIdentifier = .rootContainer
      filename = identifier.rawValue.isEmpty ? "item" : identifier.rawValue
      contentType = .folder
      capabilities = [.allowsReading, .allowsContentEnumerating]
      documentSize = nil
    }
    super.init()
  }
}

final class FileProviderEnumerator: NSObject, NSFileProviderEnumerator {
  private let enumeratedItemIdentifier: NSFileProviderItemIdentifier

  init(enumeratedItemIdentifier: NSFileProviderItemIdentifier) {
    self.enumeratedItemIdentifier = enumeratedItemIdentifier
  }

  func invalidate() {}

  func enumerateItems(
    for observer: NSFileProviderEnumerationObserver,
    startingAt page: NSFileProviderPage
  ) {
    if enumeratedItemIdentifier == .rootContainer
      || enumeratedItemIdentifier == .workingSet
    {
      let defaults = UserDefaults(suiteName: appGroupId)
      defaults?.set("ET FileProv", forKey: "fp:marker")
      defaults?.set(seedFilename, forKey: "fp:lastFile")
      defaults?.set(Date().timeIntervalSince1970, forKey: "fp:lastAt")
      defaults?.synchronize()
      observer.didEnumerate([FileProviderItem(identifier: seedIdentifier)])
    } else {
      observer.didEnumerate([])
    }
    observer.finishEnumerating(upTo: nil)
  }

  func enumerateChanges(
    for observer: NSFileProviderChangeObserver,
    from syncAnchor: NSFileProviderSyncAnchor
  ) {
    observer.finishEnumeratingChanges(upTo: syncAnchor, moreComing: false)
  }

  func currentSyncAnchor(
    completionHandler: @escaping (NSFileProviderSyncAnchor?) -> Void
  ) {
    completionHandler(NSFileProviderSyncAnchor(Data([0])))
  }
}
`,
  },
  spotlight: {
    fileName: 'ImportExtension.swift',
    source: (appGroup) => `import CoreSpotlight
import Foundation
import UniformTypeIdentifiers

/// Spotlight import principal — attributes files of our custom UTI for search.
@objc(ImportExtension)
final class ImportExtension: CSImportExtension {
  override func update(
    _ attributes: CSSearchableItemAttributeSet,
    forFileAt contentURL: URL
  ) throws {
    let name = contentURL.deletingPathExtension().lastPathComponent
    attributes.displayName = "ET Spotlight Import"
    attributes.title = "ET Spotlight Import"
    attributes.contentDescription = "expo-targets spotlight importer: \\(name)"
    attributes.keywords = ["expo-targets", "ET Spotlight", name]

    let defaults = UserDefaults(suiteName: "${appGroup}")
    defaults?.set(contentURL.lastPathComponent, forKey: "spotlight:lastFile")
    defaults?.set("ET Spotlight Import", forKey: "spotlight:marker")
    defaults?.set(Date().timeIntervalSince1970, forKey: "spotlight:lastAt")
    defaults?.synchronize()
  }
}
`,
  },
  'bg-download': {
    fileName: 'BackgroundDownloadHandler.swift',
    source: (appGroup) => `import BackgroundAssets
import ExtensionFoundation
import Foundation

/// Background Assets downloader extension (self-hosted, unmanaged).
/// ExtensionKit entry point: \`@main\` struct, no NSExtensionPrincipalClass.
/// Return downloads for the host app's BAManifestURL manifest here.
@main
struct BackgroundDownloadHandler: BADownloaderExtension {
  private let appGroup = "${appGroup}"

  func downloads(
    for request: BAContentRequest,
    manifestURL: URL,
    extensionInfo: BAAppExtensionInfo
  ) -> Set<BADownload> {
    UserDefaults(suiteName: appGroup)?
      .set(Date().timeIntervalSince1970, forKey: "bgDownload:lastRequestAt")
    return []
  }

  func backgroundDownload(_ failedDownload: BADownload, failedWithError error: Error) {}

  func backgroundDownload(_ finishedDownload: BADownload, finishedWithFileURL fileURL: URL) {}

  func backgroundDownload(
    _ download: BADownload,
    didReceive challenge: URLAuthenticationChallenge
  ) async -> (URLSession.AuthChallengeDisposition, URLCredential?) {
    (.performDefaultHandling, nil)
  }
}
`,
  },
  'quicklook-thumbnail': {
    fileName: 'ThumbnailProvider.swift',
    source: (appGroup) => `import QuickLookThumbnailing
import UIKit

/// Quick Look thumbnail principal — Files browse of \`.etqlt\` should invoke this.
@objc(ThumbnailProvider)
class ThumbnailProvider: QLThumbnailProvider {
  override func provideThumbnail(
    for request: QLFileThumbnailRequest,
    _ handler: @escaping (QLThumbnailReply?, Error?) -> Void
  ) {
    let defaults = UserDefaults(suiteName: "${appGroup}")
    defaults?.set(request.fileURL.lastPathComponent, forKey: "qlThumb:lastFile")
    defaults?.set("ET QL Thumb", forKey: "qlThumb:marker")
    defaults?.set(Date().timeIntervalSince1970, forKey: "qlThumb:lastAt")
    defaults?.synchronize()

    let size = request.maximumSize
    handler(
      QLThumbnailReply(contextSize: size, currentContextDrawing: {
        UIColor.systemTeal.setFill()
        UIBezierPath(rect: CGRect(origin: .zero, size: size)).fill()

        let label = "ET QL Thumb" as NSString
        let attrs: [NSAttributedString.Key: Any] = [
          .font: UIFont.boldSystemFont(ofSize: max(10, min(size.width, size.height) * 0.14)),
          .foregroundColor: UIColor.white,
        ]
        let textSize = label.size(withAttributes: attrs)
        let origin = CGPoint(
          x: (size.width - textSize.width) / 2,
          y: (size.height - textSize.height) / 2
        )
        label.draw(at: origin, withAttributes: attrs)
        return true
      }),
      nil
    )
  }
}
`,
  },
  'location-push': {
    fileName: 'LocationPushService.swift',
    source: (appGroup) => `import CoreLocation
import Foundation

/// Location push service extension — records payload receipt in App Group.
@objc(LocationPushService)
class LocationPushService: NSObject, CLLocationPushServiceExtension {
  private let appGroup = "${appGroup}"

  func didReceiveLocationPushPayload(
    _ payload: [String: Any],
    completion: @escaping () -> Void
  ) {
    if let defaults = UserDefaults(suiteName: appGroup) {
      defaults.set(payload.count, forKey: "lastPushPayloadKeys")
      defaults.set(Date().timeIntervalSince1970, forKey: "lastPushAt")
    }
    completion()
  }

  func serviceExtensionWillTerminate() {}
}
`,
  },
  'credentials-provider': {
    fileName: 'CredentialProviderViewController.swift',
    source: (_appGroup) => `import AuthenticationServices
import UIKit

/// Credentials provider extension — ASCredentialProviderViewController principal.
@objc(CredentialProviderViewController)
class CredentialProviderViewController: ASCredentialProviderViewController {}
`,
  },
  'account-auth': {
    fileName: 'AccountAuthViewController.swift',
    source: (_appGroup) => `import AuthenticationServices
import UIKit

/// Account authentication modification UI extension principal.
@objc(AccountAuthViewController)
class AccountAuthViewController: ASAccountAuthenticationModificationViewController {}
`,
  },
  'device-activity-monitor': {
    fileName: 'DeviceActivityMonitorExtension.swift',
    source: (_appGroup) => `import DeviceActivity
import Foundation

/// DeviceActivity monitor extension principal.
@objc(DeviceActivityMonitorExtension)
class DeviceActivityMonitorExtension: DeviceActivityMonitor {}
`,
  },
  matter: {
    fileName: 'MatterSupportExtension.swift',
    source: (_appGroup) => `import Foundation
import UIKit

/// Minimal matter stub scaffolded by expo-targets.
@objc(MatterSupportExtension)
class MatterSupportExtension: NSObject {
  // Extension principal — replace with full Apple API conformance as needed.
}
`,
  },
  'content-blocker': {
    fileName: 'ContentBlockerRequestHandler.swift',
    source: (_appGroup) => `import Foundation

class ContentBlockerRequestHandler: NSObject, NSExtensionRequestHandling {
  func beginRequest(with context: NSExtensionContext) {
    let attachment = NSItemProvider(
      contentsOf: Bundle.main.url(forResource: "blockerList", withExtension: "json")
    )!
    let item = NSExtensionItem()
    item.attachments = [attachment]
    context.completeRequest(returningItems: [item], completionHandler: nil)
  }
}
`,
  },
  keyboard: {
    fileName: 'KeyboardViewController.swift',
    source: (_appGroup) => `import UIKit

/// Custom keyboard with a tappable key for agent-device typing proof.
@objc(KeyboardViewController)
class KeyboardViewController: UIInputViewController {
  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .secondarySystemBackground

    let stack = UIStackView()
    stack.axis = .horizontal
    stack.spacing = 8
    stack.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(stack)

    let key = UIButton(type: .system)
    key.setTitle("ET", for: .normal)
    key.titleLabel?.font = .systemFont(ofSize: 28, weight: .semibold)
    key.accessibilityIdentifier = "keyboard-key-et"
    key.accessibilityLabel = "ET"
    key.isAccessibilityElement = true
    key.backgroundColor = .systemBlue.withAlphaComponent(0.15)
    key.layer.cornerRadius = 10
    key.contentEdgeInsets = UIEdgeInsets(top: 20, left: 36, bottom: 20, right: 36)
    key.addTarget(self, action: #selector(insertEt), for: .touchUpInside)
    stack.addArrangedSubview(key)

    NSLayoutConstraint.activate([
      stack.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
      key.widthAnchor.constraint(greaterThanOrEqualToConstant: 120),
      key.heightAnchor.constraint(greaterThanOrEqualToConstant: 64),
    ])
  }

  @objc private func insertEt() {
    textDocumentProxy.insertText("ET")
  }
}
`,
  },
  'file-provider-ui': {
    fileName: 'DocumentActionViewController.swift',
    source: (_appGroup) => `import FileProviderUI
import UIKit

/// Minimal File Provider UI action extension — real FPUIActionExtensionViewController.
@objc(DocumentActionViewController)
class DocumentActionViewController: FPUIActionExtensionViewController {
  override func prepare(forAction actionIdentifier: String, itemIdentifiers: [NSFileProviderItemIdentifier]) {
    let label = UILabel()
    label.text = "ET FileProvUI"
    label.textAlignment = .center
    label.translatesAutoresizingMaskIntoConstraints = false
    label.accessibilityIdentifier = "file-provider-ui-marker"
    view.backgroundColor = .systemBackground
    view.addSubview(label)
    NSLayoutConstraint.activate([
      label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      label.centerYAnchor.constraint(equalTo: view.centerYAnchor),
    ])
  }

  override func prepare(forError error: Error) {
    prepare(forAction: "error", itemIdentifiers: [])
  }
}
`,
  },
  'broadcast-upload': {
    fileName: 'SampleHandler.swift',
    source: (_appGroup) => `import Foundation
import UIKit

/// Minimal broadcast-upload stub scaffolded by expo-targets.
@objc(SampleHandler)
class SampleHandler: NSObject {
  // Extension principal — replace with full Apple API conformance as needed.
}
`,
  },
  'broadcast-setup-ui': {
    fileName: 'BroadcastSetupViewController.swift',
    source: (_appGroup) => `import Foundation
import UIKit

/// Minimal broadcast-setup-ui stub scaffolded by expo-targets.
@objc(BroadcastSetupViewController)
class BroadcastSetupViewController: NSObject {
  // Extension principal — replace with full Apple API conformance as needed.
}
`,
  },
  'call-directory': {
    fileName: 'CallDirectoryHandler.swift',
    source: (appGroup) => `import CallKit
import Foundation

/// Call Directory extension — blocks demo numbers seeded by the host via App Group.
@objc(CallDirectoryHandler)
class CallDirectoryHandler: CXCallDirectoryProvider {
  private let appGroup = "${appGroup}"
  private let blockedKey = "blockedNumbers"

  override func beginRequest(with context: CXCallDirectoryExtensionContext) {
    context.delegate = self

    let numbers = loadBlockedNumbers()
    for number in numbers.sorted() {
      context.addBlockingEntry(withNextSequentialPhoneNumber: number)
    }

    context.completeRequest()
  }

  private func loadBlockedNumbers() -> [CXCallDirectoryPhoneNumber] {
    if let stored = UserDefaults(suiteName: appGroup)?
      .array(forKey: blockedKey) as? [Int64],
      !stored.isEmpty
    {
      return stored.map { CXCallDirectoryPhoneNumber($0) }
    }
    // Journey default when host has not seeded yet.
    return [5555551234]
  }
}

extension CallDirectoryHandler: CXCallDirectoryExtensionContextDelegate {
  func requestFailed(
    for extensionContext: CXCallDirectoryExtensionContext,
    withError error: Error
  ) {
    extensionContext.cancelRequest(withError: error)
  }
}
`,
  },
  'message-filter': {
    fileName: 'MessageFilterExtension.swift',
    source: (appGroup) => `import Foundation
import IdentityLookup

/// Real IdentityLookup message filter — filters probe SMS and records App Group markers.
@objc(MessageFilterExtension)
final class MessageFilterExtension: ILMessageFilterExtension {}

extension MessageFilterExtension: ILMessageFilterQueryHandling {
  func handle(
    _ queryRequest: ILMessageFilterQueryRequest,
    context: ILMessageFilterExtensionContext,
    completion: @escaping (ILMessageFilterQueryResponse) -> Void
  ) {
    let response = ILMessageFilterQueryResponse()
    let body = (queryRequest.messageBody ?? "").lowercased()
    let sender = (queryRequest.sender ?? "").lowercased()
    let isProbe =
      body.contains("expo-targets") || body.contains("et filter")
      || sender.contains("555")

    // Filter probe traffic so SMS Filtering enablement has an observable effect.
    response.action = isProbe ? .filter : .none

    let defaults = UserDefaults(
      suiteName: "${appGroup}"
    )
    defaults?.set(queryRequest.messageBody ?? "", forKey: "msgFilter:lastBody")
    defaults?.set(queryRequest.sender ?? "", forKey: "msgFilter:lastSender")
    defaults?.set(
      isProbe ? "filter" : "none",
      forKey: "msgFilter:lastAction"
    )
    defaults?.set(Date().timeIntervalSince1970, forKey: "msgFilter:lastAt")
    defaults?.synchronize()

    completion(response)
  }
}
`,
  },
  'unwanted-communication': {
    fileName: 'ClassificationViewController.swift',
    source: (appGroup) => `import IdentityLookup
import IdentityLookupUI
import UIKit

/// Unwanted Communication Reporting principal — Settings Phone → SMS/Call Reporting.
@objc(ClassificationViewController)
class ClassificationViewController: ILClassificationUIExtensionViewController {
  private let markerLabel = UILabel()
  private let appGroup = "${appGroup}"

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground

    markerLabel.text = "ET Unwanted"
    markerLabel.accessibilityIdentifier = "uc-classification-marker"
    markerLabel.accessibilityLabel = "ET Unwanted"
    markerLabel.textAlignment = .center
    markerLabel.font = .preferredFont(forTextStyle: .title2)
    markerLabel.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(markerLabel)

    NSLayoutConstraint.activate([
      markerLabel.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      markerLabel.centerYAnchor.constraint(equalTo: view.centerYAnchor),
      markerLabel.leadingAnchor.constraint(
        greaterThanOrEqualTo: view.leadingAnchor,
        constant: 16
      ),
      markerLabel.trailingAnchor.constraint(
        lessThanOrEqualTo: view.trailingAnchor,
        constant: -16
      ),
    ])
  }

  override func prepare(for request: ILClassificationRequest) {
    let defaults = UserDefaults(suiteName: appGroup)
    defaults?.set("ET Unwanted", forKey: "uc:marker")
    defaults?.set(String(describing: type(of: request)), forKey: "uc:lastRequest")
    defaults?.set(Date().timeIntervalSince1970, forKey: "uc:lastAt")
    defaults?.synchronize()
    extensionContext.isReadyForClassificationResponse = true
  }

  override func classificationResponse(
    for request: ILClassificationRequest
  ) -> ILClassificationResponse {
    ILClassificationResponse(action: .reportJunk)
  }
}
`,
  },
  'network-packet-tunnel': {
    fileName: 'PacketTunnelProvider.swift',
    source: (_appGroup) => `import NetworkExtension

/// Minimal packet tunnel — real NEPacketTunnelProvider subclass.
/// Full VPN requires Network Extension entitlement (os-limit in agent-device).
@objc(PacketTunnelProvider)
class PacketTunnelProvider: NEPacketTunnelProvider {
  override func startTunnel(
    options: [String: NSObject]?,
    completionHandler: @escaping (Error?) -> Void
  ) {
    completionHandler(
      NSError(
        domain: "ETNETunnel",
        code: 1,
        userInfo: [
          NSLocalizedDescriptionKey:
            "expo-targets: Network Extension entitlement required",
        ]
      )
    )
  }

  override func stopTunnel(
    with reason: NEProviderStopReason,
    completionHandler: @escaping () -> Void
  ) {
    completionHandler()
  }
}
`,
  },
  'network-app-proxy': {
    fileName: 'AppProxyProvider.swift',
    source: (_appGroup) => `import NetworkExtension

/// Minimal app proxy — real NEAppProxyProvider subclass.
@objc(AppProxyProvider)
class AppProxyProvider: NEAppProxyProvider {
  override func startProxy(
    options: [String: Any]?,
    completionHandler: @escaping (Error?) -> Void
  ) {
    completionHandler(
      NSError(
        domain: "ETNEProxy",
        code: 1,
        userInfo: [
          NSLocalizedDescriptionKey:
            "expo-targets: Network Extension entitlement required",
        ]
      )
    )
  }

  override func stopProxy(with reason: NEProviderStopReason, completionHandler: @escaping () -> Void) {
    completionHandler()
  }

  override func handleNewFlow(_ flow: NEAppProxyFlow) -> Bool {
    false
  }
}
`,
  },
  'network-dns-proxy': {
    fileName: 'DNSProxyProvider.swift',
    source: (_appGroup) => `import NetworkExtension

/// Minimal DNS proxy — real NEDNSProxyProvider subclass.
@objc(DNSProxyProvider)
class DNSProxyProvider: NEDNSProxyProvider {
  override func startProxy(
    options: [String: Any]?,
    completionHandler: @escaping (Error?) -> Void
  ) {
    completionHandler(
      NSError(
        domain: "ETNEDNS",
        code: 1,
        userInfo: [
          NSLocalizedDescriptionKey:
            "expo-targets: Network Extension entitlement required",
        ]
      )
    )
  }

  override func stopProxy(
    with reason: NEProviderStopReason,
    completionHandler: @escaping () -> Void
  ) {
    completionHandler()
  }

  override func handleNewFlow(_ flow: NEAppProxyFlow) -> Bool {
    false
  }
}
`,
  },
  'network-filter-data': {
    fileName: 'FilterDataProvider.swift',
    source: (_appGroup) => `import NetworkExtension

/// Minimal filter data provider — real NEFilterDataProvider subclass.
@objc(FilterDataProvider)
class FilterDataProvider: NEFilterDataProvider {
  override func startFilter(completionHandler: @escaping (Error?) -> Void) {
    completionHandler(
      NSError(
        domain: "ETNEFilter",
        code: 1,
        userInfo: [
          NSLocalizedDescriptionKey:
            "expo-targets: Network Extension entitlement required",
        ]
      )
    )
  }

  override func stopFilter(
    with reason: NEProviderStopReason,
    completionHandler: @escaping () -> Void
  ) {
    completionHandler()
  }
}
`,
  },
  'shield-action': {
    fileName: 'ShieldActionExtension.swift',
    source: (_appGroup) => `import Foundation
import ManagedSettings

/// Shield action extension — responds to shield button taps.
@objc(ShieldActionExtension)
class ShieldActionExtension: ShieldActionDelegate {
  override func handle(
    action: ShieldAction,
    for application: ApplicationToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    completionHandler(.close)
  }

  override func handle(
    action: ShieldAction,
    for webDomain: WebDomainToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    completionHandler(.close)
  }

  override func handle(
    action: ShieldAction,
    for category: ActivityCategoryToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    completionHandler(.close)
  }
}
`,
  },
  'shield-config': {
    fileName: 'ShieldConfigurationExtension.swift',
    source: (_appGroup) => `import ManagedSettings
import ManagedSettingsUI
import UIKit

/// Shield configuration extension — supplies shield UI metadata.
@objc(ShieldConfigurationExtension)
class ShieldConfigurationExtension: ShieldConfigurationDataSource {
  override func configuration(shielding application: Application) -> ShieldConfiguration {
    ShieldConfiguration()
  }
}
`,
  },
  'classkit-context': {
    fileName: 'ClassKitContextProvider.swift',
    source: (_appGroup) => `import Foundation
import UIKit

/// Minimal classkit-context stub scaffolded by expo-targets.
@objc(ClassKitContextProvider)
class ClassKitContextProvider: NSObject {
  // Extension principal — replace with full Apple API conformance as needed.
}
`,
  },
  'authentication-services': {
    fileName: 'AuthenticationServicesHandler.swift',
    source: (_appGroup) => `import AuthenticationServices
import Foundation

/// App SSO identity-provider extension — authorization request handler principal.
@objc(AuthenticationServicesHandler)
class AuthenticationServicesHandler: NSObject,
  ASAuthorizationProviderExtensionAuthorizationRequestHandler
{
  func beginAuthorization(
    with request: ASAuthorizationProviderExtensionAuthorizationRequest
  ) {
    // Let the request through until the identity provider flow is wired up.
    request.doNotHandle()
  }

  func cancelAuthorization(
    with request: ASAuthorizationProviderExtensionAuthorizationRequest
  ) {}
}
`,
  },
  'spotlight-delegate': {
    fileName: 'SpotlightDelegate.swift',
    source: (_appGroup) => `import Foundation
import UIKit

/// Minimal spotlight-delegate stub scaffolded by expo-targets.
@objc(SpotlightDelegate)
class SpotlightDelegate: NSObject {
  // Extension principal — replace with full Apple API conformance as needed.
}
`,
  },
  'quicklook-preview': {
    fileName: 'PreviewViewController.swift',
    source: (appGroup) => `import QuickLook
import UIKit

/// Quick Look preview principal — proves Files → Quick Look opens our extension UI.
@objc(PreviewViewController)
class PreviewViewController: UIViewController, QLPreviewingController {
  private let markerLabel = UILabel()

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground

    markerLabel.text = "ET QL Preview"
    markerLabel.accessibilityIdentifier = "ql-preview-marker"
    markerLabel.accessibilityLabel = "ET QL Preview"
    markerLabel.textAlignment = .center
    markerLabel.font = .preferredFont(forTextStyle: .title2)
    markerLabel.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(markerLabel)

    NSLayoutConstraint.activate([
      markerLabel.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      markerLabel.centerYAnchor.constraint(equalTo: view.centerYAnchor),
      markerLabel.leadingAnchor.constraint(
        greaterThanOrEqualTo: view.leadingAnchor,
        constant: 16
      ),
      markerLabel.trailingAnchor.constraint(
        lessThanOrEqualTo: view.trailingAnchor,
        constant: -16
      ),
    ])
  }

  func preparePreviewOfFile(
    at url: URL,
    completionHandler handler: @escaping (Error?) -> Void
  ) {
    let defaults = UserDefaults(suiteName: "${appGroup}")
    defaults?.set(url.lastPathComponent, forKey: "qlPreview:lastFile")
    defaults?.set("ET QL Preview", forKey: "qlPreview:marker")
    defaults?.set(Date().timeIntervalSince1970, forKey: "qlPreview:lastAt")
    defaults?.synchronize()
    handler(nil)
  }
}
`,
  },
  'print-service': {
    fileName: 'PrinterExtension.swift',
    source: (_appGroup) => `import Foundation
import UIKit

/// Minimal print-service stub scaffolded by expo-targets.
@objc(PrinterExtension)
class PrinterExtension: NSObject {
  // Extension principal — replace with full Apple API conformance as needed.
}
`,
  },
  'smart-card': {
    fileName: 'Token.swift',
    source: (_appGroup) => `import Foundation
import UIKit

/// Minimal smart-card stub scaffolded by expo-targets.
@objc(Token)
class Token: NSObject {
  // Extension principal — replace with full Apple API conformance as needed.
}
`,
  },
  'virtual-conference': {
    fileName: 'VirtualConferenceProvider.swift',
    source: (_appGroup) => `import Foundation
import UIKit

/// Minimal virtual-conference stub scaffolded by expo-targets.
@objc(VirtualConferenceProvider)
class VirtualConferenceProvider: NSObject {
  // Extension principal — replace with full Apple API conformance as needed.
}
`,
  },
};
