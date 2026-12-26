#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import SwiftUI

struct DatesView: View {
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            Loaded(loader: workspace.deadlines) { list in
                if let first = list.deadlines.first {
                    let left = t.daysLeft(from: list.today, to: first.date) ?? ""
                    VStack(spacing: 8) {
                        Text(t(.calNext, ["when": left])).font(.row).foregroundStyle(Palette.soft)
                        Text(t.date(first.date)).font(.custom(Letters.regular, size: 40, relativeTo: .largeTitle)).minimumScaleFactor(0.5).lineLimit(1).accessibilityAddTraits(.isHeader)
                        Text(t.label(first.labelKey)).font(.part)
                    }
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 56)
                    .padding(.bottom, 24)
                    // No notice from the Egyptian authority covers the coming year. The web page says the same.
                    if t.country == .EG { ProblemText(t(.calUnconfirmed)) }
                    VStack(spacing: 8) {
                        Fold(title: t(.calSource), note: t(.calYear, ["year": t.taxYear(first.taxYear)])) { DeadlineFacts(deadline: first) }
                        ForEach(list.deadlines.dropFirst()) { next in
                            Fold(title: t.label(next.labelKey), note: "\(t.date(next.date))\(t.comma)\(t.daysLeft(from: list.today, to: next.date) ?? "")") { DeadlineFacts(deadline: next) }
                        }
                    }
                } else {
                    Middle(symbol: "calendar", title: t(.calEmpty))
                }
            }
            Text(t(.calNoremind)).font(.note).foregroundStyle(Palette.soft)
            Notice()
        }
        .toolbar(.hidden, for: .navigationBar)
        .refreshable { await workspace.deadlines.load() }
        .task { await workspace.deadlines.load() }
    }
}

/// Whom a date is for, and where it comes from.
private struct DeadlineFacts: View {
    let deadline: Deadline
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(t.ruleNote(deadline.appliesWhen))
            if let moved = deadline.movedFrom { Text(t(.calMoved, ["date": t.date(moved)])) }
            Text(t(.calYear, ["year": t.taxYear(deadline.taxYear)])).foregroundStyle(Palette.soft)
            SourceLink(source: deadline.source)
        }
        .font(.note)
        .padding(.horizontal, 20)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct SourceLink: View {
    let source: Deadline.Source
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Only a web address is opened, whatever the server sends.
            if let url = URL(string: source.url), url.scheme == "https" {
                Link(destination: url) {
                    Label {
                        Text(verbatim: "\(t(.calSource)): \(Isolate.natural(source.publisher))").underline()
                    } icon: {
                        Image(systemName: "arrow.up.forward.square")
                    }
                }
                .foregroundStyle(Palette.carbon)
                .frame(minHeight: targetSize)
            }
            Text(verbatim: Isolate.natural(source.title)).foregroundStyle(Palette.soft)
            Text(t(.setChecked, ["date": t.date(source.checkedOn)])).foregroundStyle(Palette.soft)
        }
        .font(.note)
    }
}
#endif
