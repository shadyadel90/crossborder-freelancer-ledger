#if canImport(SwiftUI) && canImport(UIKit)
import CoreText
import LedgerCore
import SwiftUI
import UIKit

/// Look 1, the same as `packages/ui/src/styles.css`: one calm ground, white cards, one slate button. No shadow, no gradient and no
/// border on a control or a card. A problem has a warm tint and is never red.
///
/// Slate blue on a value means "copied and not checked yet". Ink means that a person confirmed it. The words beside a value always
/// say the same.
enum Palette {
    static let ground = color(0xF5F7F8, 0x171B1E)
    static let sheet = color(0xFFFFFF, 0x1F2529)
    static let fill = color(0xE8EDF0, 0x283138)
    static let ink = color(0x2F3A42, 0xE4E9EC)
    /// One step darker than on the web, because Apple's audit asks for more contrast.
    static let soft = color(0x58646C, 0xAAB5BC)
    static let rule = color(0xE9EDEF, 0x2B3339)
    static let carbon = color(0x4F6C7F, 0x8FB0C4)
    static let press = color(0x587689, 0x587689)
    static let warn = color(0x7A6440, 0xD9C49B)
    static let warnFill = color(0xF3EEE4, 0x322C20)

    private static func color(_ light: UInt32, _ dark: UInt32) -> Color { Color(uiColor: pair(light, dark)) }

    static func pair(_ light: UInt32, _ dark: UInt32) -> UIColor {
        let (day, night) = (solid(light), solid(dark))
        return UIColor { $0.userInterfaceStyle == .dark ? night : day }
    }

    private static func solid(_ hex: UInt32) -> UIColor {
        UIColor(
            red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

/// Apple's smallest comfortable target.
let targetSize: CGFloat = 44
/// Buttons and fields.
let tallSize: CGFloat = 52
let corner: CGFloat = 7

/// IBM Plex Sans Arabic, which holds the Latin letters of IBM Plex Sans as well, in two weights. Every size grows with the reader's
/// own text size.
enum Letters {
    static let regular = "IBMPlexSansArabic-Regular", medium = "IBMPlexSansArabic-Medium"
    /// The font files are in this package and not in the app, so they are made known once, before the first screen.
    static let register: Void = {
        for name in [regular, medium] {
            if let url = Bundle.module.url(forResource: name, withExtension: "ttf") { CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil) }
        }
    }()
}

extension Font {
    static let figure = Font.custom(Letters.regular, size: 52, relativeTo: .largeTitle)
    static let head = Font.custom(Letters.medium, size: 28, relativeTo: .title)
    static let part = Font.custom(Letters.medium, size: 17, relativeTo: .body)
    static let text = Font.custom(Letters.regular, size: 17, relativeTo: .body)
    static let row = Font.custom(Letters.regular, size: 16, relativeTo: .callout)
    static let rowStrong = Font.custom(Letters.medium, size: 16, relativeTo: .callout)
    static let note = Font.custom(Letters.regular, size: 14, relativeTo: .footnote)
}

/// The two bars are Apple's own, in the colours and letters of the rest: flat, with one thin line.
@MainActor func paintBars() {
    let ink = Palette.pair(0x2F3A42, 0xE4E9EC), soft = Palette.pair(0x58646C, 0xAAB5BC), ground = Palette.pair(0xF5F7F8, 0x171B1E)
    let top = UINavigationBarAppearance()
    top.configureWithOpaqueBackground()
    top.backgroundColor = ground
    top.shadowColor = .clear
    UINavigationBar.appearance().standardAppearance = top
    UINavigationBar.appearance().scrollEdgeAppearance = top
    UINavigationBar.appearance().compactAppearance = top
    let bottom = UITabBarAppearance()
    bottom.configureWithOpaqueBackground()
    bottom.backgroundColor = ground
    bottom.shadowColor = Palette.pair(0xE9EDEF, 0x2B3339)
    for item in [bottom.stackedLayoutAppearance, bottom.inlineLayoutAppearance, bottom.compactInlineLayoutAppearance] {
        item.normal.iconColor = soft
        item.selected.iconColor = ink
        if let font = UIFont(name: Letters.regular, size: 12) { item.normal.titleTextAttributes = [.font: font, .foregroundColor: soft] }
        if let font = UIFont(name: Letters.medium, size: 12) { item.selected.titleTextAttributes = [.font: font, .foregroundColor: ink] }
    }
    UITabBar.appearance().standardAppearance = bottom
    UITabBar.appearance().scrollEdgeAppearance = bottom
}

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
            .font(.rowStrong)
            .multilineTextAlignment(.center)
            // White on a faded slate would be too faint to read.
            .foregroundStyle(isEnabled ? .white : Palette.ink)
            .padding(.horizontal, 20)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: tallSize)
            .background(isEnabled ? Palette.press.opacity(configuration.isPressed ? 0.85 : 1) : Palette.fill, in: .rect(cornerRadius: corner))
            .contentShape(.rect)
    }
}

/// The second action: words under the button, with no box.
struct QuietButton: ButtonStyle {
    var color = Palette.soft
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.row)
            .multilineTextAlignment(.center)
            .foregroundStyle(color)
            .frame(maxWidth: .infinity, minHeight: targetSize)
            .opacity(isEnabled ? (configuration.isPressed ? 0.6 : 1) : 0.5)
            .contentShape(.rect)
    }
}

/// An action that is one row of a card.
struct RowButton: ButtonStyle {
    var color = Palette.ink

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.row)
            .multilineTextAlignment(.leading)
            .foregroundStyle(color)
            .padding(.horizontal, 20)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
            .opacity(configuration.isPressed ? 0.6 : 1)
            .contentShape(.rect)
    }
}

/// One of two or three answers beside each other. VoiceOver says which one is selected.
struct ChoiceButton: ButtonStyle {
    let isChosen: Bool

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(isChosen ? .rowStrong : .row)
            .multilineTextAlignment(.center)
            .foregroundStyle(isChosen ? .white : Palette.ink)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: tallSize)
            .background(isChosen ? Palette.press : Palette.fill, in: .rect(cornerRadius: corner))
            .contentShape(.rect)
    }
}

/// One screen: what it is about, and at the bottom what can be done. With very large text the buttons scroll with the rest, because
/// a fixed row of them would leave no room to read.
struct Paper<Content: View, Foot: View>: View {
    @ViewBuilder let content: Content
    @ViewBuilder let foot: Foot
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                content
                if size.isAccessibilitySize { actions }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 24)
            .padding(.top, 16)
            .padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Palette.ground)
        .safeAreaInset(edge: .top, spacing: 0) { Palette.ground.frame(height: 1).background(Palette.ground).accessibilityHidden(true) } // what scrolls away does not show behind the clock
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if !size.isAccessibilitySize && Foot.self != EmptyView.self {
                actions.padding(.horizontal, 24).padding(.vertical, 8).frame(maxWidth: .infinity).background(Palette.ground)
                    .accessibilityElement(children: .contain).accessibilityIdentifier("foot")
            }
        }
        .font(.text)
        .foregroundStyle(Palette.ink)
    }

    private var actions: some View { VStack(spacing: 4) { foot } }
}

extension Paper where Foot == EmptyView {
    init(@ViewBuilder content: () -> Content) { self.init(content: content, foot: { EmptyView() }) }
}

/// White, with small corners. A thin line goes between its rows.
struct Card<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) { content }
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Palette.sheet, in: .rect(cornerRadius: corner))
    }
}

/// Two parts beside each other, or one above the other when they need the room. They stay the same two views either way, so
/// nothing is made again when the text grows.
struct Beside: Layout {
    var spacing: CGFloat = 12
    var gap: CGFloat = 2

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard subviews.count == 2 else { return subviews.first?.sizeThatFits(proposal) ?? .zero }
        let plan = measure(proposal.width, subviews)
        return CGSize(width: plan.width, height: plan.height)
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard subviews.count == 2 else { subviews.first?.place(at: bounds.origin, proposal: proposal); return }
        let plan = measure(bounds.width, subviews), narrow = ProposedViewSize(width: bounds.width, height: nil)
        if plan.isBeside {
            let line = bounds.minY + max(plan.first[.firstTextBaseline], plan.second[.firstTextBaseline])
            subviews[0].place(at: CGPoint(x: bounds.minX, y: line - plan.first[.firstTextBaseline]), proposal: .unspecified)
            subviews[1].place(at: CGPoint(x: bounds.maxX - plan.second.width, y: line - plan.second[.firstTextBaseline]), proposal: .unspecified)
        } else {
            subviews[0].place(at: bounds.origin, proposal: narrow)
            subviews[1].place(at: CGPoint(x: bounds.minX, y: bounds.minY + plan.first.height + gap), proposal: narrow)
        }
    }
    private func measure(_ width: CGFloat?, _ subviews: Subviews) -> (isBeside: Bool, width: CGFloat, height: CGFloat, first: ViewDimensions, second: ViewDimensions) {
        let a = subviews[0].dimensions(in: .unspecified), b = subviews[1].dimensions(in: .unspecified), natural = a.width + spacing + b.width
        let room = width.flatMap { $0.isFinite ? $0 : nil } ?? natural
        if natural <= room {
            let above = max(a[.firstTextBaseline], b[.firstTextBaseline]), below = max(a.height - a[.firstTextBaseline], b.height - b[.firstTextBaseline])
            return (true, room, above + below, a, b)
        }
        let narrow = ProposedViewSize(width: room, height: nil), c = subviews[0].dimensions(in: narrow), d = subviews[1].dimensions(in: narrow)
        return (false, room, c.height + gap + d.height, c, d)
    }
}

struct Rule: View {
    var body: some View { Palette.rule.frame(height: 1).padding(.horizontal, 20).accessibilityHidden(true) }
}

/// The rows of a list in one card.
struct Rows<Item: Identifiable, Row: View>: View {
    let items: [Item]
    @ViewBuilder let row: (Item) -> Row

    var body: some View {
        Group {
            // A short list is made all at once, so that its rows keep their place when the text size changes.
            if items.count > 60 { LazyVStack(alignment: .leading, spacing: 0) { rows } } else { VStack(alignment: .leading, spacing: 0) { rows } }
        }
        .background(Palette.sheet, in: .rect(cornerRadius: corner))
    }

    private var rows: some View {
        ForEach(items) { item in
            if item.id != items.first?.id { Rule() }
            row(item)
        }
    }
}

/// A row that opens another screen.
struct Go<Value: Hashable, Label: View>: View {
    let value: Value
    @ViewBuilder let label: Label

    var body: some View {
        NavigationLink(value: value) {
            HStack(spacing: 12) {
                label.frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.forward").font(.note).foregroundStyle(Palette.soft).accessibilityHidden(true)
            }
            .multilineTextAlignment(.leading)
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
            .frame(minHeight: 64)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}

extension Go where Label == Text {
    init(_ text: String, value: Value) { self.init(value: value) { Text(text).font(.row) } }
}

/// The title of a screen, said by the screen itself. The bar above holds only the way back.
struct Title: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text).font(.head).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
    }
}

/// A heading between two parts of a screen.
struct PartTitle: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text)
            .font(.note)
            .foregroundStyle(Palette.soft)
            .accessibilityAddTraits(.isHeader)
    }
}

extension View {
    /// The bar above a screen that was opened: the way back and nothing else.
    func plainBar(_ title: String) -> some View {
        navigationTitle(Text(verbatim: title)).navigationBarTitleDisplayMode(.inline).toolbarRole(.editor)
            .toolbar { ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1).accessibilityHidden(true) } }
    }
    /// The white box of a field. Every box on a screen has the same height.
    func box() -> some View {
        font(.text).padding(.horizontal, 16).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: tallSize, alignment: .leading)
            .background(Palette.sheet, in: .rect(cornerRadius: corner))
    }
}
#endif
