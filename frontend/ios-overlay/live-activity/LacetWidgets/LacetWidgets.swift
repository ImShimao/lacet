import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

/// L'extension qui dessine l'activité en direct d'une sortie.
///
/// Elle ne fait qu'afficher : l'app calcule tout et lui envoie des valeurs déjà
/// formatées (`LacetRunAttributes`).
///
/// **Écrite pour ne jamais rendre du vide.** Sur l'iPhone de test, iOS acceptait
/// l'activité — la Dynamic Island s'ouvrait sur l'app — et n'affichait qu'une
/// barre noire. Deux causes possibles : une vue qui ne dessine rien, ou un état
/// arrivé vide. Les deux sont traitées ici :
///
/// - chaque zone porte **son propre fond et un repère visible** (« LACET ») :
///   une vue qui s'affiche se voit, même si toutes les valeurs manquent ;
/// - chaque valeur a un **repli** (« — ») : plus de texte vide sur fond noir ;
/// - plus rien qui puisse échouer à l'affichage. Le compte à rebours de
///   `Text(timerInterval:)` et la `ProgressView` sont remplacés par du texte et
///   une barre dessinée à la main : l'app sait déjà tout calculer, et une vue
///   qui plante dans une extension ne laisse aucune trace visible.
@main
struct LacetWidgetBundle: WidgetBundle {
    var body: some Widget {
        LacetRunActivity()
        LacetShortcut()
    }
}

/// La vignette d'écran d'accueil : une sortie à une touche.
///
/// Elle ne montre **pas** les kilomètres de la semaine, et ce n'est pas un
/// oubli : un widget vit dans son propre processus, et ne peut lire les données
/// de l'app qu'à travers un « app group » — une capacité qu'un compte Apple
/// gratuit ne peut pas signer. Avec un compte payant, elle afficherait la
/// dernière sortie et le total de la semaine ; en attendant, elle fait ce
/// qu'elle peut faire honnêtement : ouvrir l'app, là où l'on cherche sa boucle.
///
/// Pour la même raison, elle ne peut pas lire l'accent choisi dans l'app : sa
/// couleur et son thème se règlent sur elle, par un appui long puis « Modifier
/// le widget ». iOS garde ce choix lui-même, sans aucune capacité à signer.
/// Avant iOS 17, la vignette reste bleue et suit le thème de l'iPhone.
///
/// Les marges d'iOS 17 sont coupées : elles s'ajoutaient à celles de la vue, et
/// le titre finissait en « Trouver ma bou… » (retour du 2026-12-14).
struct LacetShortcut: Widget {
    var body: some WidgetConfiguration { shortcutConfiguration() }
}

/// Les deux branches gardent le même `kind` : une vignette déjà posée reste en
/// place à la mise à jour.
private func shortcutConfiguration() -> some WidgetConfiguration {
    if #available(iOS 17.0, *) {
        return AppIntentConfiguration(kind: "LacetShortcut", intent: ShortcutIntent.self, provider: ShortcutIntentProvider()) {
            ShortcutView(entry: $0)
        }
        .configurationDisplayName("Lacet")
        .description("Une boucle depuis ta porte, en une touche. Appui long pour changer sa couleur.")
        .supportedFamilies([.systemSmall, .systemMedium])
        .contentMarginsDisabled()
    } else {
        return StaticConfiguration(kind: "LacetShortcut", provider: ShortcutProvider()) {
            ShortcutView(entry: $0)
        }
        .configurationDisplayName("Lacet")
        .description("Une boucle depuis ta porte, en une touche.")
        .supportedFamilies([.systemSmall, .systemMedium])
        .contentMarginsDisabled()
    }
}

/// Les accents d'« Apparence », sous les mêmes clés que `ACCENTS` (`appearance.js`).
enum ShortcutAccent: String, AppEnum {
    case blue, violet, rose, green

    static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Couleur")
    static let caseDisplayRepresentations: [ShortcutAccent: DisplayRepresentation] = [
        .blue: DisplayRepresentation(title: "Bleu"),
        .violet: DisplayRepresentation(title: "Violet"),
        .rose: DisplayRepresentation(title: "Framboise"),
        .green: DisplayRepresentation(title: "Vert"),
    ]
}

/// Les thèmes de l'app, plus un fond plein à la couleur choisie.
enum ShortcutTheme: String, AppEnum {
    case auto, dark, light, full

    static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Thème")
    static let caseDisplayRepresentations: [ShortcutTheme: DisplayRepresentation] = [
        .auto: DisplayRepresentation(title: "Auto"),
        .dark: DisplayRepresentation(title: "Sombre"),
        .light: DisplayRepresentation(title: "Clair"),
        .full: DisplayRepresentation(title: "Couleur pleine"),
    ]
}

@available(iOS 17.0, *)
struct ShortcutIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Apparence"
    static let description = IntentDescription("La couleur et le thème de la vignette.")

    @Parameter(title: "Couleur", default: ShortcutAccent.blue)
    var accent: ShortcutAccent

    @Parameter(title: "Thème", default: ShortcutTheme.auto)
    var theme: ShortcutTheme
}

struct ShortcutEntry: TimelineEntry {
    let date = Date()
    var accent = ShortcutAccent.blue
    var theme = ShortcutTheme.auto
}

@available(iOS 17.0, *)
struct ShortcutIntentProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> ShortcutEntry { ShortcutEntry() }

    func snapshot(for configuration: ShortcutIntent, in context: Context) async -> ShortcutEntry {
        ShortcutEntry(accent: configuration.accent, theme: configuration.theme)
    }

    func timeline(for configuration: ShortcutIntent, in context: Context) async -> Timeline<ShortcutEntry> {
        Timeline(entries: [await snapshot(for: configuration, in: context)], policy: .never)
    }
}

struct ShortcutProvider: TimelineProvider {
    func placeholder(in context: Context) -> ShortcutEntry { ShortcutEntry() }

    func getSnapshot(in context: Context, completion: @escaping (ShortcutEntry) -> Void) {
        completion(ShortcutEntry())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<ShortcutEntry>) -> Void) {
        completion(Timeline(entries: [ShortcutEntry()], policy: .never))
    }
}

struct ShortcutView: View {
    let entry: ShortcutEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var system

    private var light: Bool { entry.theme == .light || (entry.theme == .auto && system == .light) }
    private var full: Bool { entry.theme == .full }
    /// Le fond, le texte et l'accent : les jetons de `styles/01-base.css`. Sur
    /// le fond plein, l'accent devient blanc, qui y tient 4,5:1.
    private var ground: Color { full ? lacetShade(entry.accent.rawValue) : light ? .white : backdrop }
    private var ink: Color { light ? Color(red: 0.059, green: 0.078, blue: 0.098) : .white }
    private var mark: Color { full ? .white : light ? lightShade(entry.accent) : lacetShade(entry.accent.rawValue) }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 6) {
                Text("LACET")
                    .font(.system(size: 15, weight: .black))
                    .foregroundColor(mark)
                Text("Trouver ma boucle")
                    .font(.system(size: family == .systemMedium ? 20 : 15, weight: .bold))
                    .foregroundColor(ink)
                    .lineLimit(family == .systemMedium ? 1 : 2)
                    .minimumScaleFactor(0.75)
                if family == .systemMedium {
                    // Sur le fond plein, un texte translucide passerait sous 4,5:1.
                    Text("Des boucles sûres depuis ta porte.")
                        .font(.system(size: 13))
                        .foregroundColor(ink.opacity(full ? 1 : 0.7))
                        .lineLimit(2)
                        .minimumScaleFactor(0.8)
                }
                Spacer(minLength: 0)
                Label("Ouvrir", systemImage: "figure.run")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundColor(mark)
            }
            // Tout ce que la boucle laisse libre, sans ressort qui en prenne la moitié.
            .frame(maxWidth: .infinity, alignment: .leading)
            if family == .systemMedium {
                // Le tracé d'une boucle, dessiné : la vignette dit ce que fait
                // l'app sans avoir à lire.
                LoopMark(line: mark, dot: ink)
                    .frame(width: 104, height: 104)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .padding(16)
        .lacetBackground(ground)
        .widgetURL(URL(string: "lacet://explore"))
    }
}

/// La marque de Lacet : la boucle de `src/Logo.jsx` (`LOOP`) et son départ,
/// cadrés au plus près, 48 unités sur les 64 du dessin d'origine.
struct LoopMark: View {
    let line: Color
    let dot: Color

    var body: some View {
        GeometryReader { geo in
            let k = min(geo.size.width, geo.size.height) / 48
            let at = { (x: CGFloat, y: CGFloat) in CGPoint(x: (x - 9) * k, y: (y - 8) * k) }
            ZStack {
                ZStack {
                    Path { path in
                        path.move(to: at(21, 46))
                        path.addCurve(to: at(28, 12), control1: at(10, 34), control2: at(14, 15))
                        path.addCurve(to: at(51, 31), control1: at(41, 9), control2: at(55, 18))
                        path.addCurve(to: at(39, 47), control1: at(48, 41), control2: at(41, 40))
                        path.addCurve(to: at(21, 46), control1: at(37, 55), control2: at(27, 55))
                    }
                    .stroke(line, style: StrokeStyle(lineWidth: 6 * k, lineCap: .round, lineJoin: .round))
                    // Le liseré qui détache le départ, comme sur l'icône : découpé
                    // dans le tracé, car iOS nuance le fond de la vignette et un
                    // disque peint à sa couleur s'y verrait.
                    Circle().frame(width: 17.2 * k, height: 17.2 * k).position(at(21, 46)).blendMode(.destinationOut)
                }
                .compositingGroup()
                Circle().fill(dot).frame(width: 12.4 * k, height: 12.4 * k).position(at(21, 46))
            }
        }
    }
}

// Les couleurs de l'app : le bleu de l'accent par défaut (#2f6df2) sur le noir
// du fond (#0b0d10).
private let accent = Color(red: 0.184, green: 0.427, blue: 0.949)

/// Un accent par sa clé : celui que l'app passe à l'activité en direct au départ
/// (`LacetRunAttributes.accent`), ou celui réglé sur la vignette.
/// Les teintes du thème sombre de `styles/01-base.css` : faites pour se
/// détacher à 4:1 du fond noir, celui de l'écran verrouillé.
private func lacetShade(_ key: String?) -> Color {
    switch key {
    case "violet": return Color(red: 0.518, green: 0.278, blue: 0.941) // #8447f0
    case "rose": return Color(red: 0.859, green: 0.165, blue: 0.447) // #db2a72
    case "green": return Color(red: 0.090, green: 0.529, blue: 0.271) // #178745
    default: return accent
    }
}

/// Les mêmes accents, dans leur teinte du thème clair : 5:1 sur le blanc.
private func lightShade(_ accent: ShortcutAccent) -> Color {
    switch accent {
    case .blue: return Color(red: 0.114, green: 0.373, blue: 0.878) // #1d5fe0
    case .violet: return Color(red: 0.486, green: 0.227, blue: 0.929) // #7c3aed
    case .rose: return Color(red: 0.761, green: 0.102, blue: 0.369) // #c21a5e
    case .green: return Color(red: 0.082, green: 0.502, blue: 0.239) // #15803d
    }
}

private let backdrop = Color(red: 0.043, green: 0.051, blue: 0.063)
private let caution = Color(red: 1.0, green: 0.416, blue: 0.271)

/// Le fond, posé comme iOS 17 et suivants l'exigent.
///
/// Depuis iOS 17, une vue de widget — activité en direct comprise — doit
/// déclarer son fond par `containerBackground`. Un fond posé à l'ancienne, en
/// `background`, peut se retrouver ignoré, et la vue rendue sur du vide.
extension View {
    @ViewBuilder
    func lacetBackground(_ color: Color) -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(color, for: .widget)
        } else {
            background(color)
        }
    }
}

/// Ce qu'on affiche quand une valeur manque — plutôt qu'un espace vide.
private func shown(_ value: String, fallback: String = "—") -> String {
    value.trimmingCharacters(in: .whitespaces).isEmpty ? fallback : value
}

struct LacetRunActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: LacetRunAttributes.self) { context in
            LockScreenView(state: context.state, run: context.attributes, accent: lacetShade(context.attributes.accent))
                .activityBackgroundTint(backdrop)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 6) {
                        TurnIcon(state: context.state, accent: lacetShade(context.attributes.accent))
                            .font(.system(size: 24, weight: .bold))
                        Text("LACET")
                            .font(.system(size: 11, weight: .black))
                            .foregroundColor(lacetShade(context.attributes.accent))
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(shown(context.state.remaining))
                        .font(.system(size: 16, weight: .semibold).monospacedDigit())
                        .foregroundColor(.white)
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(context.state.offRoute ? context.attributes.word("offRoute", "Hors parcours") : shown(context.state.distance))
                        .font(.system(size: 20, weight: .bold))
                        .foregroundColor(.white)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(headline(context.state, context.attributes))
                            .font(.subheadline)
                            .foregroundColor(.white.opacity(0.85))
                            .lineLimit(2)
                        Bar(progress: context.state.progress, accent: lacetShade(context.attributes.accent))
                    }
                }
            } compactLeading: {
                TurnIcon(state: context.state, accent: lacetShade(context.attributes.accent))
            } compactTrailing: {
                Text(context.state.offRoute ? "!" : shown(context.state.distance, fallback: "Lacet"))
                    .font(.caption.weight(.semibold).monospacedDigit())
                    .foregroundColor(.white)
            } minimal: {
                TurnIcon(state: context.state, accent: lacetShade(context.attributes.accent))
            }
            .keylineTint(lacetShade(context.attributes.accent))
        }
    }
}

/// L'écran de verrouillage : ce qu'on lit en allumant l'écran, en courant.
///
/// Dans l'ordre où l'œil le cherche : l'icône du virage et sa distance, en
/// grand ; la consigne en toutes lettres ; puis l'avancée, ce qui reste et
/// l'heure d'arrivée.
struct LockScreenView: View {
    let state: LacetRunAttributes.ContentState
    let run: LacetRunAttributes
    let accent: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Text("LACET")
                    .font(.system(size: 11, weight: .black))
                    .foregroundColor(accent)
                Text(shown(run.name, fallback: "Sortie"))
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundColor(.white.opacity(0.55))
                    .lineLimit(1)
                Spacer(minLength: 0)
            }
            HStack(alignment: .center, spacing: 12) {
                TurnIcon(state: state, accent: accent)
                    .font(.system(size: 30, weight: .bold))
                    .frame(width: 42)
                VStack(alignment: .leading, spacing: 2) {
                    Text(state.offRoute ? run.word("offRoute", "Hors parcours") : shown(state.distance))
                        .font(.system(size: 24, weight: .bold))
                        .foregroundColor(.white)
                    Text(headline(state, run))
                        .font(.subheadline)
                        .foregroundColor(.white.opacity(0.8))
                        .lineLimit(2)
                }
                Spacer(minLength: 0)
            }
            Bar(progress: state.progress, accent: accent)
            HStack {
                Text("\(run.word("left", "Reste")) \(shown(state.remaining))")
                Spacer()
                Text(state.paused ? run.word("paused", "En pause") : "\(run.word("arrival", "Arrivée à")) \(arrivalText(state.arrival))")
            }
            .font(.footnote.weight(.semibold).monospacedDigit())
            .foregroundColor(.white.opacity(0.85))
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        // Le fond est posé ici, en plus de la teinte demandée au système : une
        // vue qui s'affiche doit se voir, quoi qu'il arrive au tint.
        .lacetBackground(backdrop)
    }
}

/// L'avancée, dessinée à la main : deux capsules, rien qui puisse échouer.
struct Bar: View {
    let progress: Double
    let accent: Color

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule()
                    .fill(Color.white.opacity(0.18))
                Capsule()
                    .fill(accent)
                    .frame(width: max(0, min(1, progress)) * geo.size.width)
            }
        }
        .frame(height: 5)
    }
}

/// L'heure d'arrivée, écrite comme le téléphone écrit l'heure — « 18:42 ».
///
/// Un compte à rebours qui défile serait plus vivant, mais `Text(timerInterval:)`
/// exige un intervalle strictement futur : une arrivée dépassée d'une seconde
/// fait échouer la vue, et une extension qui échoue n'affiche rien du tout.
func arrivalText(_ date: Date) -> String {
    date.formatted(date: .omitted, time: .shortened)
}

struct TurnIcon: View {
    let state: LacetRunAttributes.ContentState
    let accent: Color

    var body: some View {
        Image(systemName: state.offRoute ? "exclamationmark.triangle.fill" : symbol(for: state.turn))
            .foregroundColor(state.offRoute ? caution : accent)
    }
}

/// La consigne, ou ce qu'il faut faire quand on n'est plus sur le tracé.
func headline(_ state: LacetRunAttributes.ContentState, _ run: LacetRunAttributes) -> String {
    if state.offRoute { return run.word("back", "Reviens sur le tracé pour reprendre le guidage.") }
    return shown(state.instruction, fallback: "Sortie en cours")
}

/// Le pictogramme d'un virage, tel que le nomme le moteur (`navigation.js`).
func symbol(for turn: String) -> String {
    switch turn {
    case "finish": return "flag.checkered"
    case "start": return "figure.run"
    case "lap": return "arrow.clockwise"
    case "uturn": return "arrow.uturn.left"
    case "slight_left": return "arrow.up.left"
    case "slight_right": return "arrow.up.right"
    case "left", "sharp_left": return "arrow.turn.up.left"
    case "right", "sharp_right": return "arrow.turn.up.right"
    default: return "arrow.up"
    }
}
