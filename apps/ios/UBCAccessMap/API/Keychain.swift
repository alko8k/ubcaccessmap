import Foundation
import Security

/// The session token lives in the Keychain, never in UserDefaults or on disk.
enum Keychain {
    private static let service = "xyz.ubcaccessmap.app.session"
    private static let account = "session-token"

    static func readToken() -> String? {
        var result: AnyObject?
        let status = SecItemCopyMatching(
            baseQuery.merging([
                kSecReturnData as String: true,
                kSecMatchLimit as String: kSecMatchLimitOne,
            ]) { $1 } as CFDictionary,
            &result,
        )
        guard status == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    @discardableResult
    static func saveToken(_ token: String) -> Bool {
        deleteToken()
        let status = SecItemAdd(
            baseQuery.merging([
                kSecValueData as String: Data(token.utf8),
                kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock,
            ]) { $1 } as CFDictionary,
            nil,
        )
        return status == errSecSuccess
    }

    static func deleteToken() {
        SecItemDelete(baseQuery as CFDictionary)
    }

    private static var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }
}
