// L'interrupteur à distance : couper ou remplacer un service sans mettre l'app
// à jour.
//
// Une app installée appelle les mêmes adresses pendant des mois. Le jour où l'une
// d'elles ferme, change ou se met à coûter, il fallait attendre qu'une nouvelle
// version arrive sur chaque téléphone. Un petit fichier public le dit à sa place
// (`services.json`, dans le dépôt des rues) :
//
//     {}                                     tout marche comme prévu
//     { "photon": false }                    coupé : l'app passe au suivant
//     { "ign": "https://autre.exemple/…" }   remplacé, en https seulement
//
// Les noms : photon, mapbox, adresses, entreprises, nominatim, ign, aws, vent,
// rues, rues-secours, overpass, overpass-secours. `mapbox` ne vise ici que la
// recherche d'adresses, pas les fonds de carte.
//
// **Il ne doit jamais rien casser.** Absent, illisible ou muet, tout marche comme
// s'il n'existait pas ; et rien n'attend sa réponse.

import { store } from './store'

const SERVICES_URL = 'https://raw.githubusercontent.com/ImShimao/lacet-data/main/services.json'
const TTL_MS = 3_600_000
const KEY = 'meta:services'
const box = store('osm')

let table = {}
let readAt = null

/** L'adresse d'un service. Lève une erreur s'il est coupé, comme s'il était en panne : chaque appelant sait déjà s'en passer. */
export function serviceUrl(name, url) {
  const said = table[name]
  if (said === false) throw new Error(`${name} : coupé à distance`)
  return said ?? url
}

/** Relit le fichier, au plus une fois par heure. */
export async function loadServices({ fetchImpl = fetch, now = Date.now() } = {}) {
  if (readAt !== null && now - readAt < TTL_MS) return
  const first = readAt === null
  readAt = now
  if (first) table = understood(await box.get(KEY))
  try {
    const response = await fetchImpl(SERVICES_URL, { signal: AbortSignal.timeout(3000) })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    table = understood(await response.json())
    box.set(KEY, table)
  } catch {
    readAt = null // la prochaine fois réessaiera
  }
}

const understood = (said) =>
  Object.fromEntries(
    Object.entries(said && typeof said === 'object' ? said : {}).filter(
      ([, v]) => v === false || (typeof v === 'string' && v.startsWith('https://')),
    ),
  )

/** Pour les tests. */
export function resetServices() {
  table = {}
  readAt = null
}
