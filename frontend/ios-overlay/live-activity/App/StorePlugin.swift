import Capacitor
import Foundation
import StoreKit

/// D'où vient l'app installée : l'App Store, TestFlight, ou ailleurs.
///
/// Lacet+ ne se vend que dans l'app de l'App Store. La bêta de TestFlight a
/// tout, gratuitement — c'est la promesse faite aux testeurs —, et une app
/// installée autrement (SideStore, Xcode) aussi : c'est celle du développeur.
/// Le même binaire passe de TestFlight à l'App Store sans être recompilé : une
/// variable de compilation ne saurait donc pas faire la différence, le reçu si.
///
/// Le reçu plutôt que `AppTransaction` (StoreKit 2) : sur une app qui ne vient
/// pas de l'App Store, `AppTransaction.shared` peut demander à se connecter
/// avec un identifiant Apple. Lire le nom et la présence du fichier ne demande
/// rien à personne.
///
/// Côté JavaScript : `registerPlugin('Store')`, dans `src/native.js`.
@objc(StorePlugin)
public class StorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StorePlugin"
    public let jsName = "Store"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "channel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "review", returnType: CAPPluginReturnPromise),
    ]

    /// `store`, `beta` ou `other`.
    @objc func channel(_ call: CAPPluginCall) {
        call.resolve(["channel": Self.channel()])
    }

    /// La fenêtre d'avis d'iOS, au plus trois fois par an : iOS décide.
    ///
    /// shortcut: après trois demandes le bouton ne montre plus rien ; une fois
    /// l'app publiée, ouvrir sa page (`?action=write-review`) avec son numéro.
    @objc func review(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let scene = self.bridge?.viewController?.view.window?.windowScene {
                SKStoreReviewController.requestReview(in: scene)
            }
            call.resolve()
        }
    }

    // shortcut: `appStoreReceiptURL` est déprécié depuis iOS 18 mais répond
    // toujours ; passer à `AppTransaction` quand il ne répondra plus.
    static func channel() -> String {
        guard let url = Bundle.main.appStoreReceiptURL else { return "other" }
        if url.lastPathComponent == "sandboxReceipt" { return "beta" }
        // Une app installée hors App Store a l'adresse du reçu, pas le fichier.
        return FileManager.default.fileExists(atPath: url.path) ? "store" : "other"
    }
}
