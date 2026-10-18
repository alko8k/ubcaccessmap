import Foundation

/*
 * Codable mirrors of the API's Zod schemas in packages/shared/src/schemas.ts.
 * Keep the two in step: the decoding tests run against fixtures captured from
 * the live API, so a drifted field fails a test rather than a user's screen.
 */

enum FactState: String, Codable, Sendable {
    case yes, no, unknown
}

enum GenderType: String, Codable, CaseIterable, Sendable {
    case mens, womens
    case allGender = "all_gender"
    case `private`

    /// Same wording as the web's genderLabel().
    var label: String {
        switch self {
        case .allGender: "All-gender"
        case .private: "Private / single occupancy"
        case .womens: "Women’s"
        case .mens: "Men’s"
        }
    }

    /// Shorter wording for filter menus.
    var shortLabel: String {
        switch self {
        case .private: "Private"
        default: label
        }
    }
}

enum RankLetter: String, Codable, CaseIterable, Sendable, Comparable {
    case S, A, B, C, D

    static func < (lhs: RankLetter, rhs: RankLetter) -> Bool {
        allCases.firstIndex(of: lhs)! < allCases.firstIndex(of: rhs)!
    }
}

enum RatingTag: String, Codable, CaseIterable, Sendable {
    // Same order as RATING_TAGS in packages/shared/src/constants.ts.
    case clean
    case `private`
    case usuallyAvailable = "usually-available"
    case wellStocked = "well-stocked"
    case quiet
    case busy
    case needsMaintenance = "needs-maintenance"

    /// "usually-available" → "Usually available", like the web's tagLabel().
    var label: String {
        let words = rawValue.replacingOccurrences(of: "-", with: " ")
        return words.prefix(1).uppercased() + words.dropFirst()
    }
}

struct AccessibilityAttribute: Codable, Hashable, Sendable {
    let key: String
    let value: FactState
    let source: String?
    let confidence: String?
    let lastVerifiedAt: String?
}

/// A GeoJSON Polygon or MultiPolygon footprint, kept as raw coordinates.
struct Footprint: Codable, Hashable, Sendable {
    let type: String
    /// Polygon: [ring][point][lng, lat]. MultiPolygon is flattened to its polygons.
    let polygons: [[[[Double]]]]

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        type = try container.decode(String.self, forKey: .type)
        switch type {
        case "Polygon":
            polygons = [try container.decode([[[Double]]].self, forKey: .coordinates)]
        case "MultiPolygon":
            polygons = try container.decode([[[[Double]]]].self, forKey: .coordinates)
        default:
            polygons = []
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(type, forKey: .type)
        if type == "MultiPolygon" {
            try container.encode(polygons, forKey: .coordinates)
        } else {
            try container.encode(polygons.first ?? [], forKey: .coordinates)
        }
    }

    private enum CodingKeys: String, CodingKey { case type, coordinates }
}

struct BuildingSummary: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let sourceId: String
    let name: String
    let code: String?
    let centroidLat: Double
    let centroidLng: Double
    let footprint: Footprint?
    let heightM: Double?
    let stepFreeAccess: FactState
    let hours: String?
    let washroomCount: Int
    let bestRank: RankLetter?
}

struct WashroomSummary: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let buildingId: String
    let buildingName: String
    let buildingCode: String?
    let name: String
    let floor: String
    let directions: String
    let genderType: GenderType
    let hours: String?
    let latitude: Double
    let longitude: Double
    let voteCount: Int
    let bayesianScore: Double?
    let rankLetter: RankLetter?
    let confidence: String
    let attributes: [AccessibilityAttribute]

    func fact(_ key: String) -> FactState {
        attributes.first { $0.key == key }?.value ?? .unknown
    }
}

struct MapPayload: Codable, Sendable {
    let buildings: [BuildingSummary]
    let washrooms: [WashroomSummary]
}

struct RatingBreakdown: Codable, Hashable, Sendable {
    let cleanliness: Double?
    let privacy: Double?
    let availability: Double?
    let overall: Double?
}

struct ViewerRating: Codable, Hashable, Sendable {
    let cleanliness: Int
    let privacy: Int
    let availability: Int
    let overall: Int
    let tags: [RatingTag]
}

struct WashroomDetail: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let buildingId: String
    let buildingName: String
    let buildingCode: String?
    let name: String
    let floor: String
    let directions: String
    let genderType: GenderType
    let hours: String?
    let latitude: Double
    let longitude: Double
    let voteCount: Int
    let bayesianScore: Double?
    let rankLetter: RankLetter?
    let confidence: String
    let attributes: [AccessibilityAttribute]
    let buildingStepFreeAccess: FactState
    let buildingHours: String?
    let lastVerifiedAt: String?
    let attributeSource: String?
    let breakdown: RatingBreakdown
    let viewerRating: ViewerRating?
}

struct SessionUser: Codable, Hashable, Sendable {
    let id: String
    let displayName: String
    let role: String
    let emailDomain: String
}

struct UpsertRatingInput: Codable, Sendable {
    var cleanliness = 3
    var privacy = 3
    var availability = 3
    var overall = 3
    var tags: [RatingTag] = []
}

enum ReportType: String, Codable, CaseIterable, Identifiable, Sendable {
    case incorrectAccess = "incorrect_access"
    case closed, directions, other

    var id: String { rawValue }

    var label: String {
        switch self {
        case .incorrectAccess: "An accessibility fact is wrong"
        case .closed: "Closed or unavailable"
        case .directions: "Directions need an update"
        case .other: "Something else"
        }
    }
}

/// The accessibility facts, labelled as on the web detail panel.
enum AccessibilityKey: String, CaseIterable, Sendable {
    case stepFreeBuildingAccess, accessibleStall, grabBars, transferSpace
    case accessibleSink, automaticDoor, changingTable, elevatorAccess

    var label: String {
        switch self {
        case .stepFreeBuildingAccess: "Step-free building access"
        case .accessibleStall: "Accessible stall"
        case .grabBars: "Grab bars"
        case .transferSpace: "Transfer space"
        case .accessibleSink: "Accessible sink"
        case .automaticDoor: "Automatic / power door"
        case .changingTable: "Changing table"
        case .elevatorAccess: "Elevator to this floor"
        }
    }
}
