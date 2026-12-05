import BackgroundAssets
import ExtensionFoundation
import Foundation

/// Background Assets downloader extension (self-hosted, unmanaged).
/// ExtensionKit entry point: `@main` struct, no NSExtensionPrincipalClass.
/// Return downloads for the host app's BAManifestURL manifest here.
@main
struct BackgroundDownloadHandler: BADownloaderExtension {
  private let appGroup = "group.com.expotargets.example.bg-download"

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
