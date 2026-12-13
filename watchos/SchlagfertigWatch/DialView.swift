import SwiftUI
import CoreText

// Das Rad der iPhone-App (SpinDial mit Clickwheel, src/lib/metronome.jsx) für die Uhr.
// Alle Maße stammen aus der App (Radius des Kreises = 75 px) und werden mit k = r0 / 75 skaliert:
//  - heller Teal-Ring (3,5 px), Innenfläche: Ruhe = leer, läuft = Teal, Schlag = Weiß mit Leuchten und 1,07-fach
//  - Lünette: Band bis 1,3 × Radius, 60 Striche (jeder fünfte länger, drehen mit dem Tempo, 6° je BPM), „−“ links, „+“ rechts
//  - in Ruhe ragt die Lünette nur 14 px über den Kreis; beim Berühren öffnet sie sich ganz:
//    breiteres, helleres Band, „ZUM EINSTELLEN DREHEN“ im Bogen oben, Daumen am Finger, zwei gebogene Pfeile außen
//  - Zahl in Space Mono Bold (0,36 × Durchmesser), Beschriftung START/STOP in Figtree ExtraBold, gesperrt

enum SFFont {
    static let mono = "SpaceMono-Bold"
    static let label = "Figtree-ExtraBold"

    /// Die beiden Schriften liegen als .ttf im Uhr-Paket (watchNative.mjs entpackt sie) und werden beim Start angemeldet.
    static func register() {
        for name in [mono, label] {
            if let url = Bundle.main.url(forResource: name, withExtension: "ttf") {
                CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
            }
        }
    }

    static func advances(_ text: [Character], size: CGFloat) -> [CGFloat] {
        let font = CTFontCreateWithName(label as CFString, size, nil)
        return text.map { ch in
            var units = Array(String(ch).utf16)
            var glyphs = [CGGlyph](repeating: 0, count: units.count)
            CTFontGetGlyphsForCharacters(font, &units, &glyphs, units.count)
            var advance = CGSize.zero
            CTFontGetAdvancesForGlyphs(font, .horizontal, glyphs, &advance, 1)
            return advance.width
        }
    }
}

/// Maße des Rads. r0 = Radius des Kreises in Punkten.
struct DialGeometry {
    let r0: CGFloat
    var k: CGFloat { r0 / 75 }
    var ro: CGFloat { r0 * 1.3 }              // Außenrand der Lünette (offen)
    var ri: CGFloat { r0 + k }                // Innenrand
    var mid: CGFloat { (ri + ro) / 2 }
    var restOuter: CGFloat { r0 + 14 * k }    // in Ruhe ragt die Lünette so weit heraus
    var restScale: CGFloat { restOuter / ro }
    var pad: CGFloat { 22 * k }               // Platz für die Pfeile außerhalb
    var canvas: CGFloat { 2 * (ro + pad) }
}

struct Thumb: Equatable {
    var deg: Double
    var r: CGFloat
}

private func polar(_ c: CGPoint, _ r: CGFloat, _ deg: Double) -> CGPoint {
    let a = deg * Double.pi / 180
    return CGPoint(x: c.x + r * CGFloat(cos(a)), y: c.y + r * CGFloat(sin(a)))
}

/// Kreisbogen als Linienzug (Winkel in Grad, y nach unten wie in der App).
private func arcPath(_ c: CGPoint, _ r: CGFloat, from a0: Double, to a1: Double) -> Path {
    var p = Path()
    let steps = max(2, Int(abs(a1 - a0) / 2))
    for i in 0 ... steps {
        let deg = a0 + (a1 - a0) * Double(i) / Double(steps)
        let pt = polar(c, r, deg)
        if i == 0 { p.move(to: pt) } else { p.addLine(to: pt) }
    }
    return p
}

/// Dicke Pfeilspitze wie fatTip() in der App.
private func arrowHead(_ c: CGPoint, _ r: CGFloat, _ deg: Double, _ dir: Double, _ k: CGFloat) -> Path {
    let p = polar(c, r, deg)
    let a = deg * Double.pi / 180
    let t = (deg + dir * 90) * Double.pi / 180
    let px = CGFloat(cos(t)), py = CGFloat(sin(t))
    let tx = CGFloat(cos(a) * dir), ty = CGFloat(sin(a) * dir)
    let s = 8 * k, b = 5.6 * k, e = 0.5 * k
    var path = Path()
    path.move(to: CGPoint(x: p.x + tx * s, y: p.y + ty * s))
    path.addLine(to: CGPoint(x: p.x - px * b - tx * e, y: p.y - py * b - ty * e))
    path.addLine(to: CGPoint(x: p.x + px * b - tx * e, y: p.y + py * b - ty * e))
    path.closeSubpath()
    return path
}

/// Fläche außerhalb des Kreises (gerade-ungerade Füllung), damit die Lünette unter dem Kreis verschwindet.
private struct OutsideCircle: Shape {
    var radius: CGFloat
    func path(in rect: CGRect) -> Path {
        var p = Path(rect)
        let c = CGPoint(x: rect.midX, y: rect.midY)
        p.addEllipse(in: CGRect(x: c.x - radius, y: c.y - radius, width: 2 * radius, height: 2 * radius))
        return p
    }
}

/// Lünette: Band, Außenlinie, Striche, − und +, offen auch Pfeile, Hinweis und Daumen.
private struct Bezel: View {
    var r0: CGFloat
    var bpm: Int
    var open: Bool
    var thumb: Thumb?

    var body: some View {
        let g = DialGeometry(r0: r0)
        Canvas { ctx, size in
            let k = g.k
            let c = CGPoint(x: size.width / 2, y: size.height / 2)
            let teal = Theme.teal

            // Drehbahn (Greifzone)
            let track = Path(ellipseIn: CGRect(x: c.x - g.mid, y: c.y - g.mid, width: 2 * g.mid, height: 2 * g.mid))
            ctx.stroke(track, with: .color(teal.opacity(open ? 0.14 : 0.09)), lineWidth: g.ro - g.ri)
            let edge = Path(ellipseIn: CGRect(x: c.x - (g.ro - 0.75 * k), y: c.y - (g.ro - 0.75 * k), width: 2 * (g.ro - 0.75 * k), height: 2 * (g.ro - 0.75 * k)))
            ctx.stroke(edge, with: .color(teal.opacity(open ? 0.55 : 0.32)), lineWidth: 1.5 * k)

            // 60 Striche, drehen mit dem Tempo (6° je BPM)
            let rot = Double((bpm * 6) % 360)
            var minor = Path()
            var major = Path()
            for i in 0 ..< 60 {
                let deg = Double(i) * 6 + rot
                let isMajor = i % 5 == 0
                var line = Path()
                line.move(to: polar(c, g.ro - (isMajor ? 7.5 : 5) * k, deg))
                line.addLine(to: polar(c, g.ro - 2.5 * k, deg))
                if isMajor { major.addPath(line) } else { minor.addPath(line) }
            }
            let tickColor = GraphicsContext.Shading.color(teal.opacity(open ? 0.75 : 0.3))
            ctx.stroke(minor, with: tickColor, style: StrokeStyle(lineWidth: 1.2 * k, lineCap: .round))
            ctx.stroke(major, with: tickColor, style: StrokeStyle(lineWidth: 2 * k, lineCap: .round))

            // − links, + rechts
            let markSize = max(12 * k, min(20 * k, (g.ro - g.ri) * 0.95))
            let markColor = teal.opacity(open ? 1 : 0.55)
            ctx.draw(Text("−").font(.custom(SFFont.label, fixedSize: markSize)).foregroundColor(markColor), at: polar(c, g.mid, 180), anchor: .center)
            ctx.draw(Text("+").font(.custom(SFFont.label, fixedSize: markSize)).foregroundColor(markColor), at: polar(c, g.mid, 0), anchor: .center)

            guard open else { return }

            // Pfeile außen (links gegen den Uhrzeigersinn, rechts im Uhrzeigersinn)
            let ra = g.ro + 9 * k
            let arrowStyle = StrokeStyle(lineWidth: 2.6 * k, lineCap: .round)
            ctx.stroke(arcPath(c, ra, from: 206, to: 154), with: .color(teal), style: arrowStyle)
            ctx.fill(arrowHead(c, ra, 154, -1, k), with: .color(teal))
            ctx.stroke(arcPath(c, ra, from: 334, to: 386), with: .color(teal), style: arrowStyle)
            ctx.fill(arrowHead(c, ra, 26, 1, k), with: .color(teal))

            // Hinweis im Bogen oben
            let hint = Array("ZUM EINSTELLEN DREHEN")
            var fs = 10.5 * k
            var adv = SFFont.advances(hint, size: fs)
            var total = adv.reduce(0, +) + 0.1 * fs * CGFloat(hint.count - 1)
            let avail = g.mid * CGFloat(152.0 * Double.pi / 180) * 0.95
            if total > avail {
                fs = max(7 * k, fs * avail / total)
                adv = SFFont.advances(hint, size: fs)
                total = adv.reduce(0, +) + 0.1 * fs * CGFloat(hint.count - 1)
            }
            var cursor = -total / 2
            for (i, ch) in hint.enumerated() {
                let centre = cursor + adv[i] / 2
                let deg = 270 + Double(centre / g.mid) * 180 / Double.pi
                let at = polar(c, g.mid, deg)
                ctx.drawLayer { layer in
                    layer.translateBy(x: at.x, y: at.y)
                    layer.rotate(by: .degrees(deg + 90))
                    layer.draw(Text(String(ch)).font(.custom(SFFont.label, fixedSize: fs)).foregroundColor(teal), at: .zero, anchor: .center)
                }
                cursor += adv[i] + 0.1 * fs
            }

            // Daumen am Finger
            if let th = thumb {
                let tr = (g.ro - g.ri) * 0.3
                let rr = min(g.ro - tr, max(g.ri + tr, th.r))
                let p = polar(c, rr, th.deg)
                let rect = CGRect(x: p.x - tr, y: p.y - tr, width: 2 * tr, height: 2 * tr)
                ctx.drawLayer { layer in
                    layer.addFilter(.shadow(color: teal.opacity(0.9), radius: 3 * k))
                    layer.fill(Path(ellipseIn: rect), with: .color(teal))
                }
                ctx.stroke(Path(ellipseIn: rect), with: .color(Color(red: 244.0 / 255, green: 247.0 / 255, blue: 246.0 / 255).opacity(0.75)), lineWidth: 1.4 * k)
            }
        }
        .frame(width: g.canvas, height: g.canvas)
    }
}

struct DialView: View {
    @ObservedObject var engine: MetronomeEngine
    var r0: CGFloat
    /// Wird hochgezählt, wenn die Krone das Tempo ändert: Lünette kurz öffnen.
    var crownPing: Int

    @State private var open = false
    @State private var thumb: Thumb?
    @State private var flash = false
    @State private var closeItem: DispatchWorkItem?
    @State private var drag: DragState?

    // Nur für Bildschirmfotos im Prüf-Build (Simulator).
    private let demoFlash = ProcessInfo.processInfo.arguments.contains("-sfDemoFlash")
    private let demoOpen = ProcessInfo.processInfo.arguments.contains("-sfDemoOpen")
    private let demoCalm = ProcessInfo.processInfo.arguments.contains("-sfDemoCalm")

    struct DragState {
        var last: Double
        var acc: Double = 0
        var moved: CGFloat = 0
        var x: CGFloat
        var y: CGFloat
        var bpm: Int
        var dragging = false
    }

    private var g: DialGeometry { DialGeometry(r0: r0) }
    private var lit: Bool { flash || (demoFlash && engine.playing) }

    private var fill: Color { lit ? .white : (engine.playing ? Theme.teal : .clear) }
    private var ring: Color { lit ? .white : Theme.teal }
    private var number: Color { lit ? Theme.teal : (engine.playing ? Theme.ink : Theme.teal) }

    var body: some View {
        let k = g.k
        let size = 2 * r0
        let bpmSize = (size * 0.36).rounded()
        let labelSize = max(8 * k, (size * 0.11).rounded())
        ZStack {
            Image("Wasserzeichen")
                .resizable()
                .scaledToFit()
                .frame(width: size * 768 / 657, height: size * 768 / 657)
                .opacity(0.07)
                .accessibilityHidden(true)

            Bezel(r0: r0, bpm: engine.bpm, open: open, thumb: thumb)
                .scaleEffect(open ? 1 : g.restScale)
                .mask(OutsideCircle(radius: r0).fill(style: FillStyle(eoFill: true)).frame(width: g.canvas, height: g.canvas))
                .animation(.easeOut(duration: 0.25), value: open)
                .allowsHitTesting(false)

            ZStack {
                Circle().fill(fill)
                Circle().strokeBorder(ring, lineWidth: 3.5 * k)
                VStack(spacing: 4 * k) {
                    Text("\(engine.bpm)")
                        .font(.custom(SFFont.mono, fixedSize: bpmSize))
                        .kerning(-0.04 * bpmSize)
                        .foregroundStyle(number)
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)
                    Text(engine.playing ? "STOP" : "START")
                        .font(.custom(SFFont.label, fixedSize: labelSize))
                        .tracking(0.16 * labelSize)
                        .padding(.leading, 0.16 * labelSize)
                        .foregroundStyle(number)
                        .opacity(0.85)
                }
                .padding(.horizontal, 6 * k)
            }
            .frame(width: size, height: size)
            .shadow(color: lit ? Theme.teal : (engine.playing ? Theme.teal.opacity(0.45) : .clear), radius: lit ? 12 * k : 8 * k)
            .scaleEffect(lit ? 1.07 : 1)
            .animation(.linear(duration: 0.05), value: lit)
            .allowsHitTesting(false)
        }
        .frame(width: 2 * g.restOuter, height: 2 * g.restOuter)
        .contentShape(Circle())
        .gesture(dragGesture)
        .onChange(of: engine.beat) { _, newValue in
            guard newValue > 0, !demoCalm else { return }
            flash = true
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.09) { flash = false }
        }
        .onChange(of: crownPing) { _, _ in
            openWheel()
            closeSoon(1.2)
        }
        .onAppear {
            if demoOpen {
                open = true
                thumb = Thumb(deg: 25, r: g.mid)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Tempo \(engine.bpm) Schläge pro Minute")
        .accessibilityValue(engine.playing ? "läuft" : "gestoppt")
        .accessibilityHint("Tippen startet oder stoppt. Mit der Krone oder am Ring drehen ändert das Tempo.")
        .accessibilityAddTraits(.isButton)
    }

    private func openWheel() {
        closeItem?.cancel()
        open = true
    }

    private func closeSoon(_ seconds: Double) {
        closeItem?.cancel()
        guard !demoOpen else { return }
        let item = DispatchWorkItem { open = false; thumb = nil }
        closeItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: item)
    }

    /// Wie in der App: Tippen (ohne Drehen) = Start/Stopp; am Ring drehen = Tempo, außen feiner.
    private var dragGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                let centre = g.restOuter
                let dx = value.location.x - centre
                let dy = value.location.y - centre
                let ang = atan2(Double(dy), Double(dx))
                let dist = hypot(dx, dy)
                guard var d = drag else {
                    openWheel()
                    drag = DragState(last: ang, x: value.location.x, y: value.location.y, bpm: engine.bpm)
                    return
                }
                d.moved += hypot(value.location.x - d.x, value.location.y - d.y)
                d.x = value.location.x
                d.y = value.location.y
                // Mitte (tote Zone) oder noch kein echter Zug: Winkel nachführen, Tempo bleibt.
                if d.moved < 8 || dist < 0.62 * r0 {
                    d.last = ang
                    d.acc = 0
                    if d.dragging { thumb = Thumb(deg: ang * 180 / Double.pi, r: dist) }
                    drag = d
                    return
                }
                if !d.dragging {
                    d.dragging = true
                    d.last = ang
                    thumb = Thumb(deg: ang * 180 / Double.pi, r: dist)
                    drag = d
                    return
                }
                var delta = ang - d.last
                if delta > Double.pi { delta -= 2 * Double.pi }
                if delta < -Double.pi { delta += 2 * Double.pi }
                d.last = ang
                d.acc += delta
                thumb = Thumb(deg: ang * 180 / Double.pi, r: dist)
                let step = radPerBpm(dist: Double(dist), half: Double(r0))
                if abs(d.acc) >= step {
                    let steps = Int((d.acc / step).rounded(.towardZero))
                    d.acc -= Double(steps) * step
                    d.bpm = Tempo.clamp(d.bpm + steps)
                    engine.userSetTempo(d.bpm)
                }
                drag = d
            }
            .onEnded { _ in
                let d = drag
                drag = nil
                thumb = nil
                closeSoon(d?.dragging == true ? 0.7 : 1.2)
                if let d, !d.dragging { engine.toggle() }
            }
    }

    /// Wie radPerBpm() in der App: innen grob (6° je BPM), weiter außen feiner (bis 22°).
    private func radPerBpm(dist: Double, half: Double) -> Double {
        let reach = half * 2.96
        let t = min(1, max(0, dist / max(1, reach)))
        let coarse = 6 * Double.pi / 180
        let fine = 22 * Double.pi / 180
        return coarse + (fine - coarse) * t
    }
}
