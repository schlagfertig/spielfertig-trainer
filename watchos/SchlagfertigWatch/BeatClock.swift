import Foundation

// Reines Rechnen, ohne Uhr und ohne Ton.
// Der Abstand wird immer vom Startpunkt aus gerechnet (Start + Schlagnummer × Abstand),
// nicht als „warte nochmal so lange“. So addieren sich kleine Fehler nicht auf.

struct BeatClock {
    var origin: TimeInterval
    var index: Int
    var bpm: Double

    var secondsPerBeat: TimeInterval {
        60.0 / Double(Tempo.clamp(Int(bpm.rounded())))
    }

    func time(of beat: Int) -> TimeInterval {
        origin + TimeInterval(beat) * secondsPerBeat
    }

    /// Der Schlag `index` bleibt, wo er zeitlich liegt. Erst die Schläge danach nutzen das neue Tempo.
    mutating func retarget(bpm newBpm: Double) {
        let pinned = time(of: index)
        bpm = Double(Tempo.clamp(Int(newBpm.rounded())))
        origin = pinned - TimeInterval(index) * secondsPerBeat
    }
}

/// Wo im Takt ein Schlag liegt. Der Takt zählt ab dem Schlag, an dem die Taktart gesetzt wurde.
struct BarPosition {
    var bar: Int
    var beat: Int

    init(index: Int, beatsPerBar: Int) {
        let width = max(1, beatsPerBar)
        let safe = max(0, index)
        bar = safe / width
        beat = safe % width
    }

    var isDownbeat: Bool { beat == 0 }
    var displayBeat: Int { beat + 1 }
}

enum WatchMetronomeRules {
    static func selfCheck() -> Bool {
        if abs(60.0 / 80.0 - 0.75) > 0.0001 { return false }
        var clock = BeatClock(origin: 10, index: 5, bpm: 120)
        let upcoming = clock.time(of: 5)
        clock.retarget(bpm: 150)
        if abs(clock.time(of: 5) - upcoming) > 0.0001 { return false }
        if abs(clock.time(of: 6) - (upcoming + 0.4)) > 0.0001 { return false }
        let four = BarPosition(index: 8, beatsPerBar: 4)
        if !four.isDownbeat || four.bar != 2 || four.displayBeat != 1 { return false }
        let three = BarPosition(index: 7, beatsPerBar: 3)
        if three.isDownbeat || three.bar != 2 || three.displayBeat != 2 { return false }
        if !BarPosition(index: 6, beatsPerBar: 3).isDownbeat { return false }
        if Tempo.clamp(10) != 30 || Tempo.clamp(999) != 260 { return false }
        return true
    }
}
