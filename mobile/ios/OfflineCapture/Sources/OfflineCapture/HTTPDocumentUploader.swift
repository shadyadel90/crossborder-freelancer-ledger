import Foundation

/// Speaks to `POST /v1/documents` in apps/api.
public struct HTTPDocumentUploader: DocumentUploader {
    private struct Failure: Decodable {
        struct Detail: Decodable { let code: String }
        let error: Detail
    }

    private let baseURL: URL
    private let tokens: TokenManager
    private let session: URLSession

    public init(baseURL: URL, tokens: TokenManager, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.tokens = tokens
        self.session = session
    }

    public func upload(_ item: OutboxItem) async throws -> UploadResult {
        var request = URLRequest(url: baseURL.appending(path: "v1/documents"))
        request.httpMethod = "POST"
        request.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        request.setValue(item.fileName, forHTTPHeaderField: "X-File-Name")
        request.setValue("Bearer \(try await tokens.accessToken())", forHTTPHeaderField: "Authorization")
        let (data, response) = try await session.upload(for: request, from: item.bytes)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        switch status {
        case 201: return .accepted
        case 409: return .duplicate
        case 422: return .refused(code: (try? JSONDecoder().decode(Failure.self, from: data).error.code) ?? "UNKNOWN")
        default: throw URLError(.badServerResponse)
        }
    }
}
