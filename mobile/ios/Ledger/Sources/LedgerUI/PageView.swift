#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import SwiftUI
import UIKit

/// One page: what it looks like, what was copied from it, and how it was read.
struct PageView: View {
    let id: String
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace
    @State private var store: PageStore? = nil

    var body: some View {
        Paper {
            if let store {
                Loaded(loader: store.detail) { detail in
                    Text(verbatim: Isolate.natural(detail.fileName)).font(.head).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
                    LinesPart(store: store, detail: detail)
                    if detail.deleted {
                        ProblemText(t(.docsDeleted))
                    } else {
                        PicturePart(store: store, detail: detail)
                    }
                    if let reading = detail.reading { TracePart(reading: reading) }
                }
            } else {
                LoadingRow()
            }
        } foot: { if let store, let detail = store.detail.value { ReadPart(store: store, detail: detail) } }
        .plainBar(t(.docsPaper)) // the way back is read out by this name, and a file name is not one
        .refreshable { await store?.load() }
        .task {
            let page = store ?? workspace.page(id)
            store = page
            await page.load()
        }
    }
}

private struct PicturePart: View {
    let store: PageStore
    let detail: DocumentDetail
    @State private var isLarge = false
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            PartTitle(t(.docsPaper))
            switch store.content {
            case .picture(let data):
                if let image = UIImage(data: data) {
                    Button { isLarge = true } label: {
                        Image(uiImage: image).resizable().scaledToFit().frame(maxWidth: .infinity, maxHeight: 360).clipShape(.rect(cornerRadius: corner))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(t(.docsZoom))
                    .fullScreenCover(isPresented: $isLarge) { LargePicture(image: image).coveredWhenAway() }
                } else {
                    ProblemText(t(.docsNotopened))
                }
            case .text(let text):
                PlainText(text: text)
            case nil:
                if let problem = store.contentProblem {
                    ProblemRow(problem: problem) { await store.show(store.number) }
                } else {
                    LoadingRow()
                }
            }
            if detail.pages > 1 { pageButtons }
            Text(t(.docsKeep, ["date": t.date(detail.deleteAfter)])).font(.note).foregroundStyle(Palette.soft)
        }
    }

    private var pageButtons: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(t(.docsPage, ["n": String(store.number), "all": String(detail.pages)])).font(.note).foregroundStyle(Palette.soft)
            HStack(spacing: 24) {
                Button(t(.docsPrevious)) { Task { await store.show(store.number - 1) } }.disabled(store.number <= 1)
                Button(t(.docsNext)) { Task { await store.show(store.number + 1) } }.disabled(store.number >= detail.pages)
            }
            .buttonStyle(QuietButton())
        }
    }
}

/// Text from a file, line by line, in its own direction.
private struct PlainText: View {
    let text: String

    var body: some View {
        ScrollView(.horizontal) {
            Text(verbatim: text).font(.system(.footnote, design: .monospaced)).textSelection(.enabled).padding(8)
        }
        .background(Palette.fill, in: .rect(cornerRadius: corner))
        .environment(\.layoutDirection, .leftToRight)
    }
}

private struct LargePicture: View {
    let image: UIImage
    @State private var isDouble = false
    @Environment(\.wording) private var t
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        GeometryReader { space in
            ScrollView([.horizontal, .vertical]) {
                Image(uiImage: image).resizable().scaledToFit()
                    .frame(width: space.size.width * (isDouble ? 2.5 : 1))
                    .frame(minWidth: space.size.width, minHeight: space.size.height)
                    .accessibilityLabel(t(.docsPaper))
                    .onTapGesture(count: 2) { isDouble.toggle() }
            }
        }
        .background(Palette.ground)
        .safeAreaInset(edge: .bottom) {
            HStack(spacing: 24) {
                Button { isDouble.toggle() } label: {
                    Image(systemName: isDouble ? "minus.magnifyingglass" : "plus.magnifyingglass").frame(minWidth: targetSize)
                }
                .accessibilityLabel(t(.docsZoom))
                Spacer()
                Button(t(.commonClose)) { dismiss() }
            }
            .buttonStyle(QuietButton())
            .padding(.horizontal, 20)
            .background(Palette.ground)
        }
    }
}

private struct LinesPart: View {
    let store: PageStore
    let detail: DocumentDetail
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        if let reading = detail.reading {
            if !reading.flags.isEmpty { ProblemText(t(.fieldsFlag)) }
            if reading.lines.isEmpty {
                ProblemText(t(.fieldsNone))
                if workspace.canChange { Card { Go(t(.docsByhand), value: Route.byHand) } }
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    PartTitle(t(.fieldsTitle))
                    Card {
                        ForEach(Array(reading.lines.enumerated()), id: \.offset) { index, line in
                            if index > 0 { Rule() }
                            if line.entryId != nil {
                                LockedRow(line: line)
                            } else if workspace.canChange {
                                Go(value: Route.line(document: detail.documentId, index: index)) { ProposedRow(line: line) }.accessibilityIdentifier("line")
                            } else {
                                ProposedRow(line: line).padding(20)
                            }
                        }
                    }
                    Text(t(.fieldsNote)).font(.note).foregroundStyle(Palette.soft)
                }
            }
            if !workspace.canChange, reading.lines.contains(where: { $0.entryId == nil }) {
                Text(t(.lineOwner)).font(.note).foregroundStyle(Palette.soft)
            }
        } else {
            Text(t(.docsToread)).foregroundStyle(Palette.soft)
        }
        if workspace.canChange, !detail.deleted, detail.reading != nil, !store.canRead, !store.isReading { Text(t(.docsSettled)).font(.note).foregroundStyle(Palette.soft) }
    }
}

/// Reading the page, or reading it again.
private struct ReadPart: View {
    let store: PageStore
    let detail: DocumentDetail
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        if workspace.canChange, !detail.deleted {
            if let problem = store.readingProblem { ProblemText(problem.text(t)) }
            if store.isReading {
                ProgressView(t(.docsReading)).font(.note).frame(minHeight: targetSize)
            } else if store.canRead {
                if detail.reading == nil {
                    TaskButton(t(.docsRead)) { await store.read() }.buttonStyle(MainButton())
                } else {
                    TaskButton(t(.traceAgain)) { await store.read() }.buttonStyle(QuietButton())
                }
            }
        }
    }
}

/// A line that is in the ledger. It shows what was copied. The entry may differ, so it says where to look.
private struct LockedRow: View {
    let line: ProposedLine
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: Isolate.natural(line.description)).font(.row)
            Label(t(.actLocked), systemImage: "checkmark").font(.note).foregroundStyle(Palette.soft)
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

private struct TracePart: View {
    let reading: Reading
    @Environment(\.wording) private var t

    var body: some View {
        Fold(title: t(.traceTitle)) {
            VStack(alignment: .leading, spacing: 16) {
            Text(reading.mode == "mock" ? t(.traceMock) : t(.traceLive, ["name": Isolate.leftToRight(reading.provider)]))
                .foregroundStyle(Palette.soft)
            ForEach(Array(reading.trace.enumerated()), id: \.offset) { _, step in
                if let title = Self.title(step.stage) { StepRow(title: t(title), step: step) }
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(t(.traceHuman))
                Text(t(.traceHumanBody)).foregroundStyle(Palette.soft)
            }
            if !reading.text.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text(t(.traceRaw))
                    PlainText(text: reading.text)
                }
            }
            }
            .font(.row)
            .padding(.horizontal, 20)
        }
    }

    private static func title(_ stage: String) -> Message? { Message(rawValue: "trace.\(stage)") }
}

private struct StepRow: View {
    let title: String
    let step: TraceStep
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(title).frame(maxWidth: .infinity, alignment: .leading)
                Text(t(state)).font(.note).foregroundStyle(step.status == "ok" ? Palette.soft : Palette.warn)
            }
            // The details are the server's own words and exist in English only.
            Text(verbatim: Isolate.leftToRight(step.summary)).font(.note).foregroundStyle(Palette.soft)
                .environment(\.locale, Locale(identifier: "en"))
        }
        .accessibilityElement(children: .combine)
    }

    private var state: Message {
        switch step.status {
        case "ok": .traceOk
        case "warn": .traceWarn
        default: .traceFail
        }
    }
}
#endif
