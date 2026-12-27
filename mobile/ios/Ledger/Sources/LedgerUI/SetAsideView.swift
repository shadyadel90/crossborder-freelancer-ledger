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
                VStack(spacing: 4) {
                    Text(t(.overAside)).font(.row).foregroundStyle(Palette.soft)
                    BigAmount(figures.setAside, figures.currency)
                    Text(t(.setSub, ["year": t.taxYear(figures.taxYear), "n": String(figures.entries)])).font(.note).foregroundStyle(Palette.soft)
                }
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 32)
                Pairs(rows: figures.buckets.map { (t.label($0.labelKey), t.amount($0.amount, figures.currency)) } + [(t(.setYours), t.amount(figures.yours, figures.currency)), (t(.setExpenses), t.amount(figures.expenses, figures.currency))])
                Text(t(.setRates)).font(.note).foregroundStyle(Palette.soft)
                Fold(title: t(.setHow)) {
                    VStack(alignment: .leading, spacing: 0) {
                        Pair(t(.setReceipts), t.amount(figures.receipts, figures.currency))
                        Pair(t(.setProfit), t.amount(figures.profit, figures.currency))
                        ForEach(figures.buckets) { bucket in
                            Rule()
                            Pair(t.label(bucket.labelKey), t.amount(bucket.amount, figures.currency), strong: true)
                            ForEach(Array(bucket.bands.enumerated()), id: \.offset) { _, band in
                                BandRow(band: band, currency: figures.currency)
                            }
                        }
                        Text(t(.setPack, ["id": Isolate.leftToRight(figures.pack.id), "version": Isolate.leftToRight(figures.pack.version)]))
                            .font(.note).foregroundStyle(Palette.soft).padding(.horizontal, 20).padding(.top, 12)
                    }
                }
            }
            Notice()
        }
        .plainBar(t(.overAside))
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
