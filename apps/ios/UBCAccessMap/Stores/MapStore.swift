import CoreLocation
import Foundation
import Observation

/// Campus data, filters, and what's selected. The whole campus is fetched once
/// and filtered on the phone, which keeps filters instant and working offline.
@Observable
@MainActor
final class MapStore {
    enum LoadState: Equatable {
        case loading, loaded, failed(String)
    }

    enum Sort: String, CaseIterable, Identifiable {
        case nearest = "Nearest"
        case rank = "Best rank"
        case name = "Name"
        var id: String { rawValue }
    }

    var api = APIClient()
    var cache = OfflineCache()

    private(set) var payload: MapPayload?
    private(set) var state: LoadState = .loading
    /// When the data on screen came from the offline cache, when it was saved.
    private(set) var offlineSince: Date?

    var filters = Filters()
    var sort: Sort = .nearest
    var selectedBuildingId: String?
    var selectedWashroomId: String?
    /// Set from the map or a list row; drives highlighting and VoiceOver focus.
    var hoveredBuildingId: String?

    // MARK: Loading

    func load() async {
        if payload == nil {
            state = .loading
        }
        do {
            let fresh = try await api.map()
            payload = fresh
            offlineSince = nil
            state = .loaded
            cache.save(fresh, as: "map")
        } catch {
            if let cached = cache.load(MapPayload.self, name: "map") {
                payload = cached.value
                offlineSince = cached.savedAt
                state = .loaded
            } else {
                state = .failed((error as? LocalizedError)?.errorDescription ?? "Couldn’t load washrooms.")
            }
        }
    }

    #if DEBUG
    /// Lets unit tests load fixture data without the network.
    func setPayloadForTesting(_ payload: MapPayload) {
        self.payload = payload
        state = .loaded
    }
    #endif

    // MARK: Derived data

    var visible: (buildings: [BuildingSummary], washrooms: [WashroomSummary]) {
        guard let payload else { return ([], []) }
        return filters.apply(to: payload)
    }

    var allBuildings: [BuildingSummary] { payload?.buildings ?? [] }

    func building(_ id: String?) -> BuildingSummary? {
        guard let id else { return nil }
        return payload?.buildings.first { $0.id == id }
    }

    func washroom(_ id: String?) -> WashroomSummary? {
        guard let id else { return nil }
        return payload?.washrooms.first { $0.id == id }
    }

    var mappedBuildingCount: Int {
        visible.buildings.filter { $0.washroomCount > 0 }.count
    }

    /// Washrooms in the current filters, ordered by the chosen sort. Nearest
    /// falls back to best rank until the phone knows where it is.
    func sortedWashrooms(from location: CLLocation?) -> [WashroomSummary] {
        let washrooms = visible.washrooms
        switch sort {
        case .nearest:
            guard let location else { return washrooms.sorted(by: Self.byRank) }
            return washrooms.sorted {
                distance(to: $0, from: location) < distance(to: $1, from: location)
            }
        case .rank:
            return washrooms.sorted(by: Self.byRank)
        case .name:
            return washrooms.sorted { $0.name.localizedCompare($1.name) == .orderedAscending }
        }
    }

    /// The closest washroom that passes the current filters.
    func nearest(from location: CLLocation?) -> WashroomSummary? {
        guard let location else { return nil }
        return visible.washrooms.min {
            distance(to: $0, from: location) < distance(to: $1, from: location)
        }
    }

    /// Straight-line metres from the phone to the washroom's building.
    func distance(to washroom: WashroomSummary, from location: CLLocation) -> CLLocationDistance {
        CLLocation(latitude: washroom.latitude, longitude: washroom.longitude).distance(from: location)
    }

    private static func byRank(_ a: WashroomSummary, _ b: WashroomSummary) -> Bool {
        switch (a.rankLetter, b.rankLetter) {
        case let (x?, y?) where x != y: return x < y
        case (_?, nil): return true
        case (nil, _?): return false
        default: return a.name.localizedCompare(b.name) == .orderedAscending
        }
    }

    // MARK: Selection

    /// Selecting a washroom also selects its building, so the map can show
    /// where it is (the same rule as the web).
    func selectWashroom(_ id: String) {
        selectedBuildingId = washroom(id)?.buildingId ?? selectedBuildingId
        selectedWashroomId = id
    }

    func selectBuilding(_ id: String) {
        selectedBuildingId = id
        selectedWashroomId = nil
    }

    /// Closing a washroom steps back to its building.
    func closeWashroom() {
        selectedWashroomId = nil
    }

    func clearSelection() {
        selectedWashroomId = nil
        selectedBuildingId = nil
    }
}

extension CLLocationDistance {
    /// "120 m" or "1.2 km", for rows and the nearest card.
    var walkingLabel: String {
        self < 1000 ? "\(Int((self / 10).rounded()) * 10) m" : String(format: "%.1f km", self / 1000)
    }
}
