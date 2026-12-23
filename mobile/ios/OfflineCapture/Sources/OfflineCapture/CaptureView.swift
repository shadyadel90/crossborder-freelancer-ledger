#if canImport(SwiftUI) && canImport(PhotosUI)
import Observation
import PhotosUI
import SwiftUI

@MainActor
@Observable
public final class CaptureModel {
    public private(set) var waiting = 0
    public private(set) var message: LocalizedStringResource?
    private let store: any OutboxStore
    private let syncer: OutboxSyncer

    public init(store: any OutboxStore, uploader: any DocumentUploader) {
        self.store = store
        self.syncer = OutboxSyncer(store: store, uploader: uploader)
    }

    public func keep(_ bytes: Data, fileName: String) async {
        do {
            try await store.save(OutboxItem(fileName: fileName, bytes: bytes, capturedAt: Date()))
            waiting = try await store.count()
            message = "Saved on this phone. It will be sent when you are online."
        } catch {
            message = "This photo could not be saved. Try again."
        }
    }

    public func sync() async {
        do {
            let report = try await syncer.sync()
            waiting = report.waiting
            message = report.refused.isEmpty ? nil : "One file was refused. Send a photo, PDF or CSV."
        } catch {
            message = "Still offline. Your receipts are kept here."
        }
    }
}

public struct CaptureView: View {
    @State private var model: CaptureModel
    @State private var picked: PhotosPickerItem?

    public init(model: CaptureModel) {
        _model = State(initialValue: model)
    }

    public var body: some View {
        NavigationStack {
            Form {
                Section {
                    PhotosPicker("Choose a receipt photo", selection: $picked, matching: .images)
                    LabeledContent("Waiting to be sent", value: model.waiting, format: .number)
                    Button("Send now") { Task { await model.sync() } }
                        .disabled(model.waiting == 0)
                }
                if let message = model.message {
                    Section { Text(message) }
                }
                Section {
                    Text(verbatim: "Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.")
                        .font(.footnote)
                }
            }
            .navigationTitle("Receipts")
        }
        .task(id: picked) {
            guard let picked, let bytes = try? await picked.loadTransferable(type: Data.self) else { return }
            await model.keep(bytes, fileName: Self.fileName(for: bytes))
        }
    }

    /// The server compares name and content, so the name has to follow the bytes.
    static func fileName(for bytes: Data) -> String {
        bytes.starts(with: [0x89, 0x50, 0x4E, 0x47]) ? "receipt.png" : "receipt.jpg"
    }
}
#endif
