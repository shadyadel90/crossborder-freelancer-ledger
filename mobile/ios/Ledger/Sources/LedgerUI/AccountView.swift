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
                Text(verbatim: Isolate.natural(me.name)).font(.title3.weight(.semibold))
                Text(verbatim: Isolate.leftToRight(me.email)).foregroundStyle(Palette.soft)
                if !workspace.canChange { Text(t(.accountViewer)) }
            }
            .padding(.vertical, 8)
            .accessibilityElement(children: .combine)
            Pair(t(.countryPick), t(me.country.name))
            Pair(t(.accountRegion), Isolate.leftToRight(me.region))
            LanguagePicker()
            CSVPart()
            if workspace.canChange { NavigationLink(t(.accountInvite), value: Door.invite).frame(minHeight: targetSize) }
            NavigationLink(t(.accountPassword), value: Door.password).frame(minHeight: targetSize)
            VStack(alignment: .leading, spacing: 4) {
                if waiting > 0 {
                    Text(t(.accountSignoutWaiting, ["n": String(waiting)])).font(.footnote).foregroundStyle(Palette.soft)
                }
                Button(t(.accountSignout)) {
                    if waiting > 0 { asksToSignOut = true } else { Task { await app.signOut() } }
                }
                .buttonStyle(QuietButton())
            }
            .confirmationDialog(t(.accountSignoutWaiting, ["n": String(waiting)]), isPresented: $asksToSignOut, titleVisibility: .visible) {
                Button(t(.accountSignout)) { Task { await app.signOut() } }
                Button(t(.ledgerCancel), role: .cancel) {}
            }
            NavigationLink(t(.accountClose), value: Door.close).frame(minHeight: targetSize).foregroundStyle(Palette.stop)
            Notice(showsSample: true)
        }
        .navigationTitle(t(.accountTitle))
        .navigationBarTitleDisplayMode(.inline)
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
        VStack(alignment: .leading, spacing: 4) {
            Text(t(.accountCsv))
            Text(t(.accountCsvNote)).font(.footnote).foregroundStyle(Palette.soft)
            if let problem { ProblemText(problem.text(t)) }
            if let file {
                ShareLink(item: file, preview: SharePreview(file.name)) { Text(t(.accountCsvShare)) }.buttonStyle(QuietButton())
            } else {
                TaskButton(t(.accountCsvGet)) {
                    problem = nil
                    switch await workspace.csv() {
                    case .success(let data): file = LedgerFile(data: data, name: "ledger-\(workspace.me.country.rawValue.lowercased()).csv")
                    case .failure(let failure): problem = failure
                    }
                }
                .buttonStyle(QuietButton())
            }
        }
        .padding(.vertical, 4)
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
            PasswordField(label: .accountPasswordCurrent, text: $current)
            PasswordField(label: .authPasswordNew, text: $new, isNew: true)
            if isDone { Label(t(.accountPasswordDone), systemImage: "checkmark") }
            FormButton(title: .accountPassword, isReady: !current.isEmpty && Typed.isNewPassword(new)) {
                isDone = false
                let problem = await workspace.changePassword(current: current, new: new)
                if problem == nil { (current, new, isDone) = ("", "", true) }
                return problem
            }
        }
        .navigationTitle(t(.accountPassword))
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct InviteView: View {
    @State private var invitation: Invitation? = nil
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            Text(t(.accountInviteNote)).padding(.vertical, 8)
            if let invitation {
                OneTimeCode(code: invitation.code)
                Text(t(.accountInviteUntil, ["time": t.time(invitation.expiresAt)])).foregroundStyle(Palette.soft)
            } else {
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
        .navigationTitle(t(.accountInvite))
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct CloseAccountView: View {
    @State private var password = ""
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        Paper {
            ProblemText(t(.accountCloseNote)).padding(.vertical, 8)
            PasswordField(label: .authPassword, text: $password)
            FormButton(title: .accountClose, isReady: !password.isEmpty) { await app.close(password: password) }
        }
        .navigationTitle(t(.accountClose))
        .navigationBarTitleDisplayMode(.inline)
    }
}
#endif
