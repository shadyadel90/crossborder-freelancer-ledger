#if canImport(SwiftUI) && canImport(UIKit)
import AVFoundation
import LedgerCore
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// Pages: taking them, the ones that still wait on this phone, and the ones on the server.
struct DocumentsView: View {
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            if workspace.canChange {
                CapturePart()
                QueuePart()
            }
            PartTitle(t(.docsServer))
            DocumentList()
        }
        .navigationTitle(t(.docsTitle))
        .navigationBarTitleDisplayMode(.inline)
        .refreshable {
            if workspace.canChange { await workspace.capture.send(everything: true) }
            await workspace.documents.load()
        }
        .task { await workspace.documents.load() }
    }
}

/// Every way in works with no connection: the page is written to the phone first and sent after.
private struct CapturePart: View {
    @State private var showsCamera = false
    @State private var showsPhotos = false
    @State private var showsFiles = false
    @State private var picked: [PhotosPickerItem] = []
    @State private var isKeeping = false
    @State private var problem: Message? = nil
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(t(.docsSub)).foregroundStyle(Palette.soft)
            Button { openCamera() } label: { Label(t(.docsCamera), systemImage: "camera") }.buttonStyle(MainButton())
            Button { showsPhotos = true } label: { Label(t(.docsLibrary), systemImage: "photo") }.buttonStyle(QuietButton())
            Button { showsFiles = true } label: { Label(t(.docsFiles), systemImage: "folder") }.buttonStyle(QuietButton())
            if isKeeping { ProgressView(t(.docsKeeping)) }
            if let problem { ProblemText(t(problem)) }
        }
        .padding(.vertical, 8)
        .fullScreenCover(isPresented: $showsCamera) {
            CameraPicker { image in
                showsCamera = false
                if let image { Task { await keep([.photo(image)]) } }
            }
            .ignoresSafeArea()
        }
        // The photo as it was taken. A converted copy could differ each time, and then so would its key.
        .photosPicker(isPresented: $showsPhotos, selection: $picked, maxSelectionCount: 10, matching: .images, preferredItemEncoding: .current)
        .onChange(of: picked) { _, chosen in
            guard !chosen.isEmpty else { return }
            picked = []
            Task {
                var pages: [NewPage] = []
                for item in chosen { pages.append(.bytes((try? await item.loadTransferable(type: Data.self)) ?? Data())) }
                await keep(pages)
            }
        }
        .fileImporter(isPresented: $showsFiles, allowedContentTypes: [.pdf, .png, .jpeg, .commaSeparatedText], allowsMultipleSelection: true) { result in
            switch result {
            case .success(let files): Task { await keep(files.map { .file($0) }) }
            case .failure: problem = .docsNotopened
            }
        }
        NavigationLink(value: Route.byHand) { Label(t(.docsByhand), systemImage: "square.and.pencil") }.frame(minHeight: targetSize)
    }

    private func openCamera() {
        let access = AVCaptureDevice.authorizationStatus(for: .video)
        guard CameraPicker.isAvailable, access != .denied, access != .restricted else { return problem = .docsNocamera }
        problem = nil
        showsCamera = true
    }

    private func keep(_ pages: [NewPage]) async {
        isKeeping = true
        problem = nil
        for page in pages {
            // Off the main thread, because turning a photo into a JPEG takes a moment.
            switch await Task.detached(operation: { page.ready() }).value {
            case .success(let file):
                if await !workspace.capture.keep(file.bytes, fileName: file.name) { problem = .docsNotsaved }
            case .failure(let refusal):
                problem = refusal.reason
            }
        }
        isKeeping = false
        await workspace.capture.send(everything: false)
    }
}

/// The pages that are on this phone and nowhere else.
private struct QueuePart: View {
    @State private var asksAbout: OutboxItem? = nil
    @State private var isAsking = false
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        let capture = workspace.capture
        if !capture.items.isEmpty {
            VStack(alignment: .leading, spacing: 2) {
                PartTitle(t(.docsPhone))
                Text(t(.docsPhoneNote)).font(.footnote).foregroundStyle(Palette.soft)
            }
            ForEach(capture.items) { item in
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: Isolate.natural(item.fileName))
                    Text(t.time(item.capturedAt)).font(.footnote).foregroundStyle(Palette.soft)
                    if let code = item.refusal {
                        ProblemText(Problem.refused(code: code, retryAfter: nil).text(t))
                    } else if capture.sendingKey == item.key {
                        ProgressView(t(.queueSending))
                    } else {
                        Label(t(.queueWaiting), systemImage: "clock").foregroundStyle(Palette.soft)
                    }
                    Button(t(.queueRemove)) { (asksAbout, isAsking) = (item, true) }.buttonStyle(QuietButton(color: Palette.stop))
                }
                .padding(.vertical, 4)
            }
            TaskButton(t(.queueSend)) { await capture.send(everything: true) }
                .buttonStyle(QuietButton())
                .confirmationDialog(t(.queueRemoveAsk), isPresented: $isAsking, titleVisibility: .visible, presenting: asksAbout) { item in
                    Button(t(.queueRemove), role: .destructive) { Task { await capture.remove(item.key) } }
                    Button(t(.ledgerCancel), role: .cancel) {}
                }
        }
    }
}

private struct DocumentList: View {
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        let documents = workspace.documents
        Paged(loader: documents, empty: t(workspace.canChange ? .docsEmpty : .docsEmptyViewer)) { page in
            NavigationLink(value: Route.page(page.documentId)) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: Isolate.natural(page.fileName))
                    Text(verbatim: "\(t(kindOfPage(mediaType: page.mediaType)))\(t.comma)\(t.date(page.uploadedAt))").font(.footnote).foregroundStyle(Palette.soft)
                    StateLabel(page: page)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}

private struct StateLabel: View {
    let page: DocumentSummary
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Label(t(page.state.name), systemImage: symbol)
                .foregroundStyle(color)
                .fontWeight(page.state == .locked ? .semibold : .regular)
            if let lines = page.lines, lines > 0 {
                Text(t(.docsCount, ["done": String(page.done ?? 0), "all": String(lines)])).foregroundStyle(Palette.soft)
            }
        }
        .font(.footnote)
    }

    private var symbol: String {
        switch page.state {
        case .unread: "doc"
        case .unreadable: "exclamationmark.triangle"
        case .waiting: "circle"
        case .locked: "checkmark"
        }
    }

    private var color: Color {
        switch page.state {
        case .unread: Palette.soft
        case .unreadable: Palette.stop
        case .waiting: Palette.carbon
        case .locked: Palette.ink
        }
    }
}

/// Rows of a long list with the four things that can happen to it.
struct Paged<Item: Identifiable & Sendable, Row: View>: View where Item.ID: Sendable {
    let loader: PagedLoader<Item>
    let empty: String
    @ViewBuilder let row: (Item) -> Row
    @Environment(\.wording) private var t

    var body: some View {
        if let items = loader.items {
            if let problem = loader.problem {
                StaleRow(problem: problem) { await loader.load() }
            }
            if items.isEmpty { Text(empty).foregroundStyle(Palette.soft).padding(.vertical, 8) }
            ForEach(items) { row($0) }
            if loader.hasMore {
                TaskButton(t(.commonMore)) { await loader.loadMore() }.buttonStyle(QuietButton())
            }
        } else if let problem = loader.problem {
            ProblemRow(problem: problem) { await loader.load() }
        } else {
            LoadingRow()
        }
    }
}
#endif
