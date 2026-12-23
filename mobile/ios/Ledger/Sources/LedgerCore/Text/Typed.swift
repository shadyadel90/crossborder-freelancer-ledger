import Foundation

/// Tidies what a person typed before it is sent. It never guesses what a number means.
public enum Typed {
    /// An Arabic keyboard types Arabic digits and its own decimal mark, and the server reads Western
    /// ones. A comma is left in place, because it means thousands in one country and decimals in
    /// another. The server refuses it and the person decides.
    public static func number(_ text: String) -> String {
        var result = ""
        for scalar in text.unicodeScalars {
            switch scalar.value {
            case 0x0660...0x0669: result.append(String(scalar.value - 0x0660))
            case 0x06F0...0x06F9: result.append(String(scalar.value - 0x06F0))
            case 0x066B: result.append(".")
            default:
                if scalar.properties.isWhitespace || scalar.properties.generalCategory == .format { continue }
                result.unicodeScalars.append(scalar)
            }
        }
        return result
    }

    public static func text(_ text: String) -> String {
        text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    public static func isEmail(_ text: String) -> Bool {
        text.contains(#/^\s*[^\s@]+@[^\s@]+\.[^\s@]+\s*$/#)
    }

    /// The server counts characters the way JSON does. Counting scalars gives the same answer.
    public static func isNewPassword(_ text: String) -> Bool {
        (10...200).contains(text.unicodeScalars.count)
    }
}
