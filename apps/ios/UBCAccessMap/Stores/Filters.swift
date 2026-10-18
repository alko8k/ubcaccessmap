import Foundation

/// The same filters as the website (apps/web/src/lib/filters.ts), applied on
/// the phone so they also work offline. Matching follows /api/map exactly:
/// step-free comes from the building, the other facts from the washroom.
struct Filters: Equatable, Sendable {
    var query = ""
    var rank: RankLetter?
    var genderType: GenderType?
    var stepFreeBuildingAccess = false
    var accessibleStall = false
    var grabBars = false
    var automaticDoor = false
    var elevatorAccess = false
    var changingTable = false

    /// Refinements in effect, not counting the search text (like activeFilterCount).
    var activeCount: Int {
        [rank != nil, genderType != nil, stepFreeBuildingAccess, accessibleStall,
         grabBars, automaticDoor, elevatorAccess, changingTable].filter { $0 }.count
    }

    var hasWashroomFilter: Bool { activeCount > 0 }

    mutating func clearRefinements() {
        self = Filters(query: query)
    }

    /// The fact toggles, in the web's chip order.
    static let factToggles: [(key: WritableKeyPath<Filters, Bool>, label: String)] = [
        (\.stepFreeBuildingAccess, "Step-free"),
        (\.accessibleStall, "Accessible stall"),
        (\.grabBars, "Grab bars"),
        (\.automaticDoor, "Automatic door"),
        (\.elevatorAccess, "Elevator"),
        (\.changingTable, "Changing table"),
    ]

    func matches(building: BuildingSummary) -> Bool {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return true }
        return building.name.localizedCaseInsensitiveContains(q)
            || (building.code?.localizedCaseInsensitiveContains(q) ?? false)
    }

    func matches(washroom: WashroomSummary, building: BuildingSummary?) -> Bool {
        guard let building, matches(building: building) else { return false }
        if stepFreeBuildingAccess, building.stepFreeAccess != .yes { return false }
        if let rank, washroom.rankLetter != rank { return false }
        if let genderType, washroom.genderType != genderType { return false }
        let required: [(Bool, String)] = [
            (accessibleStall, "accessibleStall"), (grabBars, "grabBars"),
            (automaticDoor, "automaticDoor"), (elevatorAccess, "elevatorAccess"),
            (changingTable, "changingTable"),
        ]
        for (on, key) in required where on && washroom.fact(key) != .yes {
            return false
        }
        return true
    }

    /// Washrooms and buildings to show, as /api/map would return them.
    func apply(to payload: MapPayload) -> (buildings: [BuildingSummary], washrooms: [WashroomSummary]) {
        let byId = Dictionary(uniqueKeysWithValues: payload.buildings.map { ($0.id, $0) })
        let washrooms = payload.washrooms.filter { matches(washroom: $0, building: byId[$0.buildingId]) }
        let matchingIds = Set(washrooms.map(\.buildingId))
        let buildings = payload.buildings.filter {
            matches(building: $0) && (!hasWashroomFilter || matchingIds.contains($0.id))
        }
        return (buildings, washrooms)
    }
}
