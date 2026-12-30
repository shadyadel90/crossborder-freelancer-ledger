import Foundation

public enum ServerAddress {
    /// The password and the token go here, so only a debug build may use plain http, for a server on the same machine or network.
    public static func url(_ text: String, isDebug: Bool) -> URL? {
        guard let url = URL(string: text), let host = url.host, !host.isEmpty else { return nil }
        let scheme = url.scheme?.lowercased()
        return scheme == "https" || (isDebug && scheme == "http") ? url : nil
    }
}
