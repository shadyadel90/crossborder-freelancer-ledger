// swift-tools-version: 6.0
import PackageDescription

// The phone uses Apple's CryptoKit and needs nothing from outside. Linux, where the checks run,
// has no CryptoKit, so apple/swift-crypto stands in for it there and nowhere else.
#if os(Linux)
let packages: [Package.Dependency] = [.package(url: "https://github.com/apple/swift-crypto.git", "3.0.0"..<"4.0.0")]
let hashing: [Target.Dependency] = [.product(name: "Crypto", package: "swift-crypto")]
#else
let packages: [Package.Dependency] = []
let hashing: [Target.Dependency] = []
#endif

let package = Package(
    name: "Ledger",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "LedgerCore", targets: ["LedgerCore"]),
        .library(name: "LedgerUI", targets: ["LedgerUI"]),
    ],
    dependencies: packages,
    targets: [
        .target(name: "LedgerCore", dependencies: hashing),
        // Every file in it is inside `#if canImport(SwiftUI) && canImport(UIKit)`, so it is empty
        // except when it is built for a phone.
        .target(name: "LedgerUI", dependencies: ["LedgerCore"], resources: [.process("Resources")]),
        .testTarget(name: "LedgerCoreTests", dependencies: ["LedgerCore"], resources: [.copy("Fixtures")]),
    ],
    swiftLanguageModes: [.v6]
)
