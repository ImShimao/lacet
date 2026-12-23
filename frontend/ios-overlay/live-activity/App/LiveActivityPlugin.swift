import ActivityKit
import Capacitor
import Foundation
import UserNotifications

/// L'activité en direct d'une sortie : le bloc de course, sur l'écran de verrouillage
/// et dans la Dynamic Island, avec ou sans parcours.
///
/// Elle est mise à jour par l'app elle-même, qui tourne en arrière-plan pendant
/// toute la sortie (mode de fond « location ») : pas de notifications push, donc
/// pas de serveur, et rien qui passe par Apple en dehors du téléphone.
///
/// Côté JavaScript : `registerPlugin('LiveActivity')`, dans `src/native.js`.
@objc(LiveActivityPlugin)
public class LiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveActivityPlugin"
    public let jsName = "LiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "allowNotices", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "notifyTurn", returnType: CAPPluginReturnPromise),
    ]

    /// « Pause » et « Reprendre », touchés sans ouvrir l'app : `PauseRunIntent` s'exécute
    /// ici, et l'écran de course écoute l'événement `pause` (`onPauseButton`).
    override public func load() {
        NotificationCenter.default.addObserver(forName: .lacetPause, object: nil, queue: .main) { [weak self] note in
            self?.notifyListeners("pause", data: ["paused": note.object as? Bool ?? true])
        }
    }

    /// Le paquet de l'extension qui dessine l'activité, s'il est là.
    ///
    /// Certaines installations hors App Store la retirent : l'activité serait
    /// alors acceptée par iOS… et ne s'afficherait nulle part.
    private static var extensionBundle: Bundle? {
        guard let plugIns = Bundle.main.builtInPlugInsURL else { return nil }
        let appex = plugIns.appendingPathComponent("LacetWidgets.appex")
        guard FileManager.default.fileExists(atPath: appex.path) else { return nil }
        return Bundle(url: appex)
    }

    private static var hasExtension: Bool { extensionBundle != nil }

    /// L'extension a-t-elle reçu son propre profil de signature ?
    ///
    /// iOS ne lance une extension que si elle est provisionnée **pour
    /// elle-même** : son `embedded.mobileprovision`, à côté de celui de l'app.
    /// Un installateur qui signe l'app et oublie ses extensions produit
    /// exactement ce qu'on observe — l'extension est là, rattachée, complète,
    /// et le système l'ignore : ni widget dans la galerie, ni activité dessinée.
    ///
    /// C'est la dernière chose qu'on pouvait encore vérifier depuis l'app, et
    /// elle dit si un autre compte de signature changerait quelque chose.
    private static func provisioned(_ bundle: Bundle?) -> Bool {
        guard let url = bundle?.bundleURL else { return false }
        return FileManager.default.fileExists(atPath: url.appendingPathComponent("embedded.mobileprovision").path)
    }

    /// L'extension est-elle encore **rattachée** à l'app installée ?
    ///
    /// iOS n'accepte de lancer une extension que si son identifiant est un
    /// enfant de celui de l'app : `fr.lacet.app` → `fr.lacet.app.widgets`. Un
    /// installateur hors App Store qui renomme l'app — Sideloadly le fait quand
    /// l'identifiant d'origine est déjà pris, ou sur demande — rompt ce lien
    /// sans rien retirer du paquet. Le fichier `.appex` est toujours là, iOS
    /// accepte l'activité en direct… et personne ne la dessine : écran de
    /// verrouillage vide, barre noire dans la Dynamic Island.
    ///
    /// C'est la seule des quatre conditions qu'on ne pouvait pas voir depuis le
    /// téléphone, et c'est exactement le symptôme qu'on cherchait.
    private static var extensionNested: Bool {
        guard let host = Bundle.main.bundleIdentifier,
              let widget = extensionBundle?.bundleIdentifier else { return false }
        return widget.hasPrefix(host + ".")
    }

    /// Faux avant iOS 16.2, ou quand les activités sont coupées dans Réglages.
    @objc func available(_ call: CAPPluginCall) {
        if #available(iOS 16.2, *) {
            call.resolve(["available": ActivityAuthorizationInfo().areActivitiesEnabled])
        } else {
            call.resolve(["available": false])
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve(["started": false, "reason": "iOS 16.2 requis"])
            return
        }
        guard Self.hasExtension else {
            call.resolve(["started": false, "reason": "extension d'écran verrouillé absente de l'app installée"])
            return
        }
        // Présente mais détachée : iOS accepterait la demande et ne dessinerait
        // rien. Autant le dire ici, plutôt que de laisser un écran vide.
        guard Self.extensionNested else {
            let host = Bundle.main.bundleIdentifier ?? "?"
            let widget = Self.extensionBundle?.bundleIdentifier ?? "?"
            call.resolve([
                "started": false,
                "reason": "l'app a été renommée à l'installation (\(host)) : l'extension \(widget) ne lui est plus rattachée",
            ])
            return
        }
        guard let state = Self.state(from: call) else {
            call.resolve(["started": false, "reason": "état illisible"])
            return
        }
        // **Sur le fil principal.** Capacitor exécute les modules natifs sur un
        // fil de fond ; ActivityKit, lui, veut le fil principal et l'app au
        // premier plan. Appelée d'ailleurs, `request` échoue selon les versions
        // d'iOS — parfois sans rien dire, ce qui laisse un écran de
        // verrouillage vide et aucune explication.
        Task { @MainActor in
            // Une sortie à la fois. Une activité laissée par un arrêt brutal de
            // l'app resterait sinon affichée à côté de la nouvelle.
            for activity in Activity<LacetRunAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            do {
                _ = try Activity.request(
                    attributes: LacetRunAttributes(accent: call.getString("accent"), words: call.getObject("words") as? [String: String]),
                    content: Self.content(state),
                    pushType: nil
                )
                // Le compte d'activités vivantes : iOS a-t-il vraiment accepté ?
                call.resolve(["started": true, "count": Activity<LacetRunAttributes>.activities.count])
            } catch {
                // Rendu plutôt que rejeté : c'est une réponse, pas une panne, et
                // le message d'iOS doit arriver jusqu'à l'écran.
                call.resolve(["started": false, "reason": "\(error)"])
            }
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), let state = Self.state(from: call) else {
            call.resolve()
            return
        }
        Task { @MainActor in
            for activity in Activity<LacetRunAttributes>.activities {
                await activity.update(Self.content(state))
            }
            call.resolve()
        }
    }

    /// Termine l'activité. Avec un dernier état — le bilan de la sortie —, il
    /// reste un quart d'heure sur l'écran de verrouillage : on range le
    /// téléphone en arrivant, et c'est en le rallumant qu'on lit son temps.
    /// Sans, l'activité s'efface tout de suite.
    @objc func end(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [Self.turnNotice])
        guard #available(iOS 16.2, *) else {
            call.resolve()
            return
        }
        // Sans bilan, l'app n'envoie rien, et rien ne se lit.
        let final = Self.state(from: call)
        Task { @MainActor in
            for activity in Activity<LacetRunAttributes>.activities {
                if let final = final {
                    await activity.end(
                        ActivityContent(state: final, staleDate: nil),
                        dismissalPolicy: .after(Date().addingTimeInterval(15 * 60))
                    )
                } else {
                    await activity.end(nil, dismissalPolicy: .immediate)
                }
            }
            call.resolve()
        }
    }

    /// Ce que l'écran de verrouillage peut afficher, pour « Mon compte ».
    @objc func status(_ call: CAPPluginCall) {
        var result: [String: Any] = [
            "extension": Self.hasExtension,
            "nested": Self.extensionNested,
            // Les profils de signature, app et extension : voir `provisioned`.
            "signedApp": Self.provisioned(Bundle.main),
            "signedExtension": Self.provisioned(Self.extensionBundle),
            // Les deux identifiants en clair : c'est ce qu'on lit, téléphone en
            // main, pour savoir si l'installateur a renommé l'app.
            "bundle": Bundle.main.bundleIdentifier ?? "",
            "extensionBundle": Self.extensionBundle?.bundleIdentifier ?? "",
        ]
        if #available(iOS 16.2, *) {
            result["supported"] = true
            result["enabled"] = ActivityAuthorizationInfo().areActivitiesEnabled
        } else {
            result["supported"] = false
            result["enabled"] = false
        }
        call.resolve(result)
    }

    /// L'état envoyé par `src/lockScreen.js`, lu tel quel : la structure partagée porte
    /// les mêmes noms, il n'y a rien à recopier champ par champ. `nil` si une valeur
    /// attendue manque — l'écran garde alors son dernier état, plutôt que d'en montrer
    /// un faux.
    @available(iOS 16.1, *)
    private static func state(from call: CAPPluginCall) -> LacetRunAttributes.ContentState? {
        guard let options = call.dictionaryRepresentation as? [String: Any],
              JSONSerialization.isValidJSONObject(options),
              let data = try? JSONSerialization.data(withJSONObject: options) else { return nil }
        return try? JSONDecoder().decode(LacetRunAttributes.ContentState.self, from: data)
    }

    /// Au-delà, l'écran verrouillé dit que l'app s'est tue. Elle donne signe de vie
    /// chaque minute (`ALIVE_MS`, `lockScreen.js`) : il en faut trois de manquées. En
    /// pause, rien ne presse, et iOS endort plus volontiers l'app : on ne l'accuse pas.
    @available(iOS 16.2, *)
    private static func content(_ state: LacetRunAttributes.ContentState) -> ActivityContent<LacetRunAttributes.ContentState> {
        ActivityContent(state: state, staleDate: state.paused ? nil : Date().addingTimeInterval(180))
    }

    // --- le virage sur la montre ---------------------------------------------------

    /// Une seule notification, que chaque virage remplace.
    private static let turnNotice = "lacet.turn"

    /// Le droit d'envoyer des notifications, demandé quand on allume le réglage.
    @objc func allowNotices(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert]) { granted, _ in
            call.resolve(["granted": granted])
        }
    }

    /// Le prochain virage, pour une montre qui recopie les notifications du téléphone.
    /// Sans son : la voix parle déjà.
    @objc func notifyTurn(_ call: CAPPluginCall) {
        let content = UNMutableNotificationContent()
        content.title = call.getString("title") ?? ""
        content.body = call.getString("body") ?? ""
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: Self.turnNotice, content: content, trigger: nil)) { _ in
            call.resolve()
        }
    }
}
