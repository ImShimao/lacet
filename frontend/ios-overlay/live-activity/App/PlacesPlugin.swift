import Capacitor
import Foundation
import MapKit

/// La recherche de lieux d'Apple Plans, pour le champ « Chercher un lieu ».
///
/// Les bases ouvertes (Base Adresse, OpenStreetMap, Photon) ignorent bien des
/// adresses de zones d'activité : « 1 Quai des Entrepreneurs, Pulversheim »
/// n'y était pas, et le registre des entreprises la plaçait à plus de cent
/// mètres. Plans la connaît, au bâtiment près, comme ses commerces et ses lieux.
/// Sans clé ni compte : MapKit est offert à toute app iPhone.
///
/// Côté JavaScript : `registerPlugin('Places')`, dans `src/native.js` ; ses
/// réponses rejoignent celles des autres sources dans `engine/geocode.js`.
@objc(PlacesPlugin)
public class PlacesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PlacesPlugin"
    public let jsName = "Places"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "search", returnType: CAPPluginReturnPromise),
    ]

    /// `query`, et `lat`/`lon` facultatifs : les lieux d'autour passent devant.
    /// Rend `{ places: [{ name, street, number, postalCode, city, country,
    /// category, address, lat, lon }] }` — vide plutôt qu'une erreur, les autres
    /// sources prenant alors le relais.
    @objc func search(_ call: CAPPluginCall) {
        guard let query = call.getString("query"), !query.isEmpty else {
            call.resolve(["places": []])
            return
        }
        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = query
        request.resultTypes = [.address, .pointOfInterest]
        if let lat = call.getDouble("lat"), let lon = call.getDouble("lon") {
            // Une région de cent kilomètres : une préférence, pas un filtre —
            // Plans répond aussi ailleurs quand on tape une autre ville.
            request.region = MKCoordinateRegion(
                center: CLLocationCoordinate2D(latitude: lat, longitude: lon),
                latitudinalMeters: 100_000,
                longitudinalMeters: 100_000
            )
        }
        let limit = call.getInt("limit") ?? 7
        // MapKit veut le fil principal pour lancer sa recherche.
        DispatchQueue.main.async {
            MKLocalSearch(request: request).start { response, _ in
                let items = (response?.mapItems ?? []).prefix(limit)
                let places: [[String: Any]] = items.map { item in
                    let mark = item.placemark
                    return [
                        "name": item.name ?? "",
                        "street": mark.thoroughfare ?? "",
                        "number": mark.subThoroughfare ?? "",
                        "postalCode": mark.postalCode ?? "",
                        "city": mark.locality ?? "",
                        "country": mark.isoCountryCode ?? "",
                        "category": item.pointOfInterestCategory?.rawValue ?? "",
                        // Plans dit lui-même si c'est une adresse ou un lieu.
                        "address": item.pointOfInterestCategory == nil,
                        "lat": mark.coordinate.latitude,
                        "lon": mark.coordinate.longitude,
                    ]
                }
                call.resolve(["places": places])
            }
        }
    }
}
