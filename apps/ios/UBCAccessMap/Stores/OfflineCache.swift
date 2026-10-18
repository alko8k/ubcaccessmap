import Foundation

/// Keeps the last campus payload and opened washroom details on disk, so the
/// app still works in a basement with no signal.
struct OfflineCache: Sendable {
    var directory: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("OfflineCache", isDirectory: true)
    }()

    struct Stamped<T: Codable>: Codable {
        let savedAt: Date
        let value: T
    }

    func save<T: Codable>(_ value: T, as name: String) {
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let data = try JSONEncoder().encode(Stamped(savedAt: .now, value: value))
            try data.write(to: url(name), options: .atomic)
        } catch {
            // A failed cache write only costs offline support; never block the user on it.
        }
    }

    func load<T: Codable>(_ type: T.Type, name: String) -> Stamped<T>? {
        guard let data = try? Data(contentsOf: url(name)) else { return nil }
        return try? JSONDecoder().decode(Stamped<T>.self, from: data)
    }

    private func url(_ name: String) -> URL {
        directory.appendingPathComponent("\(name).json")
    }
}
