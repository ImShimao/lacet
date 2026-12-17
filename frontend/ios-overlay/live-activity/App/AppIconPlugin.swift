import Capacitor
import UIKit

/// L'icône de l'app sur l'écran d'accueil, au choix dans « Apparence ».
///
/// Les icônes proposées sont dans l'app dès la compilation (`customize.py`,
/// `Logo-…`) : iOS n'en accepte pas d'autre. Il annonce lui-même chaque
/// changement par une alerte ; redemander l'icône déjà en place la ferait
/// surgir pour rien.
///
/// Côté JavaScript : `registerPlugin('AppIcon')`, dans `src/native.js`.
@objc(AppIconPlugin)
public class AppIconPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppIconPlugin"
    public let jsName = "AppIcon"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
    ]

    @objc func set(_ call: CAPPluginCall) {
        // Absent ou nul : l'icône d'origine.
        let name = call.getString("name")
        DispatchQueue.main.async {
            let app = UIApplication.shared
            guard app.supportsAlternateIcons, app.alternateIconName != name else {
                call.resolve()
                return
            }
            app.setAlternateIconName(name) { error in
                if let error = error {
                    call.reject(error.localizedDescription)
                } else {
                    call.resolve()
                }
            }
        }
    }
}
