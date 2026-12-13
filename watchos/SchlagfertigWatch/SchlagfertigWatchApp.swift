import SwiftUI

// Begleit-App zur iPhone-App de.schlagfertig.app. Siehe docs/WATCHOS.md.

@main
struct SchlagfertigWatchApp: App {
    init() {
        SFFont.register()
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
