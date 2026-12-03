import SwiftUI

// Dieselben Farben wie die iPhone-App (src/styles.css). Gold nur sparsam: die laufende Eins.

enum Theme {
    static let ink = Color(red: 22.0 / 255, green: 26.0 / 255, blue: 29.0 / 255)       // #161A1D Anthrazit
    static let teal = Color(red: 92.0 / 255, green: 200.0 / 255, blue: 184.0 / 255)    // #5CC8B8
    static let gold = Color(red: 232.0 / 255, green: 184.0 / 255, blue: 75.0 / 255)    // #E8B84B
    static let gray = Color(red: 138.0 / 255, green: 150.0 / 255, blue: 156.0 / 255)   // #8A969C
    static let line = Color(red: 47.0 / 255, green: 56.0 / 255, blue: 61.0 / 255)      // #2F383D
    static let onTeal = Color(red: 6.0 / 255, green: 18.0 / 255, blue: 15.0 / 255)     // #06120F
}

/// Taktarten auf der Uhr. Ein Druck auf die Taktart schaltet weiter.
enum Meter: Int, CaseIterable, Identifiable {
    case twoFour = 2
    case threeFour = 3
    case fourFour = 4
    case fiveFour = 5

    var id: Int { rawValue }
    var beats: Int { rawValue }
    var label: String { "\(rawValue)/4" }

    var next: Meter {
        let all = Meter.allCases
        let index = all.firstIndex(of: self) ?? 0
        return all[(index + 1) % all.count]
    }
}

enum Tempo {
    /// Wie das SpinDial auf dem iPhone.
    static let range = 30 ... 260
    static let fallback = 80

    static func clamp(_ value: Int) -> Int {
        min(range.upperBound, max(range.lowerBound, value))
    }
}
