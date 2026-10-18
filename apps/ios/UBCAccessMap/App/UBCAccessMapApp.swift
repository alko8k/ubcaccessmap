import SwiftUI

@main
struct UBCAccessMapApp: App {
    @State private var store = MapStore()
    @State private var location = LocationStore()
    @State private var auth = AuthStore()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
                .environment(location)
                .environment(auth)
                .tint(Theme.accent)
                // Light only for now, matching the website.
                .preferredColorScheme(.light)
        }
    }
}
