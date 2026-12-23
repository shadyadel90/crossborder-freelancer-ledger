#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import SwiftUI

/// How much to keep for tax, and every step that led to it.
struct SetAsideView: View {
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            Loaded(loader: workspace.setAside) { figures in
                VStack(alignment: .leading, spacing: 4) {
                    Text(t.amount(figures.setAside, figures.currency)).font(.largeTitle.weight(.semibold).monospacedDigit())
                    Text(t(.setSub, ["year": t.taxYear(figures.taxYear), "n": String(figures.entries)])).foregroundStyle(Palette.soft)
                    Text(t(.setRates)).font(.footnote).foregroundStyle(Palette.soft)
                }
                .padding(.vertical, 8)
                .accessibilityElement(children: .combine)
                if figures.entries == 0 { Text(t(.overNothing)).foregroundStyle(Palette.soft) }
                Pair(t(.setReceipts), t.amount(figures.receipts, figures.currency))
                Pair(t(.setExpenses), t.amount(figures.expenses, figures.currency))
                Pair(t(.setProfit), t.amount(figures.profit, figures.currency))
                Pair(t(.setYours), t.amount(figures.yours, figures.currency), strong: true)
                PartTitle(t(.setHow))
                ForEach(figures.buckets) { bucket in
                    Pair(t.label(bucket.labelKey), t.amount(bucket.amount, figures.currency), strong: true)
                    ForEach(Array(bucket.bands.enumerated()), id: \.offset) { _, band in
                        BandRow(band: band, currency: figures.currency)
                    }
                }
                Text(t(.setPack, ["id": Isolate.leftToRight(figures.pack.id), "version": Isolate.leftToRight(figures.pack.version)]))
                    .font(.footnote).foregroundStyle(Palette.soft)
            }
            Notice()
        }
        .navigationTitle(t(.overAside))
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await workspace.setAside.load() }
        .task { await workspace.setAside.load() }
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
        .font(.footnote.monospacedDigit())
        .padding(.leading, 16)
        .accessibilityElement(children: .combine)
    }

    private var range: String {
        let from = t.amount(band.from, currency)
        return band.to.map { t(.setBand, ["from": from, "to": t.amount($0, currency)]) } ?? t(.setBandtop, ["from": from])
    }
}
#endif
