import SwiftUI

// Ein Bildschirm: große Tempo-Zahl (Krone dreht), Schlag-Punkte, Taktart, Ton, Start/Stopp.
// Gold nur auf der laufenden Eins.

struct ContentView: View {
    @StateObject private var engine = MetronomeEngine()
    @State private var crown = Double(Tempo.fallback)
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        ZStack {
            Theme.ink.ignoresSafeArea()
            VStack(spacing: 4) {
                tempoBlock
                BeatDots(beats: engine.meter.beats, current: engine.playing ? engine.beat : 0)
                HStack(spacing: 6) {
                    meterButton
                    soundButton
                }
                startButton
            }
            .padding(.horizontal, 4)
        }
        .focusable()
        .digitalCrownRotation(
            $crown,
            from: Double(Tempo.range.lowerBound),
            through: Double(Tempo.range.upperBound),
            by: 1.0,
            sensitivity: .medium,
            isContinuous: false,
            isHapticFeedbackEnabled: !engine.playing
        )
        .onAppear {
            crown = Double(engine.bpm)
            // Nur für Bildschirmfotos im Prüf-Build (Simulator): Startargumente -sfDemo34 / -sfDemoPlay.
            let args = ProcessInfo.processInfo.arguments
            if args.contains("-sfDemo34") { engine.setMeter(.threeFour) }
            if args.contains("-sfDemoPlay") {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1) { engine.start() }
            }
        }
        .onChange(of: crown) { _, newValue in
            engine.userSetTempo(Int(newValue.rounded()))
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .active: engine.ensureAwake()
            case .background: engine.stop()
            default: break
            }
        }
        .tint(Theme.teal)
    }

    private var tempoBlock: some View {
        VStack(spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text("\(engine.bpm)")
                    .font(.system(size: 46, weight: .semibold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(Theme.teal)
                Text("BPM")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Theme.gray)
            }
            Text(engine.toneProblem ? "Ton geht gerade nicht" : "Krone dreht das Tempo")
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(Theme.gray)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Tempo \(engine.bpm) Schläge pro Minute")
        .accessibilityHint("Mit der Krone ändern")
    }

    private var meterButton: some View {
        Button {
            engine.nextMeter()
        } label: {
            VStack(spacing: 0) {
                Text("Takt")
                    .font(.system(size: 9, weight: .semibold))
                    .foregroundStyle(Theme.gray)
                Text(engine.meter.label)
                    .font(.system(size: 15, weight: .bold, design: .rounded))
                    .foregroundStyle(Theme.teal)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 4)
            .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Theme.line))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Taktart \(engine.meter.label)")
        .accessibilityHint("Tippen für die nächste Taktart")
    }

    private var soundButton: some View {
        Button {
            engine.setSound(!engine.soundOn)
        } label: {
            VStack(spacing: 0) {
                Text("Ton")
                    .font(.system(size: 9, weight: .semibold))
                    .foregroundStyle(Theme.gray)
                Text(engine.soundOn ? "an" : "aus")
                    .font(.system(size: 15, weight: .bold, design: .rounded))
                    .foregroundStyle(engine.soundOn ? Theme.teal : Theme.gray)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 4)
            .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Theme.line))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(engine.soundOn ? "Ton an" : "Ton aus")
    }

    private var startButton: some View {
        Button {
            engine.toggle()
        } label: {
            Text(engine.playing ? "Stopp" : "Start")
                .font(.system(size: 18, weight: .bold, design: .rounded))
                .frame(maxWidth: .infinity)
                .padding(.vertical, 7)
                .background(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .fill(engine.playing ? Theme.line : Theme.teal)
                )
                .foregroundStyle(engine.playing ? Theme.teal : Theme.onTeal)
        }
        .buttonStyle(.plain)
    }
}

private struct BeatDots: View {
    var beats: Int
    var current: Int

    var body: some View {
        HStack(spacing: beats > 4 ? 4 : 6) {
            ForEach(1 ... max(1, beats), id: \.self) { number in
                let on = current == number
                Text("\(number)")
                    .font(.system(size: 12, weight: .bold, design: .rounded))
                    .frame(width: 22, height: 22)
                    .foregroundStyle(on ? Theme.onTeal : Theme.gray)
                    .background(Circle().fill(on ? (number == 1 ? Theme.gold : Theme.teal) : Theme.line))
            }
        }
        .animation(.easeOut(duration: 0.06), value: current)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(current > 0 ? "Schlag \(current) von \(beats)" : "Takt \(beats)/4")
    }
}

#Preview {
    ContentView()
}
