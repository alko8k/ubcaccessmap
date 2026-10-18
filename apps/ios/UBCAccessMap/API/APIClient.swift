import Foundation

/// An error the API explained itself, or a transport failure.
enum APIError: LocalizedError {
    case server(status: Int, message: String)
    case offline
    case decoding

    var errorDescription: String? {
        switch self {
        case let .server(_, message): message
        case .offline: "You're offline. This needs a connection."
        case .decoding: "Something unexpected came back from the server."
        }
    }

    var isUnauthorized: Bool {
        if case let .server(status, _) = self { return status == 401 }
        return false
    }
}

/// Talks to the same API as the website.
struct APIClient: Sendable {
    /// The live site by default. Set UAM_API_BASE (e.g. http://localhost:4000)
    /// in the scheme's environment to point the simulator at a local API.
    static let defaultBase = URL(
        string: ProcessInfo.processInfo.environment["UAM_API_BASE"] ?? "https://www.ubcaccessmap.xyz",
    )!

    /// UBC Vancouver campus bounds, the same as UBC_CAMPUS in the shared package.
    static let campusQuery = "west=-123.27&south=49.24&east=-123.22&north=49.28"

    var base: URL = defaultBase
    var session: URLSession = .shared

    func map() async throws -> MapPayload {
        try await get("/api/map?\(Self.campusQuery)")
    }

    func washroom(_ id: String) async throws -> WashroomDetail {
        try await get("/api/washrooms/\(id)")
    }

    func me() async throws -> SessionUser? {
        struct Response: Decodable { let user: SessionUser? }
        let response: Response = try await get("/api/auth/me")
        return response.user
    }

    func requestCode(email: String) async throws {
        struct Body: Encodable { let email: String }
        let _: EmptyResponse = try await send("POST", "/api/auth/request-link", body: Body(email: email))
    }

    /// Exchanges the emailed 6-digit code for a session token the app keeps.
    func verify(email: String, code: String) async throws -> (user: SessionUser, token: String) {
        struct Body: Encodable { let email: String; let code: String; let client = "ios" }
        struct Response: Decodable { let user: SessionUser; let sessionToken: String }
        let response: Response = try await send("POST", "/api/auth/verify", body: Body(email: email, code: code))
        return (response.user, response.sessionToken)
    }

    func logout() async throws {
        let _: EmptyResponse = try await send("POST", "/api/auth/logout", body: Optional<String>.none)
    }

    func rate(_ washroomId: String, _ input: UpsertRatingInput) async throws {
        let _: EmptyResponse = try await send("PUT", "/api/washrooms/\(washroomId)/rating", body: input)
    }

    func report(_ washroomId: String, type: ReportType, message: String) async throws {
        struct Body: Encodable { let type: String; let message: String }
        let _: EmptyResponse = try await send(
            "POST", "/api/washrooms/\(washroomId)/reports",
            body: Body(type: type.rawValue, message: message),
        )
    }

    // MARK: - Plumbing

    private struct EmptyResponse: Decodable {}
    private struct ErrorBody: Decodable { let error: String? }

    private func get<T: Decodable>(_ path: String) async throws -> T {
        try await perform(request(path, method: "GET"))
    }

    private func send<T: Decodable, B: Encodable>(_ method: String, _ path: String, body: B?) async throws -> T {
        var request = request(path, method: method)
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(body)
        }
        return try await perform(request)
    }

    private func request(_ path: String, method: String) -> URLRequest {
        var request = URLRequest(url: URL(string: path, relativeTo: base)!)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.timeoutInterval = 20
        if let token = Keychain.readToken() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        return request
    }

    private func perform<T: Decodable>(_ request: URLRequest) async throws -> T {
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch let error as URLError where [.notConnectedToInternet, .networkConnectionLost, .timedOut, .cannotFindHost, .cannotConnectToHost, .dataNotAllowed].contains(error.code) {
            throw APIError.offline
        }

        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let message = (try? JSONDecoder().decode(ErrorBody.self, from: data))?.error
            throw APIError.server(status: status, message: message ?? "Request failed (\(status)).")
        }
        do {
            return try JSONDecoder().decode(T.self, from: data.isEmpty ? Data("{}".utf8) : data)
        } catch {
            throw APIError.decoding
        }
    }
}
