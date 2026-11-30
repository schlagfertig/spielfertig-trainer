import AVFoundation
import Foundation
import QuartzCore

// Kurzer Klick, den die Ton-Ausgabe zum festen Zeitpunkt abspielt.
// Der Puffer wird einen Schlag im Voraus übergeben, nicht erst im Moment des Klopfens.

enum HostClock {
    private static let ticksPerSecond: Double = {
        var info = mach_timebase_info_data_t(numer: 0, denom: 0)
        mach_timebase_info(&info)
        guard info.numer > 0 else { return 1_000_000_000 }
        return 1e9 * Double(info.denom) / Double(info.numer)
    }()

    static func hostTime(forMedia time: TimeInterval) -> UInt64 {
        let deltaTicks = (time - CACurrentMediaTime()) * ticksPerSecond
        let now = mach_absolute_time()
        if deltaTicks >= 0 {
            let forward = min(deltaTicks, Double(UInt64.max - now))
            return now &+ UInt64(forward.rounded())
        }
        let back = min(-deltaTicks, Double(now))
        return now &- UInt64(back.rounded())
    }
}

final class ClickTone {
    private let engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private let normal: [AVAudioPCMBuffer]
    private let accent: [AVAudioPCMBuffer]
    private var cursor = 0
    private(set) var isRunning = false

    init?() {
        guard let format = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 1) else { return nil }
        guard let soft = Self.makeClick(format: format, frequency: 1_150, seconds: 0.018, gain: 0.55),
              let hard = Self.makeClick(format: format, frequency: 1_850, seconds: 0.026, gain: 0.9) else { return nil }
        let softCopies = Self.copies(of: soft, count: 6)
        let hardCopies = Self.copies(of: hard, count: 6)
        guard !softCopies.isEmpty, !hardCopies.isEmpty else { return nil }
        normal = softCopies
        accent = hardCopies
        engine.attach(player)
        engine.connect(player, to: engine.mainMixerNode, format: format)
        engine.prepare()
    }

    func start() throws {
        if isRunning { return }
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        } catch {
            try session.setCategory(.playback, mode: .default, options: [])
        }
        try? session.setPreferredIOBufferDuration(0.005)
        try session.setActive(true)
        try engine.start()
        player.play()
        isRunning = true
    }

    func stop() {
        guard isRunning else { return }
        player.stop()
        engine.stop()
        isRunning = false
        try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
    }

    /// Wirft schon eingeplante Klicks weg. Nötig, wenn der Takt nach einer Pause neu aufsetzt.
    func flush() {
        guard isRunning else { return }
        player.stop()
        player.play()
    }

    func schedule(accent isAccent: Bool, at mediaTime: TimeInterval) {
        guard isRunning else { return }
        guard let buffer = take(accent: isAccent) else { return }
        let lead = mediaTime - CACurrentMediaTime()
        if lead < 0.008 {
            player.scheduleBuffer(buffer, at: nil, options: [], completionHandler: nil)
        } else {
            let when = AVAudioTime(hostTime: HostClock.hostTime(forMedia: mediaTime))
            player.scheduleBuffer(buffer, at: when, options: [], completionHandler: nil)
        }
    }

    private func take(accent isAccent: Bool) -> AVAudioPCMBuffer? {
        let pool = isAccent ? accent : normal
        guard !pool.isEmpty else { return nil }
        let buffer = pool[cursor % pool.count]
        cursor += 1
        return buffer
    }

    private static func makeClick(format: AVAudioFormat, frequency: Double, seconds: Double, gain: Float) -> AVAudioPCMBuffer? {
        let frames = AVAudioFrameCount(max(1, format.sampleRate * seconds))
        guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return nil }
        buffer.frameLength = frames
        guard let samples = buffer.floatChannelData?[0] else { return buffer }
        let rate = format.sampleRate
        for i in 0 ..< Int(frames) {
            let t = Double(i) / rate
            let envelope = exp(-t * 95)
            let tone = sin(2 * .pi * frequency * t) + 0.35 * sin(2 * .pi * frequency * 2.02 * t)
            samples[i] = Float(tone * envelope) * gain
        }
        return buffer
    }

    private static func copies(of buffer: AVAudioPCMBuffer, count: Int) -> [AVAudioPCMBuffer] {
        (0 ..< count).compactMap { _ in
            guard let copy = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: buffer.frameCapacity),
                  let source = buffer.floatChannelData?[0],
                  let target = copy.floatChannelData?[0] else { return nil }
            copy.frameLength = buffer.frameLength
            for i in 0 ..< Int(buffer.frameLength) {
                target[i] = source[i]
            }
            return copy
        }
    }
}
