#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import SwiftUI

struct DatesView: View {
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            Loaded(loader: workspace.deadlines) { list in
                Text(t(.calFrom, ["date": t.date(list.today)])).foregroundStyle(Palette.soft)
                if list.deadlines.isEmpty { Text(t(.calEmpty)) }
                ForEach(list.deadlines) { deadline in
                    VStack(alignment: .leading, spacing: 4) {
                        DeadlineRow(deadline: deadline, today: list.today)
                        SourceLink(source: deadline.source)
                    }
                    .padding(.vertical, 4)
                }
            }
            Text(t(.calNoremind)).font(.footnote).foregroundStyle(Palette.soft)
            Notice()
        }
        .navigationTitle(t(.calTitle))
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await workspace.deadlines.load() }
        .task { await workspace.deadlines.load() }
    }
}

struct DeadlineRow: View {
    let deadline: Deadline
    let today: String
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Pair {
                Text(t.date(deadline.date)).fontWeight(.semibold)
            } value: {
                Text(t.daysLeft(from: today, to: deadline.date) ?? "").foregroundStyle(Palette.soft)
            }
            Text(t.label(deadline.labelKey))
            Text(t.ruleNote(deadline.appliesWhen)).font(.footnote).foregroundStyle(Palette.soft)
            if let moved = deadline.movedFrom {
                Text(t(.calMoved, ["date": t.date(moved)])).font(.footnote).foregroundStyle(Palette.soft)
            }
            Text(t(.calYear, ["year": t.taxYear(deadline.taxYear)])).font(.footnote).foregroundStyle(Palette.soft)
            // No notice from the Egyptian authority covers the coming year. The web page says the same.
            if t.country == .EG { Text(t(.calUnconfirmed)).font(.footnote).foregroundStyle(Palette.stop) }
        }
        .accessibilityElement(children: .combine)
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
        .font(.footnote)
    }
}
#endif
