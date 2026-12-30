#if canImport(SwiftUI) && canImport(UIKit)
import Accessibility
import LedgerCore
import SwiftUI

/// Who signed the rules, or that nobody did. A sample signature never takes that line away.
struct SignaturePart: View {
    let hasRules: Bool
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        let rules = workspace.rules.value
        Group {
            if let rules, let signature = rules.signed, let version = rules.version {
                if signature.sample {
                    Text(t.signed(signature, version: version)).font(.note).foregroundStyle(Palette.soft)
                    ProblemText(t(.helpSample))
                } else {
                    Label(t.signed(signature, version: version), systemImage: "checkmark").font(.note).foregroundStyle(Palette.carbon)
                }
            }
            if hasRules, rules?.signed?.sample != false { Text(t(.setRates)).font(.note).foregroundStyle(Palette.soft) }
        }
    }
}

/// What the law of the country may ask at this income, and the way to a person who may give advice.
struct SuggestionsPart: View {
    @State private var problem: Problem? = nil
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        // A server from before the suggestions leaves this out.
        if let list = workspace.suggestions.value {
            let left = list.standing
            VStack(alignment: .leading, spacing: 12) {
                PartTitle(t(left.isEmpty ? .tipAsk : .tipTitle))
                if let problem { ProblemText(problem.text(t)) }
                ForEach(left) { suggestion in
                    Card {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(t.both(suggestion.text)).font(.row)
                            if let ask = suggestion.ask { Text(t.both(ask)).font(.rowStrong) }
                            Text(t(.tipGeneral)).font(.note).foregroundStyle(Palette.soft)
                            SourceLink(source: suggestion.source)
                        }
                        .padding(.horizontal, 20)
                        .padding(.vertical, 12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        if workspace.canChange {
                            Rule()
                            TaskButton(t(.tipAway)) { await putAway(suggestion) }.buttonStyle(RowButton(color: Palette.soft)).accessibilityIdentifier("away.\(suggestion.id)")
                        }
                    }
                }
                if left.isEmpty { Text(t(.tipAskWhy)).font(.note).foregroundStyle(Palette.soft) }
                Card { Go(t(workspace.canChange ? .tipAsk : .tipSee), value: Route.help).accessibilityIdentifier("help") }
            }
        }
    }

    private func putAway(_ suggestion: Suggestion) async {
        problem = await workspace.putAway(suggestion)
        AccessibilityNotification.Announcement(problem?.text(t) ?? t(.tipGone)).post()
    }
}

/// One question to the team, the accountant they offer, and the code that lets that person in.
struct HelpView: View {
    @State private var question = ""
    /// Shown once. The server does not say it again.
    @State private var invitation: Invitation? = nil
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            Title(t(.navHelp))
            Loaded(loader: workspace.help) { answer in
                if let request = answer.request {
                    if request.state == .open, !answer.listed { nobody }
                    if let accountant = request.accountant { AccountantPart(accountant: accountant) }
                    if request.state == .accepted, workspace.canChange, let accountant = request.accountant { code(accountant) }
                    if request.state == .offered, workspace.canChange { Text(t(.helpMeans)).font(.row) }
                    Pairs(rows: [(t(.helpState), t(request.state.name)), (t(.helpAsked), t.date(request.askedAt)), (t(.helpYear), String(request.taxYear))])
                    PartTitle(t(.helpQuestion))
                    Card { Text(verbatim: Isolate.natural(request.question)).font(.row).padding(20) }
                } else if workspace.canChange {
                    Text(t(.helpGoes, ["country": t.name(of: workspace.me.country)])).font(.row)
                    if !answer.listed { nobody }
                    RuledField(label: t(.helpQuestion)) {
                        TextField(t(.helpQuestion), text: $question, prompt: Text(verbatim: ""), axis: .vertical).lineLimit(5...12).accessibilityLabel(t(.helpQuestion)).accessibilityIdentifier("question")
                    }
                } else {
                    Text(t(.helpNone)).font(.row)
                }
            }
        } foot: {
            if let answer = workspace.help.value, workspace.canChange { actions(answer) }
        }
        .plainBar(t(.navHelp))
        .refreshable { await workspace.help.load() }
        .task { await workspace.help.load() }
        .onChange(of: question) { _, typed in
            // The server takes 1000 and counts them this way.
            if typed.unicodeScalars.count > 1000 { question = String(typed.unicodeScalars.prefix(1000)) }
        }
    }

    private var nobody: some View {
        Text(t(.helpNobody, ["country": t.name(of: workspace.me.country)])).font(.note).foregroundStyle(Palette.soft).accessibilityIdentifier("nobody")
    }

    @ViewBuilder private func actions(_ answer: HelpAnswer) -> some View {
        if let request = answer.request {
            if request.state == .offered, let accountant = request.accountant {
                FormButton(title: .helpAccept) {
                    switch await workspace.letIn(accountant) {
                    case .success(let made):
                        invitation = made
                        return nil
                    case .failure(let problem):
                        return problem
                    }
                }
                QuietAction(title: .helpDecline) { await workspace.decline(accountant) }
            }
            QuietAction(title: .helpClose) {
                let problem = await workspace.closeHelp()
                if problem == nil { invitation = nil }
                return problem
            }
        } else {
            FormButton(title: .helpSend, isReady: !Typed.text(question).isEmpty) {
                let problem = await workspace.ask(question, language: t.language)
                if problem == nil { question = "" }
                return problem
            }
        }
    }

    @ViewBuilder private func code(_ accountant: Accountant) -> some View {
        if let invitation {
            Text(t(.helpCode, ["name": Isolate.natural(accountant.name), "date": t.date(invitation.expiresAt)])).font(.row)
            OneTimeCode(code: invitation.code)
            Card { ShareLink(item: invitation.code) { Text(t(.helpShare)) }.buttonStyle(RowButton()) }
        } else {
            Text(t(.helpLost)).font(.note).foregroundStyle(Palette.soft)
            Card { Go(t(.accountTitle), value: Route.account) }
        }
    }
}

/// Who the team suggests, who checked that person and when.
private struct AccountantPart: View {
    let accountant: Accountant
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            PartTitle(t(.helpWho))
            if accountant.sample { ProblemText(t(.helpSample)) }
            Pairs(rows: [
                (t(.helpName), Isolate.natural(accountant.name)),
                (t(.admCountry), t.name(of: accountant.country)),
                (t(.helpLicence), Isolate.leftToRight(accountant.licence)),
                (t(.helpIssuer), Isolate.natural(accountant.issuer)),
                (t(.helpLanguages), t.languages(accountant.languages)),
                (t(.helpChecked), t(.ledgerNamed, ["name": Isolate.natural(accountant.checkedBy), "date": t.date(accountant.checkedOn)])),
            ])
        }
    }
}

/// A second action that can fail, under the main one.
private struct QuietAction: View {
    let title: Message
    let action: @MainActor () async -> Problem?
    @State private var problem: Problem? = nil
    @Environment(\.wording) private var t

    var body: some View {
        VStack(spacing: 4) {
            if let problem { ProblemText(problem.text(t)) }
            TaskButton(t(title)) {
                problem = nil
                problem = await action()
                if let problem { AccessibilityNotification.Announcement(problem.text(t)).post() }
            }
            .buttonStyle(QuietButton())
        }
    }
}
#endif
