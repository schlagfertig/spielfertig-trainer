import SwiftUI

struct SettingsPage: View {
    @ObservedObject var engine: MetronomeEngine
    var close: () -> Void

    var body: some View {
        VStack(spacing: 4) {
            Text(engine.mode.longTitle)
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(Theme.teal)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Text(blurb)
                .font(.system(size: 10))
                .foregroundStyle(Theme.gray)
                .multilineTextAlignment(.center)
                .lineLimit(3)
                .minimumScaleFactor(0.8)
            controls
            Button(action: close) {
                Text("Fertig")
                    .font(.system(size: 15, weight: .bold, design: .rounded))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 5)
                    .background(
                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                            .fill(Theme.teal)
                    )
                    .foregroundStyle(Theme.onTeal)
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 4)
    }

    @ViewBuilder
    private var controls: some View {
        switch engine.mode {
        case .hold:
            EmptyView()
        case .ramp:
            VStack(spacing: 4) {
                TuneRow(title: "schneller um", value: "+\(engine.step)", down: { engine.setStep(engine.step - 1) }, up: { engine.setStep(engine.step + 1) })
                TuneRow(title: "alle", value: takt(engine.everyBars), down: { engine.setEvery(engine.everyBars - 1) }, up: { engine.setEvery(engine.everyBars + 1) })
                TuneRow(title: "bis", value: "\(engine.cap)", down: { engine.setCap(engine.cap - 1) }, up: { engine.setCap(engine.cap + 1) })
            }
        case .noClick:
            VStack(spacing: 4) {
                TuneRow(title: "mit Click", value: takt(engine.clickBars), down: { engine.setClickBars(engine.clickBars - 1) }, up: { engine.setClickBars(engine.clickBars + 1) })
                TuneRow(title: "ohne Click", value: takt(engine.gapBars), down: { engine.setGapBars(engine.gapBars - 1) }, up: { engine.setGapBars(engine.gapBars + 1) })
            }
        }
    }

    private var blurb: String {
        switch engine.mode {
        case .hold:
            return "Das Tempo bleibt. Die Krone dreht es, auch auf dieser Seite."
        case .ramp:
            return "Alle paar Takte ein Stück schneller, bis zum Ziel."
        case .noClick:
            return "Takte mit Click, dann Takte ganz still. Danach wieder von vorn."
        }
    }

    private func takt(_ count: Int) -> String {
        count == 1 ? "1 Takt" : "\(count) Takte"
    }
}

private struct TuneRow: View {
    var title: String
    var value: String
    var down: () -> Void
    var up: () -> Void

    var body: some View {
        HStack(spacing: 6) {
            stepButton(system: "minus", label: "\(title) weniger", action: down)
            VStack(spacing: 0) {
                Text(title)
                    .font(.system(size: 9, weight: .semibold))
                    .foregroundStyle(Theme.gray)
                Text(value)
                    .font(.system(size: 14, weight: .bold, design: .rounded))
                    .foregroundStyle(Theme.teal)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            .frame(maxWidth: .infinity)
            stepButton(system: "plus", label: "\(title) mehr", action: up)
        }
    }

    private func stepButton(system: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: system)
                .font(.system(size: 12, weight: .bold))
                .frame(width: 26, height: 26)
                .background(Circle().fill(Theme.line))
                .foregroundStyle(Theme.teal)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}
