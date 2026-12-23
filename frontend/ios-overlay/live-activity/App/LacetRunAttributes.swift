import ActivityKit
import AppIntents
import Foundation

/// Ce que l'écran verrouillé et la Dynamic Island montrent d'une sortie.
///
/// Ce fichier est compilé deux fois : dans l'app, qui démarre et met à jour
/// l'activité, et dans l'extension `LacetWidgets`, qui la dessine. ActivityKit
/// transporte l'une vers l'autre en encodant cette structure : elle doit donc
/// être rigoureusement la même des deux côtés, d'où un seul fichier partagé.
///
/// Les valeurs arrivent déjà écrites depuis l'app (`src/lockScreen.js`), sous les
/// mêmes noms : l'extension affiche, elle ne calcule rien.
@available(iOS 16.1, *)
struct LacetRunAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// La couleur du bandeau : `blue`, `warn`, `dark`, ou `none` sans bandeau.
        var tone: String
        /// Son dessin : un virage (`left`, `slight_right`…), `stray`, `pause`…
        var glyph: String
        /// « 120 m », « Hors parcours » ; dessous, la rue ou quoi faire.
        var title: String
        var line: String
        /// Deux ou trois signes, pour la Dynamic Island repliée.
        var short: String
        /// Les kilomètres courus, et deux chiffres ; trois à l'arrivée.
        var km: String
        var unit: String
        var figures: [Figure]
        /// Le départ du chrono, pauses déduites, en millisecondes.
        var since: Double?
        /// Sous la ligne. Ce qui est entre étoiles s'écrit en gras.
        var left: String?
        var right: String?
        /// Sur la ligne, de 0 à 1 : l'avancée, les passages à surveiller, les kilomètres.
        var progress: Double
        var watch: [Watch]?
        var ticks: [Double]?
        /// La boucle courue : x, y, x, y… dans un carré de cent.
        var shape: [Double]?
        var paused: Bool
        var done: Bool
    }

    public struct Figure: Codable, Hashable {
        var value: String
        var unit: String
        /// C'est le chrono : il défile seul.
        var clock: Bool?
    }

    public struct Watch: Codable, Hashable {
        var from: Double
        var to: Double
        var red: Bool
    }

    /// L'accent choisi dans « Apparence » (`blue`, `violet`, `rose`, `green`).
    var accent: String?
    /// Les mots que l'extension écrit elle-même, dans la langue de l'app, qu'elle ne
    /// connaît pas : les boutons, et ce qu'elle dit quand l'app s'est tue.
    var words: [String: String]?
}

@available(iOS 16.1, *)
extension LacetRunAttributes {
    func word(_ key: String, _ fallback: String) -> String {
        words?[key] ?? fallback
    }
}

#if os(iOS)
extension Notification.Name {
    /// « Pause » ou « Reprendre » vient d'être touché hors de l'app. `object` : la
    /// pause voulue.
    static let lacetPause = Notification.Name("lacet.pause")
}

/// Le bouton de l'écran verrouillé et de la Dynamic Island.
///
/// iOS exécute un `LiveActivityIntent` dans l'app, pas dans l'extension : la sortie
/// y tourne déjà, et `LiveActivityPlugin` lui passe le mot. Il porte la pause
/// **voulue** plutôt que « l'autre » : deux appuis de suite ne s'annulent pas.
@available(iOS 17.0, *)
struct PauseRunIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Pause"
    /// Un bouton de la sortie en cours, sans intérêt dans l'app Raccourcis.
    static let isDiscoverable = false

    @Parameter(title: "Pause")
    var paused: Bool

    init() {}

    init(paused: Bool) {
        self.paused = paused
    }

    func perform() async throws -> some IntentResult {
        let wanted = paused
        await MainActor.run { NotificationCenter.default.post(name: .lacetPause, object: wanted) }
        return .result()
    }
}
#endif
