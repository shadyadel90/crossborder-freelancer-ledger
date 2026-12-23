#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import SwiftUI
import UIKit

/// The colours of `apps/demo/src/styles.css`, each with a light and a dark value.
///
/// Carbon blue is the one accent. On a value it means "copied and not checked yet". Ink means that a
/// person confirmed it. The words beside a value always say the same.
enum Palette {
    static let sheet = color(0xFFFFFF, 0x1C2021)
    static let desk = color(0xECEEEE, 0x131617)
    static let ink = color(0x1B2022, 0xE8EBEB)
    static let soft = color(0x535C60, 0xA7AFB2)
    static let rule = color(0xD3D8D9, 0x343A3C)
    static let edge = color(0x87929A, 0x6D787D)
    static let carbon = color(0x17598A, 0x86BDE4)
    static let press = color(0x17598A, 0x2A6D9F)
    static let stop = color(0xA1342B, 0xEB9A90)
    static let good = color(0x2B6A4D, 0x8CC5A8)

    private static func color(_ light: UInt32, _ dark: UInt32) -> Color {
        let (day, night) = (solid(light), solid(dark))
        return Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? night : day })
    }

    private static func solid(_ hex: UInt32) -> UIColor {
        UIColor(
            red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

/// Apple's smallest comfortable target.
let targetSize: CGFloat = 44

private struct WordingKey: EnvironmentKey {
    static let defaultValue = Wording(.english)
}

extension EnvironmentValues {
    var wording: Wording {
        get { self[WordingKey.self] }
        set { self[WordingKey.self] = newValue }
    }
}

/// The one main action of a screen.
struct MainButton: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .fontWeight(.semibold)
            .multilineTextAlignment(.center)
            .foregroundStyle(.white)
            .padding(.horizontal, 18)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: targetSize)
            .background(Palette.press, in: .rect(cornerRadius: 6))
            .opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.5)
            .contentShape(.rect)
    }
}

/// Any other action. Underlined, so it does not look like a copied value.
struct QuietButton: ButtonStyle {
    var color = Palette.carbon
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .underline()
            .foregroundStyle(color)
            .frame(minHeight: targetSize)
            .opacity(isEnabled ? (configuration.isPressed ? 0.6 : 1) : 0.5)
            .contentShape(.rect)
    }
}

/// A white sheet with ruled lines. Every screen is one, so there are no cards.
struct Paper<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        List {
            content
                .listRowBackground(Palette.sheet)
                .listRowSeparatorTint(Palette.rule)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Palette.sheet)
        .foregroundStyle(Palette.ink)
        .scrollDismissesKeyboard(.interactively)
    }
}

/// A heading between two parts of a sheet.
struct PartTitle: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text)
            .font(.headline)
            .foregroundStyle(Palette.ink)
            .textCase(nil)
            .padding(.top, 8)
            .accessibilityAddTraits(.isHeader)
    }
}
#endif
