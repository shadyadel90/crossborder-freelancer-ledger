// swift-tools-version: 6.0
import PackageDescription

// Not compiled: no Swift toolchain was available where this was written. See README.md.
let package = Package(
    name: "OfflineCapture",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "OfflineCapture", targets: ["OfflineCapture"])],
    targets: [
        .target(name: "OfflineCapture", swiftSettings: [.swiftLanguageMode(.v6)]),
        .testTarget(name: "OfflineCaptureTests", dependencies: ["OfflineCapture"]),
    ]
)
