// swift-tools-version: 5.9
import PackageDescription

// Local Swift package linked into hello-widget through ios.swiftPackages.
let package = Package(
    name: "HelloKit",
    platforms: [.iOS(.v16)],
    products: [.library(name: "HelloKit", targets: ["HelloKit"])],
    targets: [.target(name: "HelloKit")]
)
