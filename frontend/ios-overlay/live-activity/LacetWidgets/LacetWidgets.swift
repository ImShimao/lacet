import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

/// L'extension : la sortie hors de l'app (`RunViews.swift`) et la vignette d'écran
/// d'accueil. Elle ne fait qu'afficher : l'app calcule tout et lui envoie des valeurs
/// déjà écrites (`LacetRunAttributes`).
@main
struct LacetWidgetBundle: WidgetBundle {
    var body: some Widget {
        LacetRunActivity()
        LacetShortcut()
    }
}

struct LacetRunActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: LacetRunAttributes.self) { context in
            // Le fond est posé ici, en plus de la teinte demandée au système : une
            // vue qui s'affiche doit se voir, quoi qu'il arrive au tint.
            LockScreenView(look: look(context))
                .lacetBackground(Ink.backdrop)
                .activityBackgroundTint(Ink.backdrop)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { IslandCorner(look: look(context), leading: true) }
                DynamicIslandExpandedRegion(.trailing) { IslandCorner(look: look(context), leading: false) }
                DynamicIslandExpandedRegion(.bottom) { IslandBottom(look: look(context)) }
            } compactLeading: {
                IslandBadge(look: look(context))
            } compactTrailing: {
                IslandShort(look: look(context))
            } minimal: {
                IslandBadge(look: look(context), round: true)
            }
            .keylineTint(look(context).ground)
        }
    }

    private func look(_ context: ActivityViewContext<LacetRunAttributes>) -> RunLook {
        RunLook(state: context.state, accent: lacetShade(context.attributes.accent), words: context.attributes, silent: context.isStale && !context.state.done)
    }
}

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

/// La vignette d'écran d'accueil : on touche 10 km, la recherche part ; « Libre »
/// part sans parcours (`src/shortcut.js`).
///
/// Elle ne montre **pas** les kilomètres de la semaine, et ce n'est pas un
/// oubli : un widget vit dans son propre processus, et ne peut lire les données
/// de l'app qu'à travers un « app group » — une capacité qu'un compte Apple
/// gratuit ne peut pas signer.
///
/// Pour la même raison, elle ne lit ni l'accent, ni les unités, ni la langue de
/// l'app : sa couleur, son thème et ses distances se règlent sur elle, par un appui
/// long puis « Modifier le widget » ; les unités et la langue sont celles de l'iPhone.
/// Avant iOS 17, elle reste bleue, suit le thème de l'iPhone et propose 5, 10 et 15.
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
        .description("Touche une distance, la recherche part. Appui long pour changer les distances et la couleur.")
        .supportedFamilies([.systemSmall, .systemMedium])
        .contentMarginsDisabled()
    } else {
        return StaticConfiguration(kind: "LacetShortcut", provider: ShortcutProvider()) {
            ShortcutView(entry: $0)
        }
        .configurationDisplayName("Lacet")
        .description("Touche une distance, la recherche part.")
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
    static let title: LocalizedStringResource = "Réglages"
    static let description = IntentDescription("Les distances, la couleur et le thème de la vignette.")

    @Parameter(title: "Première distance", default: 5, inclusiveRange: (1, 100))
    var first: Int

    @Parameter(title: "Distance", default: 10, inclusiveRange: (1, 100))
    var distance: Int

    @Parameter(title: "Dernière distance", default: 15, inclusiveRange: (1, 100))
    var third: Int

    @Parameter(title: "Couleur", default: ShortcutAccent.blue)
    var accent: ShortcutAccent

    @Parameter(title: "Thème", default: ShortcutTheme.auto)
    var theme: ShortcutTheme

    /// La petite vignette n'a qu'une distance : elle n'en propose qu'une.
    static var parameterSummary: some ParameterSummary {
        When(widgetFamily: .equalTo, .systemSmall) {
            Summary {
                \.$distance
                \.$accent
                \.$theme
            }
        } otherwise: {
            Summary {
                \.$first
                \.$distance
                \.$third
                \.$accent
                \.$theme
            }
        }
    }
}

struct ShortcutEntry: TimelineEntry {
    let date = Date()
    var accent = ShortcutAccent.blue
    var theme = ShortcutTheme.auto
    var distances = [5, 10, 15]
}

@available(iOS 17.0, *)
struct ShortcutIntentProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> ShortcutEntry { ShortcutEntry() }

    func snapshot(for configuration: ShortcutIntent, in context: Context) async -> ShortcutEntry {
        ShortcutEntry(
            accent: configuration.accent, theme: configuration.theme,
            distances: [configuration.first, configuration.distance, configuration.third]
        )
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

    private var look: ShortcutLook {
        ShortcutLook(
            accent: entry.accent.rawValue,
            light: entry.theme == .light || (entry.theme == .auto && system == .light),
            full: entry.theme == .full,
            distances: entry.distances,
            miles: Locale.current.measurementSystem != .metric
        )
    }

    var body: some View {
        Group {
            if family == .systemMedium { ShortcutMedium(look: look) } else { ShortcutSmall(look: look) }
        }
        .lacetBackground(look.ground)
        // La petite vignette ne se touche que d'un bloc.
        .widgetURL(family == .systemMedium ? nil : look.search(look.distances[1]))
    }
}
