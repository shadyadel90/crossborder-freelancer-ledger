#if canImport(SwiftUI) && canImport(UIKit)
import Accessibility
import LedgerCore
import SwiftUI

/// The one large figure. Without a tax figure it is the income, and one quiet line says why.
struct Headline: View {
    let figures: SetAside
    let id: String
    @Environment(\.wording) private var t

    var body: some View {
        Text(figures.figure ? t(.overAside) : t(.taxReceived, ["year": t.taxYear(figures.taxYear, from: figures.taxYearStart)])).font(.row).foregroundStyle(Palette.soft)
        BigAmount(figures.figure ? figures.setAside : figures.receipts, figures.currency).accessibilityIdentifier(figures.figure ? id : "received")
        if !figures.figure { Text(t(t.why(figures).line)).font(.note).foregroundStyle(Palette.soft) }
    }
}

/// How much to keep for tax, and every step that led to it.
struct SetAsideView: View {
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            Loaded(loader: workspace.setAside) { figures in
                VStack(spacing: 4) {
                    Headline(figures: figures, id: "figure")
                    Text(t(.setSub, ["year": t.taxYear(figures.taxYear, from: figures.taxYearStart), "n": String(figures.entries)])).font(.note).foregroundStyle(Palette.soft)
                    if let own = figures.own { Text(t(.taxOwnOn, ["percent": Isolate.leftToRight(Wording.percent(basisPoints: own))])).font(.note).foregroundStyle(Palette.soft) }
                    ForEach(t.levelLines(figures), id: \.self) { line in Text(line).font(.note).foregroundStyle(Palette.soft) }
                }
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 32)
                // Without a figure the choice stands in plain view, because it is the one thing to do here.
                if workspace.canChange, figures.canChoose, !figures.figure { ChoicePart(figures: figures) }
                Pairs(rows: rows(figures))
                SignaturePart(hasRules: figures.level != "basic")
                if workspace.canChange, figures.canChoose, figures.figure { Card { Go(t(.taxChoose), value: Route.choice).accessibilityIdentifier("choose") } }
                if figures.figure { HowPart(figures: figures) }
                if !figures.notCounted.isEmpty {
                    PartTitle(t(.taxMissing))
                    Sentences(texts: figures.notCounted)
                }
                SuggestionsPart()
                SourcesPart(pack: figures.pack)
            }
            Notice()
        }
        .plainBar(t(.overAside))
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        await workspace.setAside.load()
        await workspace.rules.load()
        await workspace.suggestions.load()
    }

    private func rows(_ figures: SetAside) -> [(label: String, value: String)] {
        var all: [(label: String, value: String)] = []
        if figures.figure {
            for bucket in figures.buckets { all.append((label: t.named(bucket.name, bucket.labelKey), value: t.amount(bucket.amount, figures.currency))) }
            all.append((label: t(.setYours), value: t.amount(figures.yours, figures.currency)))
        }
        all.append((label: t(.setExpenses), value: t.amount(figures.expenses, figures.currency)))
        if !figures.figure { all.append((label: t(.setProfit), value: t.amount(figures.profit, figures.currency))) }
        return all
    }
}

private struct HowPart: View {
    let figures: SetAside
    @Environment(\.wording) private var t

    var body: some View {
        Fold(title: t(.setHow)) {
            VStack(alignment: .leading, spacing: 0) {
                Pair(t(.setReceipts), t.amount(figures.receipts, figures.currency))
                Pair(t(.setProfit), t.amount(figures.profit, figures.currency))
                ForEach(figures.buckets) { bucket in
                    Rule()
                    Pair(t.named(bucket.name, bucket.labelKey), t.amount(bucket.amount, figures.currency), strong: true)
                    ForEach(Array(bucket.bands.enumerated()), id: \.offset) { _, band in
                        BandRow(band: band, currency: figures.currency)
                    }
                }
            }
        }
    }
}

/// Sentences of a rule file, one under the other.
private struct Sentences: View {
    let texts: [Both]
    @Environment(\.wording) private var t

    var body: some View {
        Card {
            ForEach(Array(texts.enumerated()), id: \.offset) { index, text in
                if index > 0 { Rule() }
                Text(t.both(text)).font(.row).padding(.horizontal, 20).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

/// Where the rules come from. A country without rules has no source, and a server that does not have them yet leaves this out.
private struct SourcesPart: View {
    let pack: SetAside.Pack
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        if let rules = workspace.rules.value {
            if !rules.sources.isEmpty {
                Fold(title: t(.setSources)) {
                    VStack(alignment: .leading, spacing: 12) {
                        Text(t(.setPack, ["id": Isolate.leftToRight(pack.id), "version": Isolate.leftToRight(pack.version)])).font(.note).foregroundStyle(Palette.soft)
                        ForEach(Array(rules.sources.enumerated()), id: \.offset) { _, source in SourceLink(source: source) }
                        if !rules.open.isEmpty {
                            PartTitle(t(.taxOpen))
                            ForEach(Array(rules.open.enumerated()), id: \.offset) { _, text in Text(t.both(text)).font(.note) }
                        }
                    }
                    .padding(.horizontal, 20)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        } else if let problem = workspace.rules.problem, problem.isOffline {
            ProblemRow(problem: problem) { await workspace.rules.load() }
        }
    }
}

/// The choice on a screen of its own, when there is a figure already.
struct ChoiceView: View {
    @Environment(\.wording) private var t
    @Environment(\.dismiss) private var dismiss
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            Title(t(.taxChoose))
            Loaded(loader: workspace.setAside) { figures in ChoicePart(figures: figures) { dismiss() } }
        }
        .plainBar(t(.taxChoose))
    }
}

/// The ways of counting a country has, and the person's own percentage. Only the owner gets this.
private struct ChoicePart: View {
    let figures: SetAside
    var done: @MainActor () -> Void = {}
    @State private var percent = ""
    @State private var problem: Problem? = nil
    @State private var isBusy = false
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if figures.schemes.count > 1 {
                Card {
                    ForEach(Array(figures.schemes.enumerated()), id: \.element.id) { index, way in
                        if index > 0 { Rule() }
                        row(way, isUsed: way.id == figures.scheme)
                    }
                }
            }
            NumberField(label: "\(t(.taxOwn)) (%)", text: $percent).accessibilityIdentifier("percent")
            Text(t(.taxOwnHint)).font(.note).foregroundStyle(Palette.soft)
            if let problem { ProblemText(problem.text(t)) }
            Button(t(.taxOwnGo)) { choose(.percent(percent)) }.buttonStyle(MainButton()).disabled(isBusy || Typed.text(percent).isEmpty).accessibilityIdentifier("ownUse")
            if figures.own != nil { Button(t(.taxOwnOff)) { choose(.usual) }.buttonStyle(QuietButton()).disabled(isBusy).accessibilityIdentifier("ownOff") }
        }
        .onChange(of: figures.own, initial: true) { _, own in percent = own.map { String(Wording.percent(basisPoints: $0).dropLast()) } ?? "" }
    }

    private func row(_ way: SetAside.Scheme, isUsed: Bool) -> some View {
        Button { if !isUsed { choose(.scheme(way.id)) } } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(t.both(way.name))
                    if let when = way.when { Text(t.both(when)).font(.note).foregroundStyle(Palette.soft) }
                    if isUsed { Text(t(.taxInuse)).font(.note).foregroundStyle(Palette.carbon) }
                }
                Spacer(minLength: 0)
                if isUsed { Image(systemName: "checkmark").foregroundStyle(Palette.carbon).accessibilityHidden(true) }
            }
        }
        .buttonStyle(RowButton())
        .disabled(isBusy)
        .accessibilityAddTraits(isUsed ? .isSelected : [])
        .accessibilityHint(isUsed ? "" : t(.taxUse))
        .accessibilityIdentifier("way.\(way.id)")
    }

    private func choose(_ way: TaxWay) {
        guard !isBusy else { return }
        (isBusy, problem) = (true, nil)
        Task {
            problem = await workspace.choose(way)
            isBusy = false
            if let problem { AccessibilityNotification.Announcement(problem.text(t)).post() } else { done() }
        }
    }
}

private struct BandRow: View {
    let band: SetAside.Band
    let currency: String
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(range)
            Text(t(.setShare, ["rate": Isolate.leftToRight(Wording.percent(basisPoints: band.basisPoints)), "amount": t.amount(band.inBand, currency)]))
                .foregroundStyle(Palette.soft)
        }
        .font(.note)
        .monospacedDigit()
        .padding(.horizontal, 20)
        .padding(.bottom, 12)
        .accessibilityElement(children: .combine)
    }

    private var range: String {
        let from = t.amount(band.from, currency)
        return band.to.map { t(.setBand, ["from": from, "to": t.amount($0, currency)]) } ?? t(.setBandtop, ["from": from])
    }
}
#endif
