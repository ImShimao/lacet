import AppIntents
import SwiftUI

// La sortie, dessinée hors de l'app : le bandeau, les chiffres, la ligne du
// parcours. Le même bloc que l'écran de course, pour ne rien réapprendre.
//
// **Écrit pour ne jamais rendre du vide.** Sur l'iPhone de test, iOS a déjà accepté
// une activité sans rien en dessiner. Chaque zone porte donc son propre fond, chaque
// valeur un repli (« — »), et rien ici ne peut échouer à l'affichage : le chrono
// compte depuis une date passée, sans intervalle qui pourrait être à l'envers.
//
// Aucune dépendance à ActivityKit : `apercu/` compile ce fichier sur un Mac pour en
// photographier tous les moments.

typealias RunState = LacetRunAttributes.ContentState

private func rgb(_ hex: UInt32) -> Color {
    Color(red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255)
}

/// Les couleurs du thème sombre de l'app (`styles/01-base.css`, `28-ask.css`).
enum Ink {
    static let backdrop = rgb(0x0E1114)
    static let raised = rgb(0x1B2027)
    static let button = rgb(0x323A46)
    static let track = rgb(0x2A3340)
    static let soft = rgb(0xAEB7C4)
    /// Le parcours est bleu, quel que soit l'accent choisi.
    static let way = rgb(0x4C87FF)
    static let warn = rgb(0xFFD426)
    static let onWarn = rgb(0x1C1600)
    static let danger = rgb(0xFF5A52)
}

/// Un accent par sa clé, dans ses teintes du thème sombre : le blanc y tient 4,5:1.
func lacetShade(_ key: String?) -> Color {
    switch key {
    case "violet": return rgb(0x8447F0)
    case "rose": return rgb(0xDB2A72)
    case "green": return rgb(0x178745)
    default: return rgb(0x2F6DF2)
    }
}

/// Ce qu'on affiche quand une valeur manque — plutôt qu'un espace vide.
private func shown(_ value: String?, _ fallback: String = "—") -> String {
    let text = (value ?? "").trimmingCharacters(in: .whitespaces)
    return text.isEmpty ? fallback : text
}

/// Une sortie et ce qu'il faut pour la dessiner.
struct RunLook {
    let state: RunState
    let accent: Color
    let words: LacetRunAttributes
    /// L'app ne donne plus signe de vie : iOS l'a sans doute arrêtée.
    let silent: Bool

    var warns: Bool { state.tone == "warn" && !silent }
    var ground: Color { silent || state.tone == "dark" ? Ink.raised : warns ? Ink.warn : accent }
    var ink: Color { warns ? Ink.onWarn : .white }
    var title: String { silent ? words.word("stopped", "Guidage arrêté") : shown(state.title, "Sortie en cours") }
    var line: String { silent ? words.word("reopen", "ouvre Lacet pour reprendre") : state.line }
    var glyph: String { silent ? "silent" : state.glyph }
    var hasBanner: Bool { silent || state.tone != "none" }
    /// Le chrono ne défile que si l'on court, et si l'app est là pour le corriger.
    var runs: Bool { !silent && !state.paused && !state.done }
    /// En pause, les chiffres s'effacent un peu : ils ne bougent plus.
    var figureInk: Color { runs || state.done ? .white : Ink.soft }
}

/// Le dessin d'un bandeau : une flèche, ou ce qui arrive.
struct Glyph: View {
    let name: String
    var size: CGFloat

    var body: some View {
        if name == "free" {
            LaceMark().stroke(style: StrokeStyle(lineWidth: size * 0.15, lineCap: .round)).frame(width: size * 1.25, height: size * 0.95)
        } else {
            Image(systemName: symbol(for: name)).font(.system(size: size, weight: .bold))
        }
    }
}

/// Le pictogramme d'un virage, tel que le nomme le moteur (`navigation.js`), ou d'un moment.
func symbol(for glyph: String) -> String {
    switch glyph {
    case "finish": return "flag.checkered"
    case "start": return "figure.run"
    case "lap": return "arrow.clockwise"
    case "uturn": return "arrow.uturn.down"
    case "slight_left": return "arrow.up.left"
    case "slight_right": return "arrow.up.right"
    case "left", "sharp_left": return "arrow.turn.up.left"
    case "right", "sharp_right": return "arrow.turn.up.right"
    case "stray", "silent": return "exclamationmark.triangle.fill"
    case "pause": return "pause.fill"
    case "gps": return "location.slash.fill"
    case "reroute": return "arrow.triangle.2.circlepath"
    default: return "arrow.up"
    }
}

/// Le fil du logo (`IN` et `OUT`, `src/Logo.jsx`), étiré à son cadre.
struct LaceMark: Shape {
    func path(in rect: CGRect) -> Path {
        // Le fil occupe 60 unités sur 41 dans le carré de 64 d'origine.
        let at = { (x: CGFloat, y: CGFloat) in
            CGPoint(x: rect.minX + (x - 2) / 60 * rect.width, y: rect.minY + (y - 11.5) / 41 * rect.height)
        }
        var path = Path()
        path.move(to: at(2, 52.5))
        path.addCurve(to: at(47.5, 27), control1: at(26, 51), control2: at(47.5, 46))
        path.addCurve(to: at(32, 11.5), control1: at(47.5, 18.44), control2: at(40.56, 11.5))
        path.addCurve(to: at(16.5, 27), control1: at(23.44, 11.5), control2: at(16.5, 18.44))
        path.addCurve(to: at(62, 52.5), control1: at(16.5, 46), control2: at(38, 51))
        return path
    }
}

/// « 120 m » : le nombre en grand, l'unité en petit. Un mot s'écrit d'une seule taille.
struct Measure: View {
    let text: String
    let size: CGFloat
    var unitInk: Color? = nil

    var body: some View {
        let parts = text.split(separator: " ").map(String.init)
        if let unit = parts.last, parts.count > 1, text.contains(where: \.isNumber) {
            let number = parts.dropLast().joined(separator: " ")
            // À 0,6, « 11,22 km » finissait en « 11,22… » sur un écran de 320 points.
            (Text(number).font(.system(size: size, weight: .bold).monospacedDigit()) + small(unit))
                .lineLimit(1)
                .minimumScaleFactor(0.5)
        } else {
            Text(text).font(.system(size: size * 0.68, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6)
        }
    }

    /// Sans encre à elle, l'unité garde celle du nombre. `foregroundColor(nil)` lui
    /// donnait celle du système : blanche sur la vignette claire d'un iPhone en sombre.
    private func small(_ unit: String) -> Text {
        let text = Text(" \(unit)").font(.system(size: size * 0.55, weight: .semibold))
        return unitInk.map { text.foregroundColor($0) } ?? text
    }
}

/// « Encore *3,9 km*, *27 min* » : ce qui est entre étoiles en blanc gras, le reste en gris.
func starred(_ text: String?) -> Text {
    (text ?? "").components(separatedBy: "*").enumerated().reduce(Text("")) { all, part in
        let bold = part.offset % 2 == 1
        return all + Text(part.element).fontWeight(bold ? .bold : .regular).foregroundColor(bold ? .white : Ink.soft)
    }
}

/// Un chiffre du bloc : le chrono défile seul tant qu'on court.
struct FigureText: View {
    let figure: LacetRunAttributes.Figure?
    let look: RunLook
    var size: CGFloat = 20
    var align: TextAlignment = .leading

    var body: some View {
        if let since = look.state.since, figure?.clock == true, look.runs {
            Text(Date(timeIntervalSince1970: since / 1000), style: .timer)
                .font(.system(size: size, weight: .bold).monospacedDigit())
                .multilineTextAlignment(align)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        } else {
            (Text(shown(figure?.value)).font(.system(size: size, weight: .bold).monospacedDigit())
                + Text(figure.map { $0.unit.isEmpty ? "" : " \($0.unit)" } ?? "").font(.system(size: size * 0.68)).foregroundColor(Ink.soft))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
    }
}

/// Le bandeau : le dessin, la distance ou deux mots, et la rue.
struct Banner: View {
    let look: RunLook
    var size: CGFloat = 38

    var body: some View {
        HStack(spacing: 11) {
            Glyph(name: look.glyph, size: size * 0.74).frame(width: size)
            if look.title.contains(where: \.isNumber) {
                Measure(text: look.title, size: size, unitInk: look.ink).layoutPriority(1)
                Text(look.line).font(.system(size: 17, weight: .semibold)).lineLimit(2).minimumScaleFactor(0.65)
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    Text(look.title).font(.system(size: 22, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6)
                    if !look.line.isEmpty {
                        Text(look.line).font(.system(size: 15, weight: .medium)).lineLimit(1).minimumScaleFactor(0.7)
                    }
                }
            }
            Spacer(minLength: 0)
        }
        .foregroundColor(look.ink)
    }
}

/// Pause et Reprendre, sans ouvrir l'app. Avant iOS 17, rien ne se touche ici.
struct PauseButton: View {
    let look: RunLook
    var size: CGFloat = 46

    var body: some View {
        #if os(iOS)
        if #available(iOS 17.0, *), !look.silent {
            Button(intent: PauseRunIntent(paused: !look.state.paused)) { label }.buttonStyle(.plain)
        }
        #else
        if !look.silent { label }
        #endif
    }

    @ViewBuilder private var label: some View {
        if look.state.paused {
            HStack(spacing: 7) {
                Image(systemName: "play.fill").font(.system(size: 15, weight: .bold))
                Text(look.words.word("resume", "Reprendre")).font(.system(size: 17, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
            }
            .foregroundColor(.white)
            .padding(.horizontal, 15)
            .frame(height: 40)
            .background(Capsule().fill(look.accent))
        } else {
            Image(systemName: "pause.fill")
                .font(.system(size: size * 0.42, weight: .bold))
                .foregroundColor(.white)
                .frame(width: size, height: size)
                .background(Circle().fill(Ink.button))
                .accessibilityLabel(look.words.word("pause", "Pause"))
        }
    }
}

/// Le parcours déroulé : ce qui est fait, où l'on en est, et devant, les passages le
/// long d'une route. En course libre, un cran par kilomètre. Dessiné à la main : rien
/// qui puisse échouer.
struct RunLine: View {
    let state: RunState

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width - 14
            let x = { (part: Double) in 7 + w * CGFloat(min(1, max(0, part))) }
            let mid = geo.size.height / 2
            ZStack {
                Capsule().fill(Ink.track).frame(width: w + 6, height: 6).position(x: 7 + w / 2, y: mid)
                ForEach(Array((state.watch ?? []).enumerated()), id: \.offset) { _, part in
                    let width = max(3, x(part.to) - x(part.from))
                    Rectangle().fill(part.red ? Ink.danger : Ink.warn).frame(width: width, height: 6).position(x: x(part.from) + width / 2, y: mid)
                }
                if state.ticks == nil || state.ticks?.isEmpty == true {
                    Circle().strokeBorder(Ink.soft, lineWidth: 2.5).background(Circle().fill(Ink.backdrop)).frame(width: 11, height: 11).position(x: x(1), y: mid)
                }
                let done = x(state.progress) - 4
                Capsule().fill(Ink.way).frame(width: max(6, done), height: 6).position(x: 4 + max(6, done) / 2, y: mid)
                ForEach(Array((state.ticks ?? []).enumerated()), id: \.offset) { _, part in
                    Capsule().fill(Color.white).frame(width: 2.5, height: 13).position(x: x(part), y: mid)
                }
                Circle().fill(Color.white).frame(width: 14, height: 14).position(x: x(state.progress), y: mid)
                Circle().fill(Ink.way).frame(width: 7, height: 7).position(x: x(state.progress), y: mid)
            }
        }
        .frame(height: 14)
        .accessibilityHidden(true)
    }
}

/// Sous la ligne : ce qui reste, et l'heure du retour.
struct Foot: View {
    let state: RunState

    var body: some View {
        HStack(spacing: 8) {
            starred(state.left).lineLimit(1).minimumScaleFactor(0.7)
            Spacer(minLength: 0)
            starred(state.right).lineLimit(1).minimumScaleFactor(0.7)
        }
        .font(.system(size: 14).monospacedDigit())
    }
}

/// L'écran verrouillé. Apple coupe ce qui dépasse 160 points de haut : le bandeau en
/// prend 52, le bloc 106.
struct LockScreenView: View {
    let look: RunLook

    private var state: RunState { look.state }

    var body: some View {
        if state.done {
            FinishedView(state: state)
        } else {
            VStack(spacing: 0) {
                if look.hasBanner {
                    HStack(spacing: 8) {
                        Banner(look: look)
                        if state.paused { PauseButton(look: look) }
                    }
                    .padding(.leading, 14)
                    .padding(.trailing, 10)
                    .frame(height: 52)
                    .background(look.ground)
                }
                VStack(spacing: 5) {
                    HStack(spacing: 10) {
                        Measure(text: "\(shown(state.km)) \(state.unit)", size: look.hasBanner ? 46 : 58, unitInk: Ink.soft)
                            .foregroundColor(look.figureInk)
                        Spacer(minLength: 0)
                        VStack(alignment: .leading, spacing: 1) {
                            FigureText(figure: state.figures.first, look: look, size: look.hasBanner ? 20 : 23)
                            FigureText(figure: state.figures.dropFirst().first, look: look, size: look.hasBanner ? 20 : 23)
                        }
                        .foregroundColor(look.figureInk)
                        .frame(width: 100, alignment: .leading)
                        if !state.paused { PauseButton(look: look) }
                    }
                    .frame(height: look.hasBanner ? 52 : 72)
                    RunLine(state: state)
                    Foot(state: state)
                }
                .padding(.horizontal, 16)
                .padding(.top, look.hasBanner ? 4 : 12)
                .padding(.bottom, 11)
            }
            .frame(maxWidth: .infinity)
        }
    }
}

/// L'arrivée : la boucle courue, et ses chiffres.
struct FinishedView: View {
    let state: RunState

    var body: some View {
        HStack(spacing: 18) {
            if let shape = state.shape, shape.count >= 4 {
                LoopShape(points: shape).aspectRatio(1, contentMode: .fit).frame(maxWidth: 118, maxHeight: 118)
            }
            VStack(alignment: .leading, spacing: 10) {
                Measure(text: "\(shown(state.km)) \(state.unit)", size: 50, unitInk: Ink.soft)
                HStack(alignment: .top, spacing: 14) {
                    ForEach(Array(state.figures.enumerated()), id: \.offset) { _, figure in
                        VStack(alignment: .leading, spacing: 1) {
                            Text(shown(figure.value)).font(.system(size: 19, weight: .bold).monospacedDigit())
                            Text(figure.unit).font(.system(size: 14)).foregroundColor(Ink.soft)
                        }
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                    }
                }
            }
            .foregroundColor(.white)
            // Les chiffres d'abord : le dessin prend la place qu'ils laissent. Sur un
            // écran de 320 points, « 1:46:24 » finissait en « 1:… ».
            .layoutPriority(1)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Le tracé couru, le départ marqué d'un point blanc.
struct LoopShape: View {
    let points: [Double]

    var body: some View {
        GeometryReader { geo in
            let k = (min(geo.size.width, geo.size.height) - 12) / 100
            let at = { (i: Int) in CGPoint(x: 6 + points[2 * i] * k, y: 6 + points[2 * i + 1] * k) }
            ZStack {
                Path { path in
                    path.move(to: at(0))
                    for i in 1 ..< points.count / 2 { path.addLine(to: at(i)) }
                }
                .stroke(Ink.way, style: StrokeStyle(lineWidth: 5, lineCap: .round, lineJoin: .round))
                Circle().fill(Ink.backdrop).frame(width: 15, height: 15).position(at(0))
                Circle().fill(Color.white).frame(width: 11, height: 11).position(at(0))
            }
        }
        .accessibilityHidden(true)
    }
}

// --- la Dynamic Island -------------------------------------------------------

/// Repliée, à gauche : le dessin dans sa couleur.
struct IslandBadge: View {
    let look: RunLook
    var round = false

    var body: some View {
        Glyph(name: look.glyph, size: 14)
            .foregroundColor(look.ink)
            .frame(width: round ? 25 : 40, height: round ? 25 : 25)
            .background(Capsule().fill(look.ground))
    }
}

/// Repliée, à droite : le virage, l'alerte, ou les kilomètres.
struct IslandShort: View {
    let look: RunLook

    var body: some View {
        if look.warns || look.silent {
            Text("!").font(.system(size: 16, weight: .heavy)).foregroundColor(Ink.onWarn).frame(width: 25, height: 25).background(Circle().fill(Ink.warn))
        } else {
            Text(shown(look.state.short, "Lacet"))
                .font(.system(size: 15, weight: .bold).monospacedDigit())
                .foregroundColor(look.figureInk)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
    }
}

/// Ouverte, de part et d'autre de la caméra : les kilomètres et le temps ; en
/// course libre, où les kilomètres prennent la place du bandeau, le temps et l'allure.
struct IslandCorner: View {
    let look: RunLook
    let leading: Bool

    var body: some View {
        Group {
            if look.hasBanner || look.state.done {
                if leading {
                    Measure(text: "\(shown(look.state.km)) \(look.state.unit)", size: 22, unitInk: Ink.soft)
                } else {
                    FigureText(figure: look.state.figures.first, look: look, size: 22, align: .trailing)
                }
            } else {
                FigureText(figure: leading ? look.state.figures.first : look.state.figures.dropFirst().first, look: look, size: 22, align: leading ? .leading : .trailing)
            }
        }
        .foregroundColor(look.figureInk)
        .padding(leading ? .leading : .trailing, 6)
        .padding(.top, 2)
    }
}

/// Ouverte, dessous : le bandeau et la pause, la ligne, ce qui reste.
struct IslandBottom: View {
    let look: RunLook

    var body: some View {
        if look.state.done {
            HStack(spacing: 14) {
                ForEach(Array(look.state.figures.dropFirst().enumerated()), id: \.offset) { _, figure in
                    FigureText(figure: figure, look: look, size: 22)
                }
                Spacer(minLength: 0)
            }
            .foregroundColor(.white)
            .padding(.horizontal, 6)
        } else {
            VStack(spacing: 7) {
                HStack(spacing: 8) {
                    if look.hasBanner {
                        Banner(look: look, size: 34)
                            .padding(.horizontal, 13)
                            .frame(height: 50)
                            .background(Capsule().fill(look.ground))
                    } else {
                        Measure(text: "\(shown(look.state.km)) \(look.state.unit)", size: 48, unitInk: Ink.soft)
                            .foregroundColor(.white)
                            .frame(height: 50)
                            .padding(.leading, 6)
                        Spacer(minLength: 0)
                    }
                    PauseButton(look: look, size: 50)
                }
                RunLine(state: look.state).padding(.horizontal, 4)
                Foot(state: look.state).padding(.horizontal, 6)
            }
        }
    }
}
