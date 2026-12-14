import Capacitor
import Foundation
import UIKit

/// L'état du téléphone pendant une sortie, pour le rapport : la batterie, et ce
/// qui la vide (écran, chaleur, mode économie).
///
/// Relevé une fois par minute : c'est le seul moyen de savoir ce que coûte une
/// sortie, écran éteint ou allumé. Rien ne quitte l'iPhone tant qu'on n'envoie
/// pas le rapport soi-même.
///
/// Côté JavaScript : `registerPlugin('Phone')`, dans `src/native.js`.
@objc(PhonePlugin)
public class PhonePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PhonePlugin"
    public let jsName = "Phone"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
    ]

    @objc func status(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let device = UIDevice.current
            device.isBatteryMonitoringEnabled = true
            var result: [String: Any] = [
                "charging": device.batteryState == .charging || device.batteryState == .full,
                "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled,
                "thermal": ProcessInfo.processInfo.thermalState.rawValue,
                "brightness": Int((UIScreen.main.brightness * 100).rounded()),
                "model": Self.model(),
                "ios": device.systemVersion,
            ]
            // Négatif quand iOS ne connaît pas le niveau : mieux vaut rien qu'un faux.
            if device.batteryLevel >= 0 {
                result["battery"] = Int((device.batteryLevel * 100).rounded())
            }
            call.resolve(result)
        }
    }

    /// « iPhone15,2 » : le modèle exact, que `UIDevice.model` réduit à « iPhone ».
    private static func model() -> String {
        var info = utsname()
        uname(&info)
        return withUnsafeBytes(of: &info.machine) { bytes in
            String(decoding: bytes.prefix(while: { $0 != 0 }), as: UTF8.self)
        }
    }
}
