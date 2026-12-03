import Foundation
import WatchKit

// Hält die App vorne und wach, solange das Metronom läuft.
//
// Warum WKExtendedRuntimeSession (Sitzungsart „mindfulness“, Info.plist WKBackgroundModes):
// - Senkt man das Handgelenk, bleibt die App die vorderste App und läuft weiter.
//   Klopfen und Ton gehen weiter, der Bildschirm dimmt nur (Always-On) statt zur Uhr zu springen.
//   Hebt man das Handgelenk, ist sofort wieder das Metronom zu sehen.
// - Bis zu 1 Stunde pro Sitzung, das reicht für eine Übe-Einheit. Danach Start erneut drücken.
// - Kein HealthKit nötig: keine Health-Freigabe, kein Zusatzrecht an der App-ID, keine
//   Workout-Aufzeichnung in der Fitness-App. HKWorkoutSession wäre nur für echtes Training gedacht.
// Den Bildschirm dauerhaft hell halten kann keine Uhr-App; das entscheidet watchOS.

final class AwakeSession: NSObject, WKExtendedRuntimeSessionDelegate {
    private var session: WKExtendedRuntimeSession?
    private var started = false

    /// Wird aufgerufen, wenn eine laufende Sitzung endet, ohne dass wir sie beendet haben (Zeit um, App verlassen).
    var onLost: (() -> Void)?

    var isRunning: Bool { session?.state == .running }

    func begin() {
        if let session, session.state == .running || session.state == .scheduled { return }
        let next = WKExtendedRuntimeSession()
        next.delegate = self
        session = next
        started = false
        next.start()
    }

    func end() {
        let current = session
        session = nil
        current?.invalidate()
    }

    func extendedRuntimeSessionDidStart(_ extendedRuntimeSession: WKExtendedRuntimeSession) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.session === extendedRuntimeSession else { return }
            self.started = true
        }
    }

    func extendedRuntimeSessionWillExpire(_ extendedRuntimeSession: WKExtendedRuntimeSession) {
        // Kurz vor Ablauf einmal deutlich klopfen, damit man merkt, dass gleich Schluss ist.
        WKInterfaceDevice.current().play(.notification)
    }

    func extendedRuntimeSession(
        _ extendedRuntimeSession: WKExtendedRuntimeSession,
        didInvalidateWith reason: WKExtendedRuntimeSessionInvalidationReason,
        error: Error?
    ) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.session === extendedRuntimeSession else { return }
            let wasRunning = self.started
            self.session = nil
            self.started = false
            // Kam die Sitzung gar nicht erst zustande (z. B. App noch nicht ganz vorne),
            // läuft das Metronom weiter; beim nächsten Aktivwerden wird es erneut versucht.
            if wasRunning { self.onLost?() }
        }
    }
}
