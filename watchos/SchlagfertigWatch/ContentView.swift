import SwiftUI

// Hauptbildschirm: nur das SpinDial (wie in der iPhone-App): Ring, Tempo-Zahl in der Mitte.
// Tippen = Start/Stopp, Krone oder Ziehen am Ring = Tempo. Ein kleiner Pfeil öffnet die Einstellungen
// (Taktart, Ton). Gold nur auf der laufenden Eins. Im Hintergrund ganz leicht das Logo.

struct ContentView: View {
    @StateObject private var engine = MetronomeEngine()
    @State private var crown = Double(Tempo.fallback)
    @State private var showSettings = false
    @Environment(\.scenePhase) private var scenePhase

    // Nur für Bildschirmfotos im Prüf-Build (Simulator).
    private let demoHoldOne = ProcessInfo.processInfo.arguments.contains("-sfDemoHold1")

    var body: some View {
        NavigationStack {
            dialScreen
                .navigationDestination(isPresented: $showSettings) {
                    SettingsView(engine: engine)
                }
        }
        .tint(Theme.teal)
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .active: engine.ensureAwake()
            case .background: engine.stop()
            default: break
            }
        }
    }

    private var dialScreen: some View {
        GeometryReader { geo in
            let chevronHeight: CGFloat = 26
            let side = max(60, min(geo.size.width - 6, geo.size.height - chevronHeight - 4))
            ZStack {
                Theme.ink.ignoresSafeArea()
                Image("Wasserzeichen")
                    .resizable()
                    .scaledToFit()
                    .frame(width: geo.size.width * 1.05)
                    .opacity(0.07)
                    .accessibilityHidden(true)
                VStack(spacing: 2) {
                    DialView(engine: engine, side: side, demoHoldOne: demoHoldOne)
                    Button {
                        showSettings = true
                    } label: {
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(Theme.teal)
                            .frame(width: 56, height: chevronHeight - 2)
                            .background(Capsule().fill(Theme.line))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Einstellungen")
                    .accessibilityHint("Taktart und Ton")
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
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
            let args = ProcessInfo.processInfo.arguments
            if args.contains("-sfDemo34") { engine.setMeter(.threeFour) }
            if args.contains("-sfDemoPlay") {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1) { engine.start() }
            }
            if args.contains("-sfDemoSettings") { showSettings = true }
        }
        .onChange(of: crown) { _, newValue in
            engine.userSetTempo(Int(newValue.rounded()))
        }
        .onChange(of: engine.bpm) { _, newValue in
            if Int(crown.rounded()) != newValue { crown = Double(newValue) }
        }
        .toolbar(.hidden, for: .navigationBar)
    }
}

/// Das Rad: Kreis mit Teal-Ring, Tempo in der Mitte. Läuft es, ist es Teal gefüllt;
/// auf jedem Schlag blitzt es kurz auf (die Eins in Gold).
private struct DialView: View {
    @ObservedObject var engine: MetronomeEngine
    var side: CGFloat
    var demoHoldOne: Bool

    @State private var flash = false
    @State private var lastAngle: Double?
    @State private var acc = 0.0
    @State private var dragging = false

    /// Ein BPM je 4 Grad am Ring (eine Runde = 90 BPM). Die Krone ist die feine Einstellung.
    private let degPerBpm = 4.0

    private var isOne: Bool { demoHoldOne || engine.beat == 1 }
    private var lit: Bool { flash || (demoHoldOne && engine.playing) }

    private var fill: Color {
        if lit { return isOne ? Theme.gold : .white }
        return engine.playing ? Theme.teal : .clear
    }
    private var ring: Color { lit ? (isOne ? Theme.gold : .white) : Theme.teal }
    private var number: Color {
        if lit { return isOne ? Theme.onTeal : Theme.teal }
        return engine.playing ? Theme.onTeal : Theme.teal
    }
    private var label: Color { number.opacity(0.85) }

    var body: some View {
        ZStack {
            Circle().fill(fill)
            Circle().strokeBorder(ring, lineWidth: max(3, side * 0.03))
            VStack(spacing: side * 0.02) {
                Text("\(engine.bpm)")
                    .font(.system(size: side * 0.36, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
                    .foregroundStyle(number)
                Text("BPM")
                    .font(.system(size: max(9, side * 0.1), weight: .heavy))
                    .tracking(side * 0.02)
                    .foregroundStyle(label)
                if engine.playing {
                    BeatDots(beats: engine.meter.beats, current: demoHoldOne ? 1 : engine.beat, lit: lit)
                        .padding(.top, side * 0.01)
                }
            }
            .padding(.horizontal, side * 0.1)
        }
        .frame(width: side, height: side)
        .shadow(color: lit ? (isOne ? Theme.gold : Theme.teal).opacity(0.8) : (engine.playing ? Theme.teal.opacity(0.35) : .clear), radius: lit ? 8 : 5)
        .scaleEffect(lit ? 1.04 : 1)
        .animation(.easeOut(duration: 0.06), value: lit)
        .contentShape(Circle())
        .onTapGesture { engine.toggle() }
        .gesture(
            DragGesture(minimumDistance: 6)
                .onChanged { value in
                    let c = CGPoint(x: side / 2, y: side / 2)
                    let dx = value.location.x - c.x
                    let dy = value.location.y - c.y
                    // Mitte ist tote Zone: nur Tippen, kein Drehen.
                    guard hypot(dx, dy) > side * 0.22 else { lastAngle = nil; return }
                    let angle = atan2(dy, dx) * 180 / .pi
                    defer { lastAngle = angle }
                    guard let last = lastAngle else { return }
                    var delta = angle - last
                    if delta > 180 { delta -= 360 }
                    if delta < -180 { delta += 360 }
                    acc += delta
                    let steps = Int((acc / degPerBpm).rounded(.towardZero))
                    if steps != 0 {
                        acc -= Double(steps) * degPerBpm
                        engine.userSetTempo(engine.bpm + steps)
                    }
                }
                .onEnded { _ in lastAngle = nil; acc = 0 }
        )
        .onChange(of: engine.beat) { _, newValue in
            guard newValue > 0 else { return }
            flash = true
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) { flash = false }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Tempo \(engine.bpm) Schläge pro Minute")
        .accessibilityValue(engine.playing ? "läuft" : "gestoppt")
        .accessibilityHint("Tippen startet oder stoppt. Mit der Krone ändern.")
        .accessibilityAddTraits(.isButton)
    }
}

private struct BeatDots: View {
    var beats: Int
    var current: Int
    var lit: Bool

    var body: some View {
        HStack(spacing: 4) {
            ForEach(1 ... max(1, beats), id: \.self) { number in
                let on = current == number
                Circle()
                    .fill(on ? (number == 1 && !lit ? Theme.gold : Theme.onTeal) : Theme.onTeal.opacity(0.28))
                    .frame(width: on ? 7 : 5, height: on ? 7 : 5)
                    .overlay(Circle().stroke(number == 1 && on && !lit ? Theme.onTeal.opacity(0.5) : .clear, lineWidth: 0.8))
            }
        }
        .accessibilityHidden(true)
    }
}

/// Zweiter Bildschirm: Taktart und Ton. Zurück über den Pfeil oben links oder Wischen.
struct SettingsView: View {
    @ObservedObject var engine: MetronomeEngine

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                Text("Taktart")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Theme.gray)
                    .frame(maxWidth: .infinity, alignment: .leading)
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 6), GridItem(.flexible(), spacing: 6)], spacing: 6) {
                    ForEach(Meter.allCases) { meter in
                        let selected = engine.meter == meter
                        Button {
                            engine.setMeter(meter)
                        } label: {
                            Text(meter.label)
                                .font(.system(size: 18, weight: .bold, design: .rounded))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 9)
                                .foregroundStyle(selected ? Theme.onTeal : Theme.teal)
                                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(selected ? Theme.teal : Theme.line))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Taktart \(meter.label)")
                        .accessibilityAddTraits(selected ? .isSelected : [])
                    }
                }
                Text("Ton")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Theme.gray)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 4)
                Button {
                    engine.setSound(!engine.soundOn)
                } label: {
                    Text(engine.soundOn ? "an" : "aus")
                        .font(.system(size: 18, weight: .bold, design: .rounded))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 9)
                        .foregroundStyle(engine.soundOn ? Theme.onTeal : Theme.gray)
                        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(engine.soundOn ? Theme.teal : Theme.line))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(engine.soundOn ? "Ton an" : "Ton aus")
                .accessibilityHint("Tippen zum Umschalten")
                if engine.toneProblem {
                    Text("Ton geht gerade nicht")
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(Theme.gray)
                }
                Text("Das Klopfen am Handgelenk läuft immer.")
                    .font(.system(size: 10, weight: .medium))
                    .foregroundStyle(Theme.gray)
                    .multilineTextAlignment(.center)
                    .padding(.top, 2)
            }
            .padding(.horizontal, 4)
        }
        .background(Theme.ink.ignoresSafeArea())
        .navigationTitle("Einstellungen")
        .navigationBarTitleDisplayMode(.inline)
    }
}

#Preview {
    ContentView()
}
