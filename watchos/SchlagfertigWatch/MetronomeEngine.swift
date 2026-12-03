import Combine
import Foundation
import QuartzCore
import WatchKit

// Metronom fürs Handgelenk.
//
// Nicht Timer.scheduledTimer: der wartet „noch mal so viele Millisekunden“ und nimmt
// jeden kleinen Fehler mit. Nach ein paar Minuten sitzt der Click neben dem Fuß.
// Hier hat jeder Schlag eine Uhrzeit: Start plus Schlagnummer mal Abstand.
// Das Klopfen geht kurz vor dieser Uhrzeit raus (die Taptic Engine braucht einen Moment).
// Der Ton wird schon beim Schlag davor an die Ausgabe übergeben, damit er pünktlich ankommt.
// Verpasst die Uhr Schläge (System hat die App kurz angehalten), wird nichts nachgeholt:
// es geht auf der Eins im aktuellen Tempo weiter.

final class MetronomeEngine: ObservableObject {
    @Published private(set) var bpm: Int
    @Published private(set) var playing = false
    /// 1 … Schläge pro Takt, 0 = steht.
    @Published private(set) var beat = 0
    @Published private(set) var meter: Meter
    @Published private(set) var soundOn: Bool
    @Published private(set) var toneProblem = false

    /// Erstes Klopfen ein kleines Stück nach Start, damit der Ton Vorlauf hat.
    private let startLead = 0.15
    /// Das Klopfen kommt etwas später an als der Aufruf. Startwert, am Handgelenk nachstellen.
    private let hapticLead = 0.012

    private let queue = DispatchQueue(label: "de.schlagfertig.watch.metronome", qos: .userInteractive)
    private let awake = AwakeSession()
    private var timer: DispatchSourceTimer?
    private var clock = BeatClock(origin: 0, index: 0, bpm: Double(Tempo.fallback))
    private var tone: ClickTone?
    // Nur auf `queue` benutzt:
    private var beatsPerBar = 4
    private var barStart = 0
    private var sound = false
    private var running = false
    private var activeID = 0
    private var runID = 0

    init() {
        assert(WatchMetronomeRules.selfCheck())
        let stored = UserDefaults.standard
        let storedBpm = stored.integer(forKey: Store.bpm)
        bpm = Tempo.range.contains(storedBpm) ? storedBpm : Tempo.fallback
        meter = Meter(rawValue: stored.integer(forKey: Store.meter)) ?? .fourFour
        soundOn = stored.bool(forKey: Store.sound)
        // Noch läuft nichts auf der Takt-Schlange. Die Werte dürfen hier direkt stehen.
        beatsPerBar = meter.beats
        sound = soundOn
        clock.bpm = Double(bpm)
        awake.onLost = { [weak self] in
            // Zeit um oder App verlassen: lieber sauber anhalten als still weiterzählen.
            self?.stop()
        }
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
        toneProblem = false
        awake.begin()
        let tempo = bpm
        queue.async { [weak self] in
            self?.startOnQueue(id: id, tempo: tempo)
        }
    }

    func stop() {
        guard playing else { return }
        runID += 1
        playing = false
        beat = 0
        awake.end()
        queue.async { [weak self] in
            self?.stopOnQueue()
        }
    }

    /// Wenn die App wieder ganz vorne ist und das Metronom läuft, die Wach-Sitzung sicherstellen.
    func ensureAwake() {
        if playing && !awake.isRunning { awake.begin() }
    }

    func userSetTempo(_ raw: Int) {
        let tempo = Tempo.clamp(raw)
        guard tempo != bpm else { return }
        bpm = tempo
        save()
        queue.async { [weak self] in
            guard let self else { return }
            if self.running {
                self.clock.retarget(bpm: Double(tempo))
            } else {
                self.clock.bpm = Double(tempo)
            }
        }
    }

    func nextMeter() {
        setMeter(meter.next)
    }

    func setMeter(_ next: Meter) {
        guard next != meter else { return }
        meter = next
        save()
        let beats = next.beats
        queue.async { [weak self] in
            guard let self else { return }
            self.beatsPerBar = beats
            // Der nächste Schlag wird die neue Eins.
            self.barStart = self.clock.index
        }
    }

    func setSound(_ on: Bool) {
        soundOn = on
        toneProblem = false
        save()
        queue.async { [weak self] in
            guard let self else { return }
            self.sound = on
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

    // MARK: - Takt-Schlange

    private func startOnQueue(id: Int, tempo: Int) {
        stopTimer()
        activeID = id
        running = true
        barStart = 0
        clock = BeatClock(origin: CACurrentMediaTime() + startLead, index: 0, bpm: Double(tempo))
        if sound { startTone() }
        scheduleAudio(for: 0)
        armTimer()
    }

    private func stopOnQueue() {
        running = false
        stopTimer()
        tone?.stop()
        tone = nil
    }

    private func position(of index: Int) -> BarPosition {
        BarPosition(index: index - barStart, beatsPerBar: beatsPerBar)
    }

    private func onFire() {
        guard running else { return }
        let now = CACurrentMediaTime()
        let due = clock.time(of: clock.index)
        if due + clock.secondsPerBeat < now {
            restartOnDownbeat(now: now)
            return
        }
        if due - now > hapticLead + 0.008 {
            armTimer()
            return
        }
        let pos = position(of: clock.index)
        WKInterfaceDevice.current().play(pos.isDownbeat ? .start : .click)
        publish(beat: pos.displayBeat)
        clock.index += 1
        scheduleAudio(for: clock.index)
        armTimer()
    }

    private func restartOnDownbeat(now: TimeInterval) {
        clock = BeatClock(origin: now + startLead, index: 0, bpm: clock.bpm)
        barStart = 0
        tone?.flush()
        scheduleAudio(for: 0)
        armTimer()
        publish(beat: 0)
    }

    private func publish(beat value: Int) {
        let id = activeID
        DispatchQueue.main.async { [weak self] in
            guard let self, self.playing, self.runID == id else { return }
            self.beat = value
        }
    }

    private func scheduleAudio(for index: Int) {
        guard sound, let tone, tone.isRunning else { return }
        tone.schedule(accent: position(of: index).isDownbeat, at: clock.time(of: index))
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
        sound = false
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

    private func save() {
        let stored = UserDefaults.standard
        stored.set(bpm, forKey: Store.bpm)
        stored.set(meter.rawValue, forKey: Store.meter)
        stored.set(soundOn, forKey: Store.sound)
    }

    private enum Store {
        static let bpm = "sf.watch.bpm"
        static let meter = "sf.watch.meter"
        static let sound = "sf.watch.sound"
    }
}
