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
            Title(t(.docsTitle))
            if workspace.canChange {
                CapturePart()
                QueuePart()
            }
            DocumentList()
        } foot: { if workspace.canChange { CaptureButton() } }
        .plainBar(t(.docsTitle))
        .refreshable {
            if workspace.canChange { await workspace.capture.send(everything: true) }
            await workspace.documents.load()
        }
        .task { await workspace.documents.load() }
    }
}

/// Every way in works with no connection: the page is written to the phone first and sent after.
@MainActor private func keep(_ pages: [NewPage], in workspace: Workspace) async -> Message? {
    var problem: Message? = nil
    for page in pages {
        // Off the main thread, because turning a photo into a JPEG takes a moment.
        switch await Task.detached(operation: { page.ready() }).value {
        case .success(let file):
            if await !workspace.capture.keep(file.bytes, fileName: file.name) { problem = .docsNotsaved }
        case .failure(let refusal):
            problem = refusal.reason
        }
    }
    return problem
}

/// The main button of two screens: photograph a statement.
struct CaptureButton: View {
    @State private var showsCamera = false
    @State private var isKeeping = false
    @State private var problem: Message? = nil
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        VStack(spacing: 8) {
            if isKeeping { ProgressView(t(.docsKeeping)).font(.note) }
            if let problem { ProblemText(t(problem)) }
            Button(t(.docsAdd)) { openCamera() }.buttonStyle(MainButton()).accessibilityIdentifier("photograph")
        }
        .fullScreenCover(isPresented: $showsCamera) {
            CameraPicker { image in
                showsCamera = false
                guard let image else { return }
                Task {
                    isKeeping = true
                    problem = await keep([.photo(image)], in: workspace)
                    isKeeping = false
                    await workspace.capture.send(everything: false)
                }
            }
            .ignoresSafeArea()
        }
    }

    private func openCamera() {
        let access = AVCaptureDevice.authorizationStatus(for: .video)
        guard CameraPicker.isAvailable, access != .denied, access != .restricted else { return problem = .docsNocamera }
        problem = nil
        showsCamera = true
    }
}

/// The other ways to add a page.
private struct CapturePart: View {
    @State private var showsPhotos = false
    @State private var showsFiles = false
    @State private var picked: [PhotosPickerItem] = []
    @State private var isKeeping = false
    @State private var problem: Message? = nil
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Card {
                Button(t(.docsLibrary)) { showsPhotos = true }.buttonStyle(RowButton())
                Rule()
                Button(t(.docsFiles)) { showsFiles = true }.buttonStyle(RowButton())
                Rule()
                Go(t(.docsByhand), value: Route.byHand).accessibilityIdentifier("byHand")
            }
            if isKeeping { ProgressView(t(.docsKeeping)).font(.note) }
            if let problem { ProblemText(t(problem)) }
        }
        // The photo as it was taken. A converted copy could differ each time, and then so would its key.
        .photosPicker(isPresented: $showsPhotos, selection: $picked, maxSelectionCount: 10, matching: .images, preferredItemEncoding: .current)
        .onChange(of: picked) { _, chosen in
            guard !chosen.isEmpty else { return }
            picked = []
            Task {
                var pages: [NewPage] = []
                for item in chosen { pages.append(.bytes((try? await item.loadTransferable(type: Data.self)) ?? Data())) }
                await take(pages)
            }
        }
        .fileImporter(isPresented: $showsFiles, allowedContentTypes: [.pdf, .png, .jpeg, .commaSeparatedText], allowsMultipleSelection: true) { result in
            switch result {
            case .success(let files): Task { await take(files.map { .file($0) }) }
            case .failure: problem = .docsNotopened
            }
        }
    }

    private func take(_ pages: [NewPage]) async {
        isKeeping = true
        problem = await keep(pages, in: workspace)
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
            VStack(alignment: .leading, spacing: 8) {
                PartTitle(t(.docsPhone))
                Card {
                    ForEach(Array(capture.items.enumerated()), id: \.element.id) { index, item in
                        if index > 0 { Rule() }
                        VStack(alignment: .leading, spacing: 4) {
                            Text(verbatim: Isolate.natural(item.fileName)).font(.row)
                            Text(t.time(item.capturedAt)).font(.note).foregroundStyle(Palette.soft)
                            if let code = item.refusal {
                                ProblemText(Problem.refused(code: code, retryAfter: nil).text(t))
                            } else if capture.sendingKey == item.key {
                                ProgressView(t(.queueSending)).font(.note)
                            } else {
                                Label(t(.queueWaiting), systemImage: "clock").font(.note).foregroundStyle(Palette.soft)
                            }
                            Button(t(.queueRemove)) { (asksAbout, isAsking) = (item, true) }.buttonStyle(QuietButton(color: Palette.warn))
                        }
                        .padding(20)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                Text(t(.docsPhoneNote)).font(.note).foregroundStyle(Palette.soft)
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
        Paged(loader: documents, empty: t(workspace.canChange ? .docsEmpty : .docsEmptyViewer)) { pages in
            VStack(alignment: .leading, spacing: 8) {
                PartTitle(t(.docsServer))
                Rows(items: pages) { page in
                    Go(value: Route.page(page.documentId)) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(verbatim: Isolate.natural(page.fileName)).font(.row)
                            Text(verbatim: "\(t(kindOfPage(mediaType: page.mediaType)))\(t.comma)\(t.date(page.uploadedAt))").font(.note).foregroundStyle(Palette.soft)
                            StateLabel(page: page)
                        }
                        .accessibilityElement(children: .combine)
                    }
                    .accessibilityIdentifier("page")
                }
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
            if let lines = page.lines, lines > 0 {
                Text(t(.docsCount, ["done": String(page.done ?? 0), "all": String(lines)])).foregroundStyle(Palette.soft)
            }
        }
        .font(.note)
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
        case .unreadable: Palette.warn
        case .waiting: Palette.carbon
        case .locked: Palette.ink
        }
    }
}

/// Rows of a long list with the four things that can happen to it.
struct Paged<Item: Identifiable & Sendable, Content: View>: View where Item.ID: Sendable {
    let loader: PagedLoader<Item>
    let empty: String
    @ViewBuilder let list: ([Item]) -> Content
    @Environment(\.wording) private var t

    var body: some View {
        if let items = loader.items {
            if let problem = loader.problem {
                StaleRow(problem: problem) { await loader.load() }
            }
            if items.isEmpty { Text(empty).font(.row) } else { list(items) }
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
