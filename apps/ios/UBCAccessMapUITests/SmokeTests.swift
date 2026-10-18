import XCTest

/// Launches against the live API: opens the nearest washroom and checks its
/// details render. Run with a simulated location on campus.
final class SmokeTests: XCTestCase {
    func testOpenNearestWashroomShowsFacts() throws {
        let app = XCUIApplication()
        app.launch()

        let nearest = app.buttons.containing(NSPredicate(format: "label CONTAINS[c] 'Nearest'")).firstMatch
        XCTAssertTrue(nearest.waitForExistence(timeout: 20), "The nearest-washroom card appears once data and location load")
        nearest.tap()

        XCTAssertTrue(app.staticTexts["Accessibility facts"].waitForExistence(timeout: 15))
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "washroom-detail"
        shot.lifetime = .keepAlways
        add(shot)

        let search = app.textFields["Search campus"]
        XCTAssertTrue(search.exists)
    }
}
