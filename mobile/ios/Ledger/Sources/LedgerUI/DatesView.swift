#if canImport(SwiftUI) && canImport(UIKit)
import Accessibility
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
            if let list = workspace.deadlines.value, !list.deadlines.isEmpty { RemindersPart() }
            Text(t(.calNoremind)).font(.note).foregroundStyle(Palette.soft)
            Notice()
        }
        .toolbar(.hidden, for: .navigationBar)
        .refreshable { await workspace.reminders.refresh() }
        .task { await workspace.reminders.refresh() }
    }
}

/// The switch of this phone and the days ahead. An older server does not keep any days, and then this is left out.
private struct RemindersPart: View {
    /// What the switch and the list show. Both go back when it did not work.
    @State private var wanted = false
    @State private var days: Int? = nil
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        let reminders = workspace.reminders
        if reminders.choice.value != nil {
            VStack(alignment: .leading, spacing: 12) {
                PartTitle(t(.remTitle))
                Card {
                    Toggle(isOn: $wanted) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(t(.remPhone)).font(.row)
                            Text(t(.remPhoneWhy)).font(.note).foregroundStyle(Palette.soft)
                        }
                    }
                    .tint(Palette.press)
                    .disabled(reminders.isBusy)
                    .padding(.horizontal, 20)
                    .padding(.vertical, 12)
                    .frame(minHeight: 64)
                    .accessibilityIdentifier("notices")
                }
                if reminders.isRefused { ProblemText(t(.remPhoneNo)) }
                if let problem = reminders.problem { ProblemText(problem.text(t)) }
                if reminders.isOn {
                    RuledField(label: t(.remDays)) {
                        Picker(t(.remDays), selection: $days) {
                            if days == nil { Text(t(.remOff)).tag(Int?.none) }
                            ForEach(NoticePlan.choices, id: \.self) { Text(t.days($0)).tag(Int?.some($0)) }
                        }
                        .labelsHidden()
                    }
                    .disabled(reminders.isBusy)
                }
            }
            .onChange(of: reminders.isOn, initial: true) { _, on in wanted = on }
            .onChange(of: reminders.choice.value?.daysAhead, initial: true) { _, kept in days = kept }
            .onChange(of: wanted) { _, on in
                guard on != reminders.isOn else { return }
                Task {
                    await reminders.turn(on)
                    wanted = reminders.isOn
                }
            }
            .onChange(of: days) { _, chosen in
                guard let chosen, chosen != reminders.choice.value?.daysAhead else { return }
                Task {
                    await reminders.choose(days: chosen)
                    days = reminders.choice.value?.daysAhead
                }
            }
            .onChange(of: reminders.isRefused) { _, refused in
                if refused { AccessibilityNotification.Announcement(t(.remPhoneNo)).post() }
            }
        }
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
