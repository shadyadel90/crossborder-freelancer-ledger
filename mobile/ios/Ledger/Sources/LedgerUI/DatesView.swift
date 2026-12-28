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
                        Text(t.named(first.name, first.labelKey)).font(.part)
                    }
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 56)
                    .padding(.bottom, 24)
                    // The source speaks of an earlier year. The web page says the same.
                    if first.confidence == "unconfirmed" { ProblemText(t(.calUnconfirmed)) }
                    VStack(spacing: 8) {
                        Fold(title: t(.calSource), note: t(.calYear, ["year": t.taxYear(first.taxYear, from: list.taxYearStart)])) { DeadlineFacts(deadline: first, start: list.taxYearStart) }
                        ForEach(list.deadlines.dropFirst()) { next in
                            Fold(title: t.named(next.name, next.labelKey), note: "\(t.date(next.date))\(t.comma)\(t.daysLeft(from: list.today, to: next.date) ?? "")") { DeadlineFacts(deadline: next, start: list.taxYearStart, saysUnconfirmed: true) }
                        }
                    }
                } else if list.level != nil {
                    Middle(symbol: "calendar", title: t(.calTitle), text: t(.calNone))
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
    let start: YearStart?
    /// The first date says it above, where it is seen without opening anything.
    var saysUnconfirmed = false
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(t.whom(deadline))
            if saysUnconfirmed, deadline.confidence == "unconfirmed" { Text(t(.calUnconfirmed)).foregroundStyle(Palette.warn) }
            if let moved = deadline.movedFrom { Text(t(.calMoved, ["date": t.date(moved)])) }
            Text(t(.calYear, ["year": t.taxYear(deadline.taxYear, from: start)])).foregroundStyle(Palette.soft)
            SourceLink(source: deadline.source)
        }
        .font(.note)
        .padding(.horizontal, 20)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct SourceLink: View {
    let source: RuleSource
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
            if let supports = source.supports, !supports.isEmpty { Text(verbatim: Isolate.natural(supports)).foregroundStyle(Palette.soft) }
            Text(t(.setChecked, ["date": t.date(source.checkedOn)])).foregroundStyle(Palette.soft)
        }
        .font(.note)
    }
}
#endif
