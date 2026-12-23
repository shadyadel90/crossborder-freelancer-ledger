#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import SwiftUI
import UIKit

/// Something a person chose, before it is a file that the server takes.
enum NewPage: Sendable {
    case photo(UIImage)
    case bytes(Data)
    case file(URL)

    struct Ready: Sendable {
        let bytes: Data
        let name: String
    }

    struct Refused: Error {
        let reason: Message
    }

    nonisolated func ready() -> Result<Ready, Refused> {
        switch self {
        case .photo(let image): Self.photo(image)
        case .bytes(let bytes): Self.library(bytes)
        case .file(let url): Self.file(url)
        }
    }

    /// A JPEG or PNG goes as it is, so the same photo chosen twice has the same key and arrives once.
    /// The server takes no HEIC, so that becomes a JPEG.
    private static func library(_ bytes: Data) -> Result<Ready, Refused> {
        if let kind = FileKind(bytes), kind != .pdf, bytes.count <= uploadLimit {
            return .success(Ready(bytes: bytes, name: FileKind.name(for: bytes)))
        }
        guard let image = UIImage(data: bytes) else { return .failure(Refused(reason: .docsNotopened)) }
        return photo(image)
    }

    private static func photo(_ image: UIImage) -> Result<Ready, Refused> {
        // Small print has to stay readable, so quality goes down only when the file is too large.
        for quality in [0.85, 0.6, 0.4] {
            if let bytes = image.jpegData(compressionQuality: quality), bytes.count <= uploadLimit {
                return .success(Ready(bytes: bytes, name: FileKind.name(for: bytes)))
            }
        }
        return .failure(Refused(reason: .errTooLarge))
    }

    /// A file keeps its name, and the server compares that name with the content.
    private static func file(_ url: URL) -> Result<Ready, Refused> {
        let isOpened = url.startAccessingSecurityScopedResource()
        defer { if isOpened { url.stopAccessingSecurityScopedResource() } }
        if let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > uploadLimit {
            return .failure(Refused(reason: .errTooLarge))
        }
        guard let bytes = try? Data(contentsOf: url) else { return .failure(Refused(reason: .docsNotopened)) }
        return .success(Ready(bytes: bytes, name: url.lastPathComponent))
    }
}

/// The system camera. It gives back the picture without a place or a time in it.
struct CameraPicker: UIViewControllerRepresentable {
    static var isAvailable: Bool { UIImagePickerController.isSourceTypeAvailable(.camera) }

    let done: @MainActor (UIImage?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(done: done) }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ picker: UIImagePickerController, context: Context) {}

    @MainActor
    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        private let done: @MainActor (UIImage?) -> Void

        init(done: @escaping @MainActor (UIImage?) -> Void) { self.done = done }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            done(info[.originalImage] as? UIImage)
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { done(nil) }
    }
}
#endif
