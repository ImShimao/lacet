// La zone de lancement : la France, outre-mer compris, et ses voisins, jusqu'au Portugal.
//
// Lacet ne sait bien noter que les rues dont il connaît les règles — les
// vitesses implicites de chaque pays (`IMPLICIT_SPEED_KMH`, `risk.py`) — et
// n'a d'archives de rues que pour ces pays. Ailleurs, la recherche partait sur
// Overpass, lente, et rendait une note calée sur des règles qui ne sont pas
// celles du pays : mieux vaut le dire et ne rien proposer.
//
// Un contour large tracé à la main, et non les frontières exactes : quelques
// kilomètres de débord ne coûtent rien (les tuiles du bord sont dans les
// archives), alors qu'un contour trop serré refuserait un départ légitime. Il
// suit les côtes au large et passe entre les îles qui ne sont pas de la zone
// (Malte, la Croatie, les îles danoises).

// [longitude, latitude], dans le sens des aiguilles d'une montre depuis la Galice.
const MAINLAND = [
  [-10.0, 44.0], [-5.2, 48.6], [1.6, 51.2], [3.3, 51.6], [4.5, 53.4], [6.8, 53.8],
  [8.2, 55.2], [9.5, 54.9], [11.0, 54.6], [13.5, 54.8], [14.4, 54.0], [14.3, 53.3],
  [14.8, 52.0], [15.1, 51.0], [14.4, 50.85], [13.0, 50.45], [12.1, 50.3], [12.6, 49.6],
  [13.8, 48.8], [14.7, 48.6], [15.0, 49.0], [16.9, 48.7], [17.2, 48.1], [17.1, 47.7],
  [16.5, 47.4], [16.1, 46.85], [15.0, 46.6], [13.7, 46.5], [13.45, 46.0], [13.95, 45.75], [13.9, 45.6],
  [13.4, 45.4], [13.0, 44.8], [14.0, 43.5], [16.3, 42.1], [17.4, 41.3], [18.8, 40.3],
  [18.6, 39.6], [17.3, 38.9], [16.3, 37.7], [15.4, 36.5], [12.9, 35.3], [11.7, 35.4],
  [11.6, 36.95], [7.9, 38.8], [1.0, 38.4], [-0.4, 37.4], [-1.6, 36.6], [-5.4, 35.95],
  [-6.5, 36.3], [-9.0, 36.85], [-9.9, 38.5],
]

// La Guyane, le long du Maroni et de l'Oyapock : la rive d'en face a d'autres règles.
const GUIANA = [
  [-53.7, 6.2], [-51.4, 4.6], [-51.75, 3.8], [-52.3, 3.0], [-52.6, 2.2], [-54.65, 2.1],
  [-54.1, 3.5], [-54.55, 4.4], [-54.55, 5.0], [-54.1, 5.5],
]

// Les îles au large : [ouest, sud, est, nord].
const ISLANDS = [
  [-18.3, 27.5, -13.3, 29.5], // Canaries
  [-31.4, 36.8, -24.8, 39.9], // Açores
  [-17.4, 32.3, -16.1, 33.2], // Madère
  [-61.85, 15.8, -60.95, 16.55], // Guadeloupe
  [-61.25, 14.35, -60.8, 14.9], // Martinique
  [55.2, -21.4, 55.85, -20.85], // La Réunion
  [45.0, -13.05, 45.35, -12.6], // Mayotte
]

/** Le point (lon, lat) est-il dans le polygone ? Rayon lancé vers l'est. */
export function inside(lon, lat, ring) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

/** Lacet sait-il proposer des boucles depuis ce point ? */
export function inLaunchZone(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false
  if (ISLANDS.some(([w, s, e, n]) => lon >= w && lon <= e && lat >= s && lat <= n)) return true
  return inside(lon, lat, MAINLAND) || inside(lon, lat, GUIANA)
}

// Le départ qu'on propose à qui est hors de la zone — le relecteur d'Apple, en
// Californie, comme le curieux : le bord du lac, des boucles A et du relief.
export const DEMO_START = { lat: 45.8992, lon: 6.1294, label: 'Annecy' }
