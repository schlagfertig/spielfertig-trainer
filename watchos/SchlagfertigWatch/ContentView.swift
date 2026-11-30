import SwiftUI

// Entwurf der Oberfläche. Ablauf: docs/WATCHOS.md
// Die Krone dreht das Tempo. Gold nur auf der Eins (und bei „Ziel“).

struct ContentView: View {
    @StateObject private var engine = MetronomeEngine()
    @State private var crown = 80.0
    @State private var showSettings = false

    var body: some View {
        ZStack {
            Theme.ink.ignoresSafeArea()
            if showSettings {
                SettingsPage(engine: engine) { showSettings = false }
            } else {
                PlayPage(engine: engine, tempo: Int(crown.rounded())) {
                    showSettings = true
                }
            }
        }
        .onAppear { crown = Double(engine.bpm) }
        .onChange(of: engine.bpm) { _, newValue in
            let next = Double(newValue)
            if abs(crown - next) > 0.4 { crown = next }
        }
        .onChange(of: crown) { _, newValue in
            engine.userSetTempo(Int(newValue.rounded()))
        }
        .digitalCrownRotation(
            $crown,
            from: 30.0,
            through: 300.0,
            by: 1.0,
            sensitivity: .medium,
            isContinuous: false,
            isHapticFeedbackEnabled: !engine.playing
        )
        .focusable()
        .tint(Theme.teal)
        .containerBackground(Theme.ink, for: .navigation)
    }
}

private struct PlayPage: View {
    @ObservedObject var engine: MetronomeEngine
    var tempo: Int
    var openSettings: () -> Void

    var body: some View {
        VStack(spacing: 3) {
            modeRow
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text("\(tempo)")
                    .font(.system(size: 42, weight: .semibold, design: .rounded))
                    .foregroundStyle(engine.playing && engine.barPhase == .gap ? Theme.gray : Theme.teal)
                    .accessibilityLabel("\(tempo) Schläge pro Minute")
                Text("BPM")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(Theme.gray)
            }
            dots
            Text(status)
                .font(.system(size: 11, weight: .semibold))
                .foregroundStyle(statusColor)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            HStack(spacing: 8) {
                soundButton
                settingsButton
            }
            startButton
        }
        .padding(.horizontal, 6)
        .padding(.vertical, 2)
    }

    private var modeRow: some View {
        HStack(spacing: 3) {
            ForEach(PracticeMode.allCases) { mode in
                Button {
                    engine.select(mode)
                } label: {
                    Text(mode.title)
                        .font(.system(size: 10, weight: .bold))
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 5)
                        .background(
                            RoundedRectangle(cornerRadius: 8, style: .continuous)
                                .fill(engine.mode == mode ? Theme.teal : Theme.line)
                        )
                        .foregroundStyle(engine.mode == mode ? Theme.onTeal : Theme.gray)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(engine.mode == mode ? .isSelected : AccessibilityTraits())
            }
        }
    }

    private var dots: some View {
        HStack(spacing: 6) {
            ForEach(1 ... 4, id: \.self) { number in
                BeatDot(
                    number: number,
                    current: engine.playing && engine.beat == number,
                    downbeat: number == 1,
                    gap: engine.playing && engine.barPhase == .gap
                )
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(engine.playing ? "Schlag \(engine.beat) von 4" : "Takt 4/4")
    }

    private var soundButton: some View {
        Button {
            engine.setSound(!engine.soundOn)
        } label: {
            Text(engine.soundOn ? "Ton an" : "Ton aus")
                .font(.system(size: 11, weight: .bold))
                .lineLimit(1)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 4)
                .foregroundStyle(engine.soundOn ? Theme.teal : Theme.gray)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(engine.soundOn ? "Ton an" : "Ton aus")
    }

    private var settingsButton: some View {
        Button(action: openSettings) {
            Text("Einstellen")
                .font(.system(size: 11, weight: .bold))
                .lineLimit(1)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 4)
                .foregroundStyle(Theme.gray)
        }
        .buttonStyle(.plain)
    }

    private var startButton: some View {
        Button {
            engine.toggle()
        } label: {
            Text(engine.playing ? "Stopp" : "Start")
                .font(.system(size: 17, weight: .bold, design: .rounded))
                .frame(maxWidth: .infinity)
                .padding(.vertical, 6)
                .background(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .fill(engine.playing ? Theme.line : Theme.teal)
                )
                .foregroundStyle(engine.playing ? Theme.teal : Theme.onTeal)
        }
        .buttonStyle(.plain)
    }

    private var status: String {
        switch engine.mode {
        case .hold:
            return engine.playing ? "4/4" : "Krone = Tempo"
        case .ramp:
            if engine.playing && engine.atCap { return "Ziel" }
            return "+\(engine.step) alle \(engine.everyBars) Takte"
        case .noClick:
            guard engine.playing else { return "\(engine.clickBars) an · \(engine.gapBars) aus" }
            let left = noch(engine.barsLeftInPhase)
            return engine.barPhase == .gap ? "ohne Click · \(left)" : "Click · \(left)"
        }
    }

    private var statusColor: Color {
        if engine.mode == .ramp && engine.playing && engine.atCap { return Theme.gold }
        return Theme.gray
    }

    private func noch(_ count: Int) -> String {
        count == 1 ? "noch 1 Takt" : "noch \(count) Takte"
    }
}

private struct BeatDot: View {
    var number: Int
    var current: Bool
    var downbeat: Bool
    var gap: Bool

    var body: some View {
        Text("\(number)")
            .font(.system(size: 12, weight: .bold, design: .rounded))
            .frame(width: 22, height: 22)
            .foregroundStyle(foreground)
            .background(Circle().fill(fill))
            .overlay(Circle().stroke(stroke, lineWidth: 1))
    }

    private var fill: Color {
        guard current, !gap else { return Theme.line }
        return downbeat ? Theme.gold : Theme.teal
    }

    private var foreground: Color {
        guard current, !gap else { return Theme.gray }
        return Theme.onTeal
    }

    private var stroke: Color {
        current && gap ? Theme.gray : Color.clear
    }
}

#Preview {
    ContentView()
}
