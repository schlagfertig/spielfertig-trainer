import SwiftUI

// Hauptbildschirm: nur das Rad (DialView.swift), wie das SpinDial der iPhone-App. Ein kleiner Pfeil öffnet die
// Einstellungen (Taktart, Ton). Im Hintergrund ganz leicht das Logo.

struct ContentView: View {
    @StateObject private var engine = MetronomeEngine()
    @State private var crown = Double(Tempo.fallback)
    @State private var showSettings = false
    @State private var crownPing = 0
    @State private var wheelOpen = false
    @Environment(\.scenePhase) private var scenePhase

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
            // Rad so groß, dass die geöffnete Lünette samt Pfeilen (1,46 × Radius) in die Breite passt
            // und Rad, Hinweis und Pfeil-Knopf in die Höhe.
            let chevronHeight: CGFloat = 24
            let hintHeight: CGFloat = 11
            let byWidth = (geo.size.width / 2 - 2) / 1.46
            let byHeight = (geo.size.height - chevronHeight - hintHeight - 8) / (2 * 1.187)
            let r0 = max(40, min(byWidth, byHeight))
            ZStack {
                Theme.ink.ignoresSafeArea()
                VStack(spacing: 2) {
                    DialView(engine: engine, r0: r0, crownPing: crownPing, open: $wheelOpen)
                    Text("Zum Einstellen drehen")
                        .font(.custom(SFFont.label, fixedSize: 9))
                        .foregroundStyle(Theme.gray)
                        .frame(height: hintHeight)
                        .opacity(wheelOpen ? 0 : 1)
                        .accessibilityHidden(true)
                    Button {
                        showSettings = true
                    } label: {
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(Theme.teal)
                            .frame(width: 52, height: chevronHeight - 2)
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
            let tempo = Int(newValue.rounded())
            if tempo != engine.bpm { crownPing += 1 }
            engine.userSetTempo(tempo)
        }
        .onChange(of: engine.bpm) { _, newValue in
            if Int(crown.rounded()) != newValue { crown = Double(newValue) }
        }
        .toolbar(.hidden, for: .navigationBar)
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
