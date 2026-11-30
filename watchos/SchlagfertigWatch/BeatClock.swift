import Foundation

// Reines Rechnen, ohne Uhr und ohne Ton.
// Der Abstand wird immer vom Startpunkt aus gerechnet (Start + Schlagnummer × Abstand),
// nicht als „warte nochmal so lange“. So addieren sich kleine Fehler nicht auf.

struct BeatClock {
    var origin: TimeInterval
    var index: Int
    var bpm: Double

    var secondsPerBeat: TimeInterval {
        60.0 / min(300, max(30, bpm))
    }

    func time(of beat: Int) -> TimeInterval {
        origin + TimeInterval(beat) * secondsPerBeat
    }

    /// Der Schlag `index` bleibt, wo er zeitlich liegt. Erst die Schläge danach nutzen das neue Tempo.
    mutating func retarget(bpm newBpm: Double) {
        let pinned = time(of: index)
        bpm = min(300, max(30, newBpm))
        origin = pinned - TimeInterval(index) * secondsPerBeat
    }
}

struct BarPosition {
    var bar: Int
    var beat: Int

    init(index: Int, beatsPerBar: Int = 4) {
        let width = max(1, beatsPerBar)
        let safe = max(0, index)
        bar = safe / width
        beat = safe % width
    }

    var isDownbeat: Bool { beat == 0 }
    var displayBeat: Int { beat + 1 }
}

enum WatchMetronomeRules {
    static func isAudible(bar: Int, clickBars: Int, gapBars: Int) -> Bool {
        let on = max(1, clickBars)
        let off = max(1, gapBars)
        return positiveMod(bar, on + off) < on
    }

    /// `left` zählt den laufenden Takt mit. `gap` ist die stille Strecke.
    static func phaseLeft(bar: Int, clickBars: Int, gapBars: Int) -> (gap: Bool, left: Int) {
        let on = max(1, clickBars)
        let off = max(1, gapBars)
        let pos = positiveMod(bar, on + off)
        if pos < on { return (false, on - pos) }
        return (true, off - (pos - on))
    }

    static func rampTempo(bar: Int, anchor: Int, base: Int, step: Int, every: Int, cap: Int) -> Int {
        let passed = max(0, bar - anchor)
        let bumps = passed / max(1, every)
        let raw = base + bumps * max(1, step)
        return min(max(30, cap), max(30, raw))
    }

    static func selfCheck() -> Bool {
        if abs(60.0 / 80.0 - 0.75) > 0.0001 { return false }
        if isAudible(bar: 0, clickBars: 2, gapBars: 2) != true { return false }
        if isAudible(bar: 1, clickBars: 2, gapBars: 2) != true { return false }
        if isAudible(bar: 2, clickBars: 2, gapBars: 2) != false { return false }
        if isAudible(bar: 3, clickBars: 2, gapBars: 2) != false { return false }
        if isAudible(bar: 4, clickBars: 2, gapBars: 2) != true { return false }
        let gapStart = phaseLeft(bar: 2, clickBars: 2, gapBars: 2)
        if gapStart.gap != true || gapStart.left != 2 { return false }
        let gapEnd = phaseLeft(bar: 3, clickBars: 2, gapBars: 2)
        if gapEnd.gap != true || gapEnd.left != 1 { return false }
        let clickStart = phaseLeft(bar: 0, clickBars: 2, gapBars: 2)
        if clickStart.gap != false || clickStart.left != 2 { return false }
        if rampTempo(bar: 0, anchor: 0, base: 80, step: 4, every: 4, cap: 160) != 80 { return false }
        if rampTempo(bar: 3, anchor: 0, base: 80, step: 4, every: 4, cap: 160) != 80 { return false }
        if rampTempo(bar: 4, anchor: 0, base: 80, step: 4, every: 4, cap: 160) != 84 { return false }
        if rampTempo(bar: 8, anchor: 0, base: 80, step: 4, every: 4, cap: 160) != 88 { return false }
        if rampTempo(bar: 40, anchor: 0, base: 80, step: 4, every: 4, cap: 160) != 120 { return false }
        if rampTempo(bar: 80, anchor: 0, base: 80, step: 4, every: 4, cap: 160) != 160 { return false }
        if rampTempo(bar: 200, anchor: 0, base: 80, step: 4, every: 4, cap: 160) != 160 { return false }
        var clock = BeatClock(origin: 10, index: 5, bpm: 120)
        let upcoming = clock.time(of: 5)
        clock.retarget(bpm: 150)
        if abs(clock.time(of: 5) - upcoming) > 0.0001 { return false }
        if abs(clock.time(of: 6) - (upcoming + 0.4)) > 0.0001 { return false }
        let downbeat = BarPosition(index: 8)
        if downbeat.bar != 2 || downbeat.beat != 0 || downbeat.displayBeat != 1 { return false }
        return true
    }

    private static func positiveMod(_ value: Int, _ modulus: Int) -> Int {
        guard modulus > 0 else { return 0 }
        let remainder = value % modulus
        return remainder >= 0 ? remainder : remainder + modulus
    }
}
