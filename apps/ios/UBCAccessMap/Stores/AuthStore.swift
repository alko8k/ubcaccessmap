import Foundation
import Observation

/// Who is signed in. Sign-in is by a 6-digit code emailed to a UBC address.
@Observable
@MainActor
final class AuthStore {
    private(set) var user: SessionUser?
    var api = APIClient()

    func refresh() async {
        guard Keychain.readToken() != nil else {
            user = nil
            return
        }
        do {
            user = try await api.me()
            if user == nil { Keychain.deleteToken() }
        } catch let error as APIError where error.isUnauthorized {
            Keychain.deleteToken()
            user = nil
        } catch {
            // Offline: keep whoever was signed in.
        }
    }

    func requestCode(email: String) async throws {
        try await api.requestCode(email: email.trimmingCharacters(in: .whitespaces).lowercased())
    }

    func verify(email: String, code: String) async throws {
        let result = try await api.verify(
            email: email.trimmingCharacters(in: .whitespaces).lowercased(),
            code: code.filter(\.isNumber),
        )
        Keychain.saveToken(result.token)
        user = result.user
    }

    func signOut() async {
        try? await api.logout()
        Keychain.deleteToken()
        user = nil
    }
}
