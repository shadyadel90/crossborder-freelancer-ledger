#if canImport(SwiftUI) && canImport(UIKit)
import CoreTransferable
import LedgerCore
import SwiftUI
import UniformTypeIdentifiers

struct AccountView: View {
    private enum Door: Hashable { case password, invite, close }
    @State private var asksToSignOut = false
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app
    @Environment(Workspace.self) private var workspace

    var body: some View {
        let me = workspace.me, waiting = workspace.capture.items.count
        Paper {
            VStack(alignment: .leading, spacing: 4) {
                Title(Isolate.natural(me.name))
                Text(verbatim: Isolate.leftToRight(me.email)).font(.note).foregroundStyle(Palette.soft)
                if !workspace.canChange { Text(t(.accountViewer)).font(.note) }
            }
            Pairs(rows: [(t(.countryPick), t(me.country.name)), (t(.accountRegion), Isolate.leftToRight(me.region))])
            LanguagePicker()
            CSVPart()
            VStack(alignment: .leading, spacing: 8) {
                Card {
                    if workspace.canChange { Go(t(.accountInvite), value: Door.invite); Rule() }
                    Go(t(.accountPassword), value: Door.password)
                    Rule()
                    Button(t(.accountSignout)) {
                        if waiting > 0 { asksToSignOut = true } else { Task { await app.signOut() } }
                    }
                    .buttonStyle(RowButton())
                    .accessibilityIdentifier("signOut")
                    Rule()
                    Go(value: Door.close) { Text(t(.accountClose)).font(.row).foregroundStyle(Palette.warn) }
                }
                if waiting > 0 {
                    Text(t(.accountSignoutWaiting, ["n": String(waiting)])).font(.note).foregroundStyle(Palette.soft)
                }
            }
            .confirmationDialog(t(.accountSignoutWaiting, ["n": String(waiting)]), isPresented: $asksToSignOut, titleVisibility: .visible) {
                Button(t(.accountSignout)) { Task { await app.signOut() } }
                Button(t(.ledgerCancel), role: .cancel) {}
            }
            Notice(showsSample: true)
        }
        .plainBar(t(.accountTitle))
        .navigationDestination(for: Door.self) { door in
            switch door {
            case .password: ChangePasswordView()
            case .invite: InviteView()
            case .close: CloseAccountView()
            }
        }
    }
}

/// The file is fetched first and shared second, so a failure shows here and not in the share sheet.
private struct CSVPart: View {
    @State private var file: LedgerFile? = nil
    @State private var problem: Problem? = nil
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let problem { ProblemText(problem.text(t)) }
            Card {
                if let file {
                    ShareLink(item: file, preview: SharePreview(file.name)) { Text(t(.accountCsvShare)) }.buttonStyle(RowButton())
                } else {
                    TaskButton(t(.accountCsvGet)) {
                        problem = nil
                        switch await workspace.csv() {
                        case .success(let data): file = LedgerFile(data: data, name: "ledger-\(workspace.me.country.rawValue.lowercased()).csv")
                        case .failure(let failure): problem = failure
                        }
                    }
                    .buttonStyle(RowButton())
                }
            }
            Text(verbatim: "\(t(.accountCsv)). \(t(.accountCsvNote))").font(.note).foregroundStyle(Palette.soft)
        }
        // An entry locked later is not in this file, so the next visit fetches a new one.
        .onDisappear { file = nil }
    }
}

private struct LedgerFile: Transferable {
    let data: Data
    let name: String

    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .commaSeparatedText) { $0.data }
            .suggestedFileName { $0.name }
    }
}

private struct ChangePasswordView: View {
    @State private var current = ""
    @State private var new = ""
    @State private var isDone = false
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            Title(t(.accountPassword))
            PasswordField(label: .accountPasswordCurrent, text: $current)
            PasswordField(label: .authPasswordNew, text: $new, isNew: true)
            if isDone { Label(t(.accountPasswordDone), systemImage: "checkmark") }
        } foot: {
            FormButton(title: .accountPassword, isReady: !current.isEmpty && Typed.isNewPassword(new)) {
                isDone = false
                let problem = await workspace.changePassword(current: current, new: new)
                if problem == nil { (current, new, isDone) = ("", "", true) }
                return problem
            }
        }
        .plainBar(t(.accountPassword))
    }
}

private struct InviteView: View {
    @State private var invitation: Invitation? = nil
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            Title(t(.accountInvite))
            Text(t(.accountInviteNote)).font(.row)
            if let invitation {
                OneTimeCode(code: invitation.code)
                Text(t(.accountInviteUntil, ["time": t.time(invitation.expiresAt)])).font(.note).foregroundStyle(Palette.soft)
            }
        } foot: {
            if invitation == nil {
                FormButton(title: .accountInviteMake) {
                    switch await workspace.invite() {
                    case .success(let made):
                        invitation = made
                        return nil
                    case .failure(let problem):
                        return problem
                    }
                }
            }
        }
        .plainBar(t(.accountInvite))
    }
}

private struct CloseAccountView: View {
    @State private var password = ""
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        Paper {
            Title(t(.accountClose))
            ProblemText(t(.accountCloseNote))
            PasswordField(label: .authPassword, text: $password)
        } foot: {
            FormButton(title: .accountClose, isReady: !password.isEmpty) { await app.close(password: password) }
        }
        .plainBar(t(.accountClose))
    }
}
#endif
