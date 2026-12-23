#if canImport(SwiftUI) && canImport(UIKit)
import Accessibility
import LedgerCore
import SwiftUI

struct WelcomeView: View {
    private enum Door: Hashable { case signUp, signIn, recover, invitation }
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        NavigationStack {
            Paper {
                VStack(alignment: .leading, spacing: 12) {
                    Text(t(.appName)).font(.title.weight(.semibold)).accessibilityAddTraits(.isHeader)
                    Text(t(.homeSub)).foregroundStyle(Palette.soft)
                    if app.wasEnded { ProblemText(t(.authEnded)) }
                }
                .padding(.vertical, 12)
                NavigationLink(t(.authSignin), value: Door.signIn).frame(minHeight: targetSize)
                NavigationLink(t(.authSignup), value: Door.signUp).frame(minHeight: targetSize)
                NavigationLink(t(.authInvited), value: Door.invitation).frame(minHeight: targetSize)
                NavigationLink(t(.authRecover), value: Door.recover).frame(minHeight: targetSize)
                LanguagePicker()
                Notice(showsSample: true)
            }
            .navigationDestination(for: Door.self) { door in
                switch door {
                case .signUp: SignUpView()
                case .signIn: SignInView()
                case .recover: RecoverView()
                case .invitation: AcceptInvitationView()
                }
            }
        }
    }
}

struct LanguagePicker: View {
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        @Bindable var app = app
        Picker(t(.langPick), selection: $app.language) {
            ForEach(Language.allCases, id: \.self) { Text(verbatim: $0.ownName).tag($0) }
        }
        .frame(minHeight: targetSize)
    }
}

private struct EmailField: View {
    @Binding var text: String
    @Environment(\.wording) private var t

    var body: some View {
        RuledField(label: t(.authEmail)) {
            TextField(t(.authEmail), text: $text, prompt: Text(verbatim: ""))
                .keyboardType(.emailAddress)
                .textContentType(.username)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
        }
    }
}

struct PasswordField: View {
    let label: Message
    @Binding var text: String
    var isNew = false
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            RuledField(label: t(label)) {
                SecureField(t(label), text: $text, prompt: Text(verbatim: ""))
                    .textContentType(isNew ? .newPassword : .password)
            }
            if isNew { Text(t(.authPasswordRule)).font(.footnote).foregroundStyle(Palette.soft) }
        }
    }
}

private struct NameField: View {
    @Binding var text: String
    @Environment(\.wording) private var t

    var body: some View {
        RuledField(label: t(.authName)) {
            TextField(t(.authName), text: $text, prompt: Text(verbatim: "")).textContentType(.name)
        }
    }
}

struct CodeField: View {
    let label: Message
    @Binding var text: String
    @Environment(\.wording) private var t

    var body: some View {
        RuledField(label: t(label)) {
            TextField(t(label), text: $text, prompt: Text(verbatim: ""))
                .font(.body.monospaced())
                .textInputAutocapitalization(.characters)
                .autocorrectionDisabled()
        }
    }
}

/// The button of a form and what went wrong the last time it was pressed.
struct FormButton: View {
    let title: Message
    var isReady = true
    let action: @MainActor () async -> Problem?
    @State private var problem: Problem? = nil
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let problem { ProblemText(problem.text(t)) }
            TaskButton(t(title)) {
                problem = nil
                problem = await action()
                if let problem { AccessibilityNotification.Announcement(problem.text(t)).post() }
            }
            .buttonStyle(MainButton())
            .disabled(!isReady)
        }
        .padding(.vertical, 8)
    }
}

private struct SignUpView: View {
    @State private var country = Country.EG
    @State private var name = ""
    @State private var email = ""
    @State private var password = ""
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        Paper {
            VStack(alignment: .leading, spacing: 4) {
                Picker(t(.countryPick), selection: $country) {
                    ForEach(Country.allCases, id: \.self) { Text(t($0.name)).tag($0) }
                }
                .frame(minHeight: targetSize)
                Text(t(.authCountryNote)).font(.footnote).foregroundStyle(Palette.soft)
            }
            NameField(text: $name)
            EmailField(text: $email)
            PasswordField(label: .authPassword, text: $password, isNew: true)
            Text(t(.authNomail)).font(.footnote).foregroundStyle(Palette.soft)
            FormButton(title: .authSignup, isReady: Typed.isEmail(email) && Typed.isNewPassword(password) && !Typed.text(name).isEmpty) {
                await app.signUp(email: email, password: password, name: name, country: country)
            }
            Text(t(.appSample)).font(.footnote).foregroundStyle(Palette.soft)
        }
        .navigationTitle(t(.authSignup))
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct SignInView: View {
    @State private var email = ""
    @State private var password = ""
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        Paper {
            EmailField(text: $email)
            PasswordField(label: .authPassword, text: $password)
            FormButton(title: .authSignin, isReady: Typed.isEmail(email) && !password.isEmpty) {
                await app.signIn(email: email, password: password)
            }
        }
        .navigationTitle(t(.authSignin))
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct RecoverView: View {
    @State private var email = ""
    @State private var code = ""
    @State private var password = ""
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        Paper {
            Text(t(.authRecoverNote)).foregroundStyle(Palette.soft)
            EmailField(text: $email)
            CodeField(label: .codeTitle, text: $code)
            PasswordField(label: .authPasswordNew, text: $password, isNew: true)
            FormButton(title: .authRecover, isReady: Typed.isEmail(email) && Typed.isNewPassword(password) && !Typed.text(code).isEmpty) {
                await app.recover(email: email, code: code, password: password)
            }
        }
        .navigationTitle(t(.authRecover))
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct AcceptInvitationView: View {
    @State private var code = ""
    @State private var name = ""
    @State private var email = ""
    @State private var password = ""
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        Paper {
            Text(t(.authInviteNote)).foregroundStyle(Palette.soft)
            CodeField(label: .authInviteCode, text: $code)
            NameField(text: $name)
            EmailField(text: $email)
            PasswordField(label: .authPassword, text: $password, isNew: true)
            FormButton(title: .authSignup, isReady: Typed.isEmail(email) && Typed.isNewPassword(password) && !Typed.text(name).isEmpty && !Typed.text(code).isEmpty) {
                await app.accept(invitation: code, email: email, password: password, name: name)
            }
        }
        .navigationTitle(t(.authInvited))
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// Shown after signing up and after recovering. The only way on is to say that the code is saved.
struct RecoveryCodeView: View {
    let code: String
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        Paper {
            VStack(alignment: .leading, spacing: 12) {
                Text(t(.codeTitle)).font(.title2.weight(.semibold)).accessibilityAddTraits(.isHeader)
                Text(t(.codeNote))
            }
            .padding(.vertical, 12)
            OneTimeCode(code: code)
            TaskButton(t(.codeSaved)) { await app.recoveryCodeIsSaved() }.buttonStyle(MainButton()).padding(.vertical, 8)
        }
    }
}
#endif
