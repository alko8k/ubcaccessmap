import CoreLocation
import XCTest
@testable import UBCAccessMap

/// Fixtures are trimmed copies of real /api/map and /api/washrooms/:id
/// responses, so a schema change on the server shows up here first.
final class ModelAndFilterTests: XCTestCase {
    private func fixture(_ name: String) throws -> Data {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: name, withExtension: "json"))
        return try Data(contentsOf: url)
    }

    private func payload() throws -> MapPayload {
        try JSONDecoder().decode(MapPayload.self, from: fixture("map"))
    }

    func testDecodesTheLiveMapPayload() throws {
        let map = try payload()
        XCTAssertEqual(map.buildings.count, 6)
        XCTAssertEqual(map.washrooms.count, 4)
        let life = try XCTUnwrap(map.buildings.first { $0.code == "LIFE" })
        XCTAssertNotNil(life.heightM)
        XCTAssertEqual(life.footprint?.type, "Polygon")
        XCTAssertFalse(life.footprint?.polygons.first?.first?.isEmpty ?? true)
    }

    func testDecodesWashroomDetail() throws {
        let detail = try JSONDecoder().decode(WashroomDetail.self, from: fixture("washroom"))
        XCTAssertEqual(detail.buildingCode, "IBLC")
        XCTAssertEqual(detail.genderType, .allGender)
        XCTAssertFalse(detail.attributes.isEmpty)
    }

    func testFiltersMatchTheServerRules() throws {
        let map = try payload()

        var filters = Filters()
        XCTAssertEqual(filters.apply(to: map).washrooms.count, 4)
        XCTAssertEqual(filters.apply(to: map).buildings.count, 6, "No filters: every building shows")

        filters.grabBars = true
        let grab = filters.apply(to: map)
        XCTAssertEqual(grab.washrooms.count, 3)
        XCTAssertTrue(grab.washrooms.allSatisfy { $0.fact("grabBars") == .yes })
        XCTAssertEqual(Set(grab.buildings.map(\.id)), Set(grab.washrooms.map(\.buildingId)),
                       "With a washroom filter, only buildings with a match show")

        filters = Filters(genderType: .allGender)
        XCTAssertEqual(filters.apply(to: map).washrooms.count, 2)

        filters = Filters(query: "life")
        let life = filters.apply(to: map)
        XCTAssertEqual(life.buildings.map(\.code), ["LIFE"])
        XCTAssertEqual(life.washrooms.count, 1)
    }

    func testStepFreeComesFromTheBuilding() throws {
        let map = try payload()
        let filters = Filters(stepFreeBuildingAccess: true)
        let result = filters.apply(to: map)
        let byId = Dictionary(uniqueKeysWithValues: map.buildings.map { ($0.id, $0) })
        XCTAssertTrue(result.washrooms.allSatisfy { byId[$0.buildingId]?.stepFreeAccess == .yes })
    }

    func testActiveCountIgnoresTheSearchText() {
        var filters = Filters(query: "nest", rank: .A, grabBars: true)
        XCTAssertEqual(filters.activeCount, 2)
        filters.clearRefinements()
        XCTAssertEqual(filters, Filters(query: "nest"))
    }

    func testTagLabelsAndOrderMatchTheWeb() {
        XCTAssertEqual(RatingTag.allCases.map(\.rawValue),
                       ["clean", "private", "usually-available", "well-stocked", "quiet", "busy", "needs-maintenance"])
        XCTAssertEqual(RatingTag.usuallyAvailable.label, "Usually available")
    }

    @MainActor
    func testNearestHonoursFiltersAndDistance() throws {
        let store = MapStore()
        let map = try payload()
        store.setPayloadForTesting(map)

        let esb = try XCTUnwrap(map.washrooms.first { $0.buildingCode == "ESB" })
        let here = CLLocation(latitude: esb.latitude, longitude: esb.longitude)
        XCTAssertEqual(store.nearest(from: here)?.id, esb.id)

        // ESB's washroom is women's; asking for all-gender must skip it.
        store.filters.genderType = .allGender
        XCTAssertNotEqual(store.nearest(from: here)?.id, esb.id)
        XCTAssertEqual(store.nearest(from: here)?.genderType, .allGender)

        store.sort = .nearest
        let sorted = store.sortedWashrooms(from: here)
        let distances = sorted.map { store.distance(to: $0, from: here) }
        XCTAssertEqual(distances, distances.sorted())
    }

    @MainActor
    func testSelectingAWashroomSelectsItsBuilding() throws {
        let store = MapStore()
        let map = try payload()
        store.setPayloadForTesting(map)
        let washroom = try XCTUnwrap(map.washrooms.first)
        store.selectWashroom(washroom.id)
        XCTAssertEqual(store.selectedBuildingId, washroom.buildingId)
        store.closeWashroom()
        XCTAssertNil(store.selectedWashroomId)
        XCTAssertEqual(store.selectedBuildingId, washroom.buildingId, "Closing steps back to the building")
    }

    func testDistanceLabels() {
        XCTAssertEqual(CLLocationDistance(124).walkingLabel, "120 m")
        XCTAssertEqual(CLLocationDistance(1460).walkingLabel, "1.5 km")
    }
}

final class StorageTests: XCTestCase {
    func testOfflineCacheRoundTrip() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let cache = OfflineCache(directory: dir)
        cache.save(["a", "b"], as: "sample")
        let loaded = try XCTUnwrap(cache.load([String].self, name: "sample"))
        XCTAssertEqual(loaded.value, ["a", "b"])
        XCTAssertLessThan(abs(loaded.savedAt.timeIntervalSinceNow), 5)
        XCTAssertNil(cache.load([String].self, name: "missing"))
    }

    func testKeychainRoundTrip() {
        Keychain.deleteToken()
        XCTAssertNil(Keychain.readToken())
        XCTAssertTrue(Keychain.saveToken("abc123"))
        XCTAssertEqual(Keychain.readToken(), "abc123")
        XCTAssertTrue(Keychain.saveToken("replaced"))
        XCTAssertEqual(Keychain.readToken(), "replaced")
        Keychain.deleteToken()
        XCTAssertNil(Keychain.readToken())
    }
}
