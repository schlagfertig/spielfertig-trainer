import SwiftUI

// Dieselben Farben wie die iPhone-App (src/styles.css). Gold nur für die Eins und „Ziel“.

enum Theme {
    static let ink = Color(red: 22.0 / 255, green: 26.0 / 255, blue: 29.0 / 255)       // #161A1D
    static let teal = Color(red: 92.0 / 255, green: 200.0 / 255, blue: 184.0 / 255)    // #5CC8B8
    static let gold = Color(red: 232.0 / 255, green: 184.0 / 255, blue: 75.0 / 255)    // #E8B84B
    static let gray = Color(red: 138.0 / 255, green: 150.0 / 255, blue: 156.0 / 255)   // #8A969C
    static let line = Color(red: 47.0 / 255, green: 56.0 / 255, blue: 61.0 / 255)      // #2F383D
    static let onTeal = Color(red: 6.0 / 255, green: 18.0 / 255, blue: 15.0 / 255)     // #06120F
}

enum PracticeMode: String, CaseIterable, Identifiable {
    case hold
    case ramp
    case noClick

    var id: String { rawValue }

    var title: String {
        switch self {
        case .hold: return "Halten"
        case .ramp: return "Steigern"
        case .noClick: return "NoClick"
        }
    }

    var longTitle: String {
        switch self {
        case .hold: return "Tempo halten"
        case .ramp: return "Tempo steigern"
        case .noClick: return "NoClick"
        }
    }
}
