#if canImport(SwiftUI) && canImport(UIKit)
import Accessibility
import LedgerCore
import SwiftUI
import UIKit

struct WelcomeView: View {
    private enum Door: Hashable { case signUp, signIn, recover, invitation }
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        NavigationStack {
            Paper {
                Middle(symbol: "book", title: t(.appName), text: t(.homeSub))
                if app.wasEnded { ProblemText(t(.authEnded)) }
                LanguagePicker()
                Card {
                    Go(t(.authInvited), value: Door.invitation)
                    Rule()
                    Go(t(.authRecover), value: Door.recover)
                }
                Notice(showsSample: true)
            } foot: {
                NavigationLink(t(.authSignin), value: Door.signIn).buttonStyle(MainButton()).accessibilityIdentifier("signIn")
                NavigationLink(t(.authSignup), value: Door.signUp).buttonStyle(QuietButton())
            }
            .toolbar(.hidden, for: .navigationBar)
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
        Choices(options: Language.allCases.map { ($0, $0.ownName) }, chosen: Binding(get: { app.language }, set: { if let new = $0 { app.language = new } }))
            .accessibilityElement(children: .contain)
            .accessibilityLabel(t(.langPick))
    }
}

private struct EmailField: View {
    @Binding var text: String
    @Environment(\.wording) private var t

    var body: some View {
        RuledField(label: t(.authEmail)) {
            TextField(t(.authEmail), text: $text, prompt: Text(verbatim: "")).accessibilityLabel(t(.authEmail))
                .accessibilityIdentifier("email")
                .keyboardType(.emailAddress)
                .textContentType(.username)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
        }
    }
}

/// iOS offers to save a password after a sign-in, and nothing but a plain field stops it. A test asks for the plain field, because on
/// a slow Mac that sheet comes at any moment and covers the screen that is being looked at. An app from the store always hides what is typed.
struct SecretField: View {
    let name: String
    @Binding var text: String
    var prompt: Text
    var type = UITextContentType.password

    private var isHidden: Bool {
        #if DEBUG
        return !UserDefaults.standard.bool(forKey: "noPasswordSheet")
        #else
        return true
        #endif
    }
    var body: some View {
        if isHidden { SecureField(name, text: $text, prompt: prompt).textContentType(type) } else { TextField(name, text: $text, prompt: prompt).textInputAutocapitalization(.never).autocorrectionDisabled().accessibilityLabel(name) }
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
                SecretField(name: t(label), text: $text, prompt: Text(verbatim: ""), type: isNew ? .newPassword : .password)
                    .accessibilityIdentifier("password")
            }
            if isNew { Text(t(.authPasswordRule)).font(.note).foregroundStyle(Palette.soft) }
        }
    }
}

private struct NameField: View {
    @Binding var text: String
    @Environment(\.wording) private var t

    var body: some View {
        RuledField(label: t(.authName)) {
            TextField(t(.authName), text: $text, prompt: Text(verbatim: "")).accessibilityLabel(t(.authName)).textContentType(.name)
        }
    }
}

struct CodeField: View {
    let label: Message
    @Binding var text: String
    @Environment(\.wording) private var t

    var body: some View {
        RuledField(label: t(label)) {
            TextField(t(label), text: $text, prompt: Text(verbatim: "")).accessibilityLabel(t(label))
                .font(.system(.body, design: .monospaced))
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
        VStack(spacing: 12) {
            if let problem { ProblemText(problem.text(t)) }
            TaskButton(t(title)) {
                problem = nil
                problem = await action()
                if let problem { AccessibilityNotification.Announcement(problem.text(t)).post() }
            }
            .buttonStyle(MainButton())
            .disabled(!isReady)
            .accessibilityIdentifier("go")
        }
    }
}

private struct SignUpView: View {
    @State private var country: Country? = nil
    @State private var isChoosing = false
    @State private var name = ""
    @State private var email = ""
    @State private var password = ""
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        Paper {
            Title(t(.authSignup))
            VStack(alignment: .leading, spacing: 8) {
                Text(t(.upCountry)).font(.note).foregroundStyle(Palette.soft).accessibilityHidden(true)
                Button { isChoosing = true } label: {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(chosen)
                            if !level.isEmpty { Text(level).font(.note).foregroundStyle(Palette.soft) }
                        }
                        .multilineTextAlignment(.leading)
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.forward").font(.note).foregroundStyle(Palette.soft).accessibilityHidden(true)
                    }
                    .box()
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityLabel([t(.upCountry), chosen, level].filter { !$0.isEmpty }.joined(separator: t.comma))
                .accessibilityIdentifier("country")
                Text(t(.authCountryNote)).font(.note).foregroundStyle(Palette.soft)
            }
            NameField(text: $name)
            EmailField(text: $email)
            PasswordField(label: .authPassword, text: $password, isNew: true)
            Text(verbatim: "\(t(.authNomail)) \(t(.appSample))").font(.note).foregroundStyle(Palette.soft)
        } foot: {
            FormButton(title: .authSignup, isReady: Typed.isEmail(email) && Typed.isNewPassword(password) && !Typed.text(name).isEmpty && country != nil) {
                guard let country else { return nil }
                return await app.signUp(email: email, password: password, name: name, country: country)
            }
        }
        .plainBar(t(.authSignup))
        .navigationDestination(isPresented: $isChoosing) { CountryListView(chosen: $country) }
        .task { if app.countries.value == nil { await app.countries.load() } }
    }

    private var chosen: String { country.map { t.name(of: $0) } ?? t(.upPlace) }
    private var level: String { app.countries.value?.first { $0.code == country }.map { t.level($0.level) } ?? "" }
}

/// Every country by its name in the language of the app, with how far its rules are.
private struct CountryListView: View {
    @Binding var chosen: Country?
    @State private var typed = ""
    @Environment(\.wording) private var t
    @Environment(\.dismiss) private var dismiss
    @Environment(AppModel.self) private var app

    var body: some View {
        Paper {
            Title(t(.upCountry))
            TextField(t(.upFind), text: $typed).box().accessibilityLabel(t(.upFind)).accessibilityIdentifier("find")
                .autocorrectionDisabled()
                .submitLabel(.search)
            Loaded(loader: app.countries) { list in
                let found = Wording.find(typed, in: t.places(list))
                if found.isEmpty { Text(t(.upNofind)).font(.row).foregroundStyle(Palette.soft) } else { Rows(items: found) { row($0) } }
            }
        }
        .plainBar(t(.upCountry))
        .task { if app.countries.value == nil, !app.countries.isLoading { await app.countries.load() } }
    }

    private func row(_ item: NamedPlace) -> some View {
        Button {
            chosen = item.place.code
            dismiss()
        } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.name)
                    Text(t.level(item.place.level)).font(.note).foregroundStyle(Palette.soft)
                }
                Spacer(minLength: 0)
                Text(verbatim: Isolate.leftToRight(item.place.currency)).font(.note).foregroundStyle(Palette.soft)
                if item.place.code == chosen { Image(systemName: "checkmark").foregroundStyle(Palette.carbon).accessibilityHidden(true) }
            }
        }
        .buttonStyle(RowButton())
        .accessibilityAddTraits(item.place.code == chosen ? .isSelected : [])
        .accessibilityIdentifier("country.\(item.id)")
    }
}

private struct SignInView: View {
    @State private var email = ""
    @State private var password = ""
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        Paper {
            Title(t(.authSignin))
            EmailField(text: $email)
            PasswordField(label: .authPassword, text: $password)
        } foot: {
            FormButton(title: .authSignin, isReady: Typed.isEmail(email) && !password.isEmpty) {
                await app.signIn(email: email, password: password)
            }
        }
        .plainBar(t(.authSignin))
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
            Title(t(.authRecover))
            Text(t(.authRecoverNote)).font(.note).foregroundStyle(Palette.soft)
            EmailField(text: $email)
            CodeField(label: .backCode, text: $code)
            PasswordField(label: .authPasswordNew, text: $password, isNew: true)
        } foot: {
            FormButton(title: .authRecover, isReady: Typed.isEmail(email) && Typed.isNewPassword(password) && !Typed.text(code).isEmpty) {
                await app.recover(email: email, code: code, password: password)
            }
        }
        .plainBar(t(.authRecover))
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
            Title(t(.authInvited))
            Text(t(.authInviteNote)).font(.note).foregroundStyle(Palette.soft)
            CodeField(label: .authInviteCode, text: $code)
            NameField(text: $name)
            EmailField(text: $email)
            PasswordField(label: .authPassword, text: $password, isNew: true)
        } foot: {
            FormButton(title: .authSignup, isReady: Typed.isEmail(email) && Typed.isNewPassword(password) && !Typed.text(name).isEmpty && !Typed.text(code).isEmpty) {
                await app.accept(invitation: code, email: email, password: password, name: name)
            }
        }
        .plainBar(t(.authInvited))
    }
}

/// Shown after signing up and after recovering. The only way on is to say that the code is saved.
struct RecoveryCodeView: View {
    let code: String
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        Paper {
            Middle(symbol: "key", title: t(.codeTitle), text: t(.codeNote))
            OneTimeCode(code: code)
        } foot: {
            TaskButton(t(.codeSaved)) { await app.recoveryCodeIsSaved() }.buttonStyle(MainButton())
        }
    }
}
#endif
