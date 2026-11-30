import Combine
import Foundation
import QuartzCore
import WatchKit

// Metronom fürs Handgelenk.
//
// Nicht Timer.scheduledTimer: der wartet „noch mal so viele Millisekunden“ und nimmt
// jeden kleinen Fehler mit. Nach ein paar Minuten sitzt der Click neben dem Fuß.
// Hier hat jeder Schlag eine Uhrzeit: Start plus Schlagnummer mal Abstand.
// Das Klopfen geht kurz vor dieser Uhrzeit raus (die Uhr braucht einen Moment).
// Der Ton wird schon beim Schlag davor an die Ausgabe übergeben, damit er pünktlich ankommt.
// Liegt die Uhr länger still (Handgelenk unten, ohne Ton), werden verpasste Schläge
// nicht nachgeholt. Es geht auf der Eins im aktuellen Tempo weiter.

final class MetronomeEngine: ObservableObject {
    enum Phase: Equatable {
        case idle
        case click
        case gap
    }

    @Published private(set) var bpm: Int
    @Published private(set) var playing = false
    @Published private(set) var beat = 0
    @Published private(set) var barPhase: Phase = .idle
    @Published private(set) var barsLeftInPhase = 0
    @Published private(set) var atCap = false
    @Published private(set) var toneProblem = false
    @Published var mode: PracticeMode
    @Published var step: Int
    @Published var everyBars: Int
    @Published var cap: Int
    @Published var clickBars: Int
    @Published var gapBars: Int
    @Published var soundOn: Bool

    /// Erstes Klopfen ein kleines Stück nach Start, damit der Ton Vorlauf hat.
    private let startLead = 0.12
    /// Das Taptic Engine-Klopfen kommt etwas später an als der Aufruf. Startwert, am Handgelenk nachstellen.
    private let hapticLead = 0.012

    private let queue = DispatchQueue(label: "de.schlagfertig.watch.metronome", qos: .userInteractive)
    private var timer: DispatchSourceTimer?
    private var clock = BeatClock(origin: 0, index: 0, bpm: 80)
    private var tone: ClickTone?
    private var recipe = Recipe()
    private var liveBpm = 80
    private var rampBase = 80
    private var rampAnchor = 0
    private var running = false
    private var activeID = 0
    private var runID = 0

    init() {
        assert(WatchMetronomeRules.selfCheck())
        let stored = UserDefaults.standard
        let storedBpm = stored.integer(forKey: Store.bpm)
        bpm = (30 ... 300).contains(storedBpm) ? storedBpm : 80
        let storedMode = PracticeMode(rawValue: stored.string(forKey: Store.mode) ?? "")
        mode = storedMode ?? .hold
        step = Self.clamp(stored.integer(forKey: Store.step), fallback: 4, min: 1, max: 20)
        everyBars = Self.clamp(stored.integer(forKey: Store.every), fallback: 4, min: 1, max: 16)
        cap = Self.clamp(stored.integer(forKey: Store.cap), fallback: 160, min: 40, max: 300)
        clickBars = Self.clamp(stored.integer(forKey: Store.click), fallback: 2, min: 1, max: 8)
        gapBars = Self.clamp(stored.integer(forKey: Store.gap), fallback: 2, min: 1, max: 8)
        soundOn = stored.bool(forKey: Store.sound)
        // Noch läuft nichts auf der Takt-Schlange. Die Werte dürfen hier direkt stehen.
        recipe = makeRecipe()
        liveBpm = bpm
        rampBase = bpm
        clock.bpm = Double(bpm)
    }

    func toggle() {
        if playing { stop() } else { start() }
    }

    func start() {
        guard !playing else { return }
        runID += 1
        let id = runID
        playing = true
        beat = 0
        barPhase = .click
        barsLeftInPhase = 0
        atCap = false
        toneProblem = false
        let tempo = bpm
        queue.async { [weak self] in
            guard let self else { return }
            self.liveBpm = tempo
            self.rampBase = tempo
            self.startOnQueue(id: id)
        }
    }

    func stop() {
        guard playing else { return }
        runID += 1
        playing = false
        beat = 0
        barPhase = .idle
        barsLeftInPhase = 0
        atCap = false
        queue.async { [weak self] in
            self?.stopOnQueue()
        }
    }

    func select(_ next: PracticeMode) {
        guard next != mode else { return }
        if playing { stop() }
        mode = next
        save()
        syncRecipe()
    }

    func userSetTempo(_ raw: Int) {
        let tempo = min(300, max(30, raw))
        guard tempo != bpm else { return }
        bpm = tempo
        if mode == .ramp && tempo > cap { cap = tempo }
        save()
        let capNow = cap
        queue.async { [weak self] in
            guard let self else { return }
            self.liveBpm = tempo
            self.rampBase = tempo
            self.rampAnchor = self.barForAnchor
            self.recipe.cap = capNow
            if self.running {
                self.clock.retarget(bpm: Double(tempo))
            } else {
                self.clock.bpm = Double(tempo)
            }
        }
    }

    func setSound(_ on: Bool) {
        soundOn = on
        toneProblem = false
        save()
        queue.async { [weak self] in
            guard let self else { return }
            self.recipe.sound = on
            guard self.running else { return }
            if on {
                self.startTone()
                self.scheduleAudio(for: self.clock.index)
            } else {
                self.tone?.stop()
                self.tone = nil
            }
        }
    }

    func setStep(_ value: Int) { step = min(20, max(1, value)); save(); syncRecipe() }
    func setEvery(_ value: Int) { everyBars = min(16, max(1, value)); save(); syncRecipe() }
    func setCap(_ value: Int) { cap = min(300, max(40, value)); save(); syncRecipe() }
    func setClickBars(_ value: Int) { clickBars = min(8, max(1, value)); save(); syncRecipe() }
    func setGapBars(_ value: Int) { gapBars = min(8, max(1, value)); save(); syncRecipe() }

    private func startOnQueue(id: Int) {
        stopTimer()
        activeID = id
        running = true
        rampAnchor = 0
        rampBase = liveBpm
        clock = BeatClock(origin: CACurrentMediaTime() + startLead, index: 0, bpm: Double(liveBpm))
        if recipe.sound { startTone() }
        scheduleAudio(for: 0)
        armTimer()
    }

    private func stopOnQueue() {
        running = false
        stopTimer()
        tone?.stop()
        tone = nil
    }

    private func onFire() {
        guard running else { return }
        let now = CACurrentMediaTime()
        let due = clock.time(of: clock.index)
        if due + clock.secondsPerBeat < now {
            restartKeepingTempo(now: now)
            return
        }
        if due - now > hapticLead + 0.008 {
            armTimer()
            return
        }

        let pos = BarPosition(index: clock.index)
        if isAudible(pos) {
            WKInterfaceDevice.current().play(pos.isDownbeat ? WKHapticType.start : WKHapticType.click)
        }
        if recipe.mode == .ramp && pos.isDownbeat {
            let next = WatchMetronomeRules.rampTempo(
                bar: pos.bar,
                anchor: rampAnchor,
                base: rampBase,
                step: recipe.step,
                every: recipe.every,
                cap: recipe.cap
            )
            if next != liveBpm {
                liveBpm = next
                clock.retarget(bpm: Double(next))
            }
        }
        publish(pos)
        clock.index += 1
        scheduleAudio(for: clock.index)
        armTimer()
    }

    private func restartKeepingTempo(now: TimeInterval) {
        rampBase = liveBpm
        rampAnchor = 0
        clock = BeatClock(origin: now + startLead, index: 0, bpm: Double(liveBpm))
        tone?.flush()
        scheduleAudio(for: 0)
        armTimer()
        publishIdleHold()
    }

    private func isAudible(_ pos: BarPosition) -> Bool {
        switch recipe.mode {
        case .hold, .ramp:
            return true
        case .noClick:
            return WatchMetronomeRules.isAudible(bar: pos.bar, clickBars: recipe.clickBars, gapBars: recipe.gapBars)
        }
    }

    private func publish(_ pos: BarPosition) {
        let phase: Phase
        let left: Int
        switch recipe.mode {
        case .hold, .ramp:
            phase = .click
            left = 0
        case .noClick:
            let info = WatchMetronomeRules.phaseLeft(bar: pos.bar, clickBars: recipe.clickBars, gapBars: recipe.gapBars)
            phase = info.gap ? .gap : .click
            left = info.left
        }
        let reachedCap = recipe.mode == .ramp && liveBpm >= recipe.cap
        let face = Face(id: activeID, beat: pos.displayBeat, phase: phase, left: left, bpm: liveBpm, atCap: reachedCap)
        DispatchQueue.main.async { [weak self] in
            self?.apply(face)
        }
    }

    private func publishIdleHold() {
        let face = Face(id: activeID, beat: 0, phase: .click, left: 0, bpm: liveBpm, atCap: false)
        DispatchQueue.main.async { [weak self] in
            self?.apply(face)
        }
    }

    private func apply(_ face: Face) {
        guard playing, runID == face.id else { return }
        beat = face.beat
        barPhase = face.phase
        barsLeftInPhase = face.left
        atCap = face.atCap
        if bpm != face.bpm { bpm = face.bpm }
    }

    private func scheduleAudio(for index: Int) {
        guard recipe.sound, let tone, tone.isRunning else { return }
        let pos = BarPosition(index: index)
        guard isAudible(pos) else { return }
        tone.schedule(accent: pos.isDownbeat, at: clock.time(of: index))
    }

    private func startTone() {
        if tone == nil { tone = ClickTone() }
        guard let tone else {
            failTone()
            return
        }
        do {
            try tone.start()
        } catch {
            self.tone = nil
            failTone()
        }
    }

    private func failTone() {
        recipe.sound = false
        DispatchQueue.main.async { [weak self] in
            self?.soundOn = false
            self?.toneProblem = true
        }
    }

    private func armTimer() {
        let delay = max(0, clock.time(of: clock.index) - hapticLead - CACurrentMediaTime())
        let deadline: DispatchTime = .now() + delay
        if let timer {
            timer.schedule(deadline: deadline, leeway: .milliseconds(1))
            return
        }
        let source = DispatchSource.makeTimerSource(queue: queue)
        source.setEventHandler { [weak self] in
            self?.onFire()
        }
        source.schedule(deadline: deadline, leeway: .milliseconds(1))
        timer = source
        source.resume()
    }

    private func stopTimer() {
        timer?.setEventHandler {}
        timer?.cancel()
        timer = nil
    }

    private var barForAnchor: Int {
        guard running, clock.index > 0 else { return 0 }
        return BarPosition(index: clock.index - 1).bar
    }

    private func syncRecipe() {
        let snapshot = makeRecipe()
        queue.async { [weak self] in
            self?.recipe = snapshot
        }
    }

    private func makeRecipe() -> Recipe {
        Recipe(mode: mode, step: step, every: everyBars, cap: cap, clickBars: clickBars, gapBars: gapBars, sound: soundOn)
    }

    private func save() {
        let stored = UserDefaults.standard
        stored.set(bpm, forKey: Store.bpm)
        stored.set(mode.rawValue, forKey: Store.mode)
        stored.set(soundOn, forKey: Store.sound)
        stored.set(step, forKey: Store.step)
        stored.set(everyBars, forKey: Store.every)
        stored.set(cap, forKey: Store.cap)
        stored.set(clickBars, forKey: Store.click)
        stored.set(gapBars, forKey: Store.gap)
    }

    private static func clamp(_ value: Int, fallback: Int, min: Int, max: Int) -> Int {
        guard value >= min, value <= max else { return fallback }
        return value
    }

    private struct Recipe {
        var mode: PracticeMode = .hold
        var step = 4
        var every = 4
        var cap = 160
        var clickBars = 2
        var gapBars = 2
        var sound = false
    }

    private struct Face {
        var id: Int
        var beat: Int
        var phase: Phase
        var left: Int
        var bpm: Int
        var atCap: Bool
    }

    private enum Store {
        static let bpm = "sf.watch.bpm"
        static let mode = "sf.watch.mode"
        static let sound = "sf.watch.sound"
        static let step = "sf.watch.step"
        static let every = "sf.watch.every"
        static let cap = "sf.watch.cap"
        static let click = "sf.watch.click"
        static let gap = "sf.watch.gap"
    }
}
