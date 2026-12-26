// Persistance locale. Tout tient sur le téléphone, sans compte ni serveur : les
// sorties et les favoris dans des fichiers (`vault.js`), le reste — réglages,
// départs, zones — dans le stockage de la WebView, doublé d'une copie. Chaque
// accès est protégé : le stockage peut être refusé ou plein, et l'app doit
// continuer de fonctionner sans.

import { haversineM } from './engine/geo'
import { traceOf } from './knownRoutes'
import { clearVault, keepList, openVault, vaultFailure, vaultLists, wholeLists } from './vault'

import { t } from './i18n'
const KEY = 'lacet.v1'

const DEFAULTS = { favorites: [], history: [], params: null, recentPlaces: [], reports: [] }

// Huit, comme l'historique de Plans : la frappe filtre la liste (voir
// `SearchBar.jsx`), elle n'a donc plus à tenir d'un coup d'œil. À cinq, le
// coin des vacances de l'an dernier était déjà oublié.
const RECENT_MAX = 8
// Deux départs à moins de ça sont le même endroit : on ne garde pas deux fois
// la même place de village parce qu'on a cliqué à trois mètres près.
const SAME_START_M = 200

/**
 * Se souvenir d'un départ choisi.
 *
 * On revient courir aux mêmes endroits, et on retapait le même nom à chaque
 * fois — parfois sans réseau, là où la recherche ne répond pas. Ce qui est
 * gardé tient en quatre nombres et deux mots : de quoi repartir d'un geste.
 */
export function rememberPlace(place) {
  if (!place || !Number.isFinite(place.lat) || !Number.isFinite(place.lon)) return
  const kept = {
    label: place.label || place.short || '',
    sub: place.sub || '',
    lat: place.lat,
    lon: place.lon,
    at: Date.now(),
  }
  // La rue de l'adresse, quand on l'a : c'est sur elle qu'on sortira.
  if (place.street) kept.street = place.street
  if (!kept.label) return
  const others = (load().recentPlaces || []).filter(
    (other) => haversineM([other.lon, other.lat], [kept.lon, kept.lat]) > SAME_START_M,
  )
  save({ recentPlaces: [kept, ...others].slice(0, RECENT_MAX) })
}

/** Les départs déjà choisis, du plus récent au plus ancien. */
export const recentPlaces = () => load().recentPlaces || []

/** Oublie un départ récent — ou tous, sans argument. */
export function forgetPlace(place = null) {
  const kept = place ? recentPlaces().filter((p) => p.lat !== place.lat || p.lon !== place.lon) : []
  save({ recentPlaces: kept })
}

// Les recherches gardées : « 8 km, Le midi ». Des réglages, sans lieu.
const ASKED = ['sport', 'mode', 'distance_km', 'duration_min', 'range_km', 'precise', 'surface', 'elevation', 'climb_m', 'climb_most', 'safety', 'carfree', 'direction', 'form', 'laps', 'avoid']

export const savedSearches = () => load().searches || []

export function keepSearch(name, params) {
  const kept = { id: `s${Date.now()}`, name, params: Object.fromEntries(ASKED.filter((k) => params[k] !== undefined).map((k) => [k, params[k]])) }
  save({ searches: [kept, ...savedSearches()] })
}

export const forgetSearch = (id) => save({ searches: savedSearches().filter((s) => s.id !== id) })

// Les boucles montrées, gardées par départ pour ne pas les remettre en tête à
// la recherche suivante — un autre jour, l'app rouverte (`familiar`,
// `engine/service.js`). Dix par départ, deux recherches de cinq, et trois
// départs : chez soi, le travail, le coin du dimanche. Une boucle de 10 km tient
// en deux kilooctets (`traceOf`) : moins de soixante-dix au pire, à côté des
// sorties qui en pèsent des centaines.
const SHOWN_PER_START = 10
const SHOWN_STARTS = 3

/** Se souvenir des boucles qu'on vient de montrer depuis ce départ. */
export function rememberShown(start, routes) {
  if (!start || !routes?.length) return
  const all = load().shown || []
  const here = all.find((s) => haversineM([s.lon, s.lat], [start.lon, start.lat]) <= SAME_START_M)
  const traces = routes.map((r) => traceOf(r.geometry, r.distance_m)).filter((t) => t.length > 1)
  const kept = { lat: start.lat, lon: start.lon, at: Date.now(), traces: [...traces, ...(here?.traces ?? [])].slice(0, SHOWN_PER_START) }
  save({ shown: [kept, ...all.filter((s) => s !== here)].slice(0, SHOWN_STARTS) })
}

/** Les tracés des boucles montrées récemment depuis ce départ, les plus récentes d'abord. */
export function shownFrom(start) {
  if (!start) return []
  const here = (load().shown || []).find((s) => haversineM([s.lon, s.lat], [start.lon, start.lat]) <= SAME_START_M)
  return here?.traces ?? []
}

/** Tout ce qui est gardé. Les listes viennent du grand rangement, une fois ouvert. */
export const load = () => ({ ...loadSmall(), ...vaultLists() })

/**
 * Ouvre le grand rangement sur `disk`, et y fait passer les sorties et les
 * favoris de l'ancien. Elles ne quittent le petit stockage qu'une fois relues
 * une à une sur le disque ; si quelque chose échoue, tout reste comme avant.
 */
export async function openStore(disk) {
  let raw = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    /* stockage refusé : rien à reprendre */
  }
  const old = loadSmall()
  if (!(await openVault(disk, old, raw ?? ''))) return false
  if (!old.moved || old.favorites.length || old.history.length) saveSmall({ favorites: [], history: [], moved: true })
  return true
}

function loadSmall() {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS }
  } catch {
    return { ...DEFAULTS }
  }
}

// --- ce qui tient dans cinq mégaoctets ----------------------------------------
//
// Ces plafonds ne servent plus que de secours : quand le grand rangement ne
// s'ouvre pas, les listes restent dans le petit stockage, et lui est compté.
//
// Les plafonds des listes gardées sont ici : `useLibrary` les applique au fil des gestes, `importAll` à
// la restauration d'une sauvegarde — qui les recopiait en dur.

// Quarante favoris : au-delà, la liste ne se parcourt plus. Un favori pèse
// une soixantaine de kilooctets (mesure ci-dessous) : quarante font déjà
// 2,5 Mo, la moitié du stockage.
export const MAX_FAVORITES = 40
// Les vingt-cinq dernières sorties gardent tout : trace, phrases de la voix,
// parcours prévu. C'est la partie lourde, et celle qu'on rouvre.
export const MAX_TRACKS = 25
// Mille sorties résumées. Mesuré le 30 octobre 2026 sur une boucle de 10,4 km
// au départ de Guebwiller : une sortie sans sa trace pesait encore 31 400
// caractères — 63 Ko, chaque caractère comptant double —, car elle gardait son
// parcours prévu (profil 10 000, tracé 9 700, consignes 6 400, tronçons 4 000).
// Le plafond de deux cents n'était donc jamais atteint : vers la
// quatre-vingtième, le stockage plein coupait l'historique en deux (`save`).
// Son résumé (`brief`) en pèse 555, soit 1,1 Ko : mille tiennent dans 1,1 Mo,
// un cinquième du quota. Cinq ans à quatre sorties par semaine, et la place des
// favoris et des sorties complètes reste entière.
export const MAX_HISTORY = 1000

/** Les listes sont-elles à l'étroit ? Non, dès que le grand rangement est ouvert. */
export const cramped = () => !vaultLists()

/** Le grand rangement a déjà servi, mais ne s'ouvre pas : les sorties y sont, invisibles. */
export const locked = () => cramped() && Boolean(loadSmall().moved)

// Ce que garde une sortie ancienne : ce que lisent la liste, les totaux, les
// records et son bilan. Partent la trace, la voix et le parcours prévu — donc
// « Refaire ce parcours » et la comparaison aux passages d'avant (`knownRoutes`).
const BRIEF = [
  'id', 'key', 'name', 'ranAt', 'sport', 'free', 'grade', 'distance_m', 'ascent_m',
  'actual_distance_m', 'actual_duration_s', 'actual_ascent_m', 'actual_descent_m', 'actual_ascent_source', 'climb_factor', 'bests',
  'splits', 'paused_s', 'rerouted', 'arrived', 'feeling', 'note',
]

/** Le résumé d'une sortie : ses chiffres, sans trace ni parcours prévu. */
export const brief = (entry) => Object.fromEntries(BRIEF.filter((k) => entry[k] !== undefined).map((k) => [k, entry[k]]))

/** La sortie garde-t-elle plus que son résumé ? */
const whole = (entry) => Object.keys(entry).some((k) => !BRIEF.includes(k))

// Ce qu'un stockage plein laisse entier : les cinq dernières sorties, celles
// qu'on rouvre pour se comparer ou refaire le parcours.
const KEEP_WHOLE = 5

/**
 * Écrit dans le stockage local, en faisant de la place si nécessaire.
 *
 * Le quota du navigateur (~5 Mo) finit par être atteint : chaque parcours
 * conservé pèse quelques dizaines de kilooctets, et l'historique s'accumule.
 * Échouer en silence ferait disparaître un favori sans que personne le sache —
 * on préfère alléger puis sacrifier les sorties les plus anciennes, qui ont le
 * moins de valeur, et prévenir seulement si même ça ne suffit pas.
 */
export function save(patch) {
  if (!vaultLists()) return saveSmall(patch)
  const { favorites, history, ...rest } = patch
  if (favorites) keepList('favorites', favorites)
  if (history) keepList('history', history)
  if (Object.keys(rest).length) saveSmall(rest)
  return load()
}

function saveSmall(patch) {
  let next = { ...loadSmall(), ...patch }
  const avant = (next.history || []).length
  let briefed = 0

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const text = JSON.stringify(next)
      localStorage.setItem(KEY, text)
      mirrorSoon(text)
      return next
    } catch {
      const history = next.history || []
      // D'abord **alléger**. La trace et le parcours prévu d'une sortie pèsent
      // cent fois son résumé : les retirer des plus anciennes garde tous les
      // chiffres — distance, temps, tours, totaux du mois. Couper l'historique
      // en deux d'emblée effaçait des années de résumés qui ne pesaient presque
      // rien, pour faire de la place à un seul favori.
      const lourdes = history.slice(KEEP_WHOLE).filter(whole).length
      if (lourdes) {
        briefed += lourdes
        next = { ...next, history: history.map((s, i) => (i < KEEP_WHOLE ? s : brief(s))) }
      } else if (history.length > 5) {
        next = { ...next, history: history.slice(0, Math.floor(history.length / 2)) }
      } else {
        break
      }
      // **Et on le note.** Sacrifier des sorties pour faire de la place est
      // défendable ; le faire sans que personne l'apprenne ne l'est pas. Le
      // seul signal était un message dans une console que personne n'ouvre sur
      // un téléphone, et l'on découvrait le trou des semaines plus tard, sans
      // pouvoir le relier à quoi que ce soit. La trace de l'élagage part avec
      // l'écriture suivante — celle qui, elle, passera.
      next.trimmed = { at: Date.now(), from: avant, to: next.history.length, briefed }
    }
  }

  // Même élagué, rien ne passe : la modification est perdue. Il n'y a alors
  // plus de disque où noter l'échec — c'est justement le problème —, donc on le
  // garde en mémoire, le temps de la session, pour que « Mon compte » puisse le
  // dire au lieu de laisser croire que tout va bien.
  refusedAt = Date.now()
  console.warn(t('Lacet — stockage local saturé, la dernière modification n’a pas été gardée.'))
  return loadSmall()
}

let refusedAt = null

/**
 * Remet le magasin à neuf : favoris, sorties, départs nommés et récents,
 * signalements, contact d'urgence, réglages — tout.
 *
 * « Tout effacer » ne vidait que les favoris et les sorties : « Chez moi »,
 * avec ses coordonnées, et le numéro du contact d'urgence survivaient au
 * bouton qui annonçait l'app « comme au premier jour ».
 *
 * Le magasin est **réécrit à vide, pas retiré** : absent, il serait restauré
 * au lancement suivant depuis sa copie sur fichier (`restoreFrom`), et tout
 * reviendrait.
 */
export function wipe() {
  try {
    const text = JSON.stringify(DEFAULTS)
    localStorage.setItem(KEY, text)
    mirrorSoon(text)
  } catch {
    /* stockage refusé : il n'y avait rien d'écrit */
  }
  clearVault()
}

// --- la copie sur fichier -------------------------------------------------------
//
// iOS peut vider le stockage d'une WebView quand le téléphone manque de place :
// la documentation de Capacitor demande de le tenir pour temporaire. Or c'est là
// que vivent l'historique des sorties et les favoris — ce qu'on ne refait pas.
// Chaque écriture est donc recopiée, un instant plus tard, dans un fichier de
// l'app (`native.js`), et relue au lancement si le stockage est revenu vide.

// Les écritures arrivent en rafale — régler un filtre en fait plusieurs de
// suite — et une seule copie suffit.
const MIRROR_DELAY_MS = 1000
let mirror = null
let mirrorTimer = null

function mirrorSoon(text) {
  if (!mirror) return
  clearTimeout(mirrorTimer)
  mirrorTimer = setTimeout(() => mirror(text), MIRROR_DELAY_MS)
}

/**
 * Branche la copie sur fichier : `write(texte)` reçoit le magasin entier.
 *
 * Le magasin du moment est recopié tout de suite : sans ça, une installation
 * mise à jour n'aurait de copie qu'à sa première écriture, et rien ne protégeait
 * l'historique d'ici là.
 */
export function mirrorTo(write) {
  mirror = write
  try {
    const text = localStorage.getItem(KEY)
    if (text) mirrorSoon(text)
  } catch {
    /* stockage refusé : rien à recopier */
  }
}

/**
 * Remet le magasin en place depuis sa copie, s'il a disparu. Rend `true` si
 * c'est le cas. `read()` rend le texte de la copie, ou `null`.
 *
 * Un magasin présent n'est jamais remplacé : c'est lui le plus récent.
 */
export async function restoreFrom(read) {
  try {
    if (localStorage.getItem(KEY) !== null) return false
  } catch {
    return false
  }
  const text = await read()
  if (!text) return false
  try {
    JSON.parse(text)
    localStorage.setItem(KEY, text)
    return true
  } catch {
    return false
  }
}

/**
 * Le poids des sorties et des favoris, et ce qui n'a pas pu être gardé.
 *
 * Les fichiers sont écrits en UTF-8, et l'essentiel est fait de chiffres : un
 * caractère y vaut un octet.
 */
export function usage() {
  const { favorites, history, trimmed } = load()
  const weigh = (list) => list.reduce((sum, e) => sum + (e.bytes ?? JSON.stringify(e).length), 0)
  return {
    favorites: { count: favorites.length, bytes: weigh(favorites) },
    history: { count: history.length, bytes: weigh(history) },
    trimmed: trimmed ?? null,
    // Une écriture refusée : ce qui vient d'être fait n'a pas été gardé.
    refusedAt: refusedAt ?? vaultFailure(),
  }
}

/** Efface la trace d'un élagage, une fois qu'on l'a lue. */
export const forgetTrim = () => save({ trimmed: null })

/** Les rues du parcours sans leur tracé, que `cutLine` retrouve dans la géométrie. */
export const lightSegments = (route) =>
  (route.segments || []).map((s) => ({
    length_m: s.length_m,
    level: s.level,
    surface: s.surface,
    road: s.road,
    // Ce qui range la rue : trottoir connu, probable ou absent (`stretches.js`).
    separation: s.separation,
    speed_kmh: s.speed_kmh,
  }))

/**
 * Version allégée d'un itinéraire, pour le stockage local.
 *
 * On garde tout ce qui se lit — profil, sécurité, revêtements — mais **pas les
 * coordonnées de chaque tronçon** : sur un parcours de 10 km elles pèsent à
 * elles seules plusieurs centaines de kilooctets, et quelques favoris
 * suffiraient à saturer le stockage du navigateur. La carte et le guidage les
 * retrouvent dans la géométrie (`cutLine`).
 */
export function slim(route) {
  return {
    id: route.id,
    name: route.name,
    // La clé d'un parcours renommé, qui le relie encore à sa carte hors ligne
    // et à son cœur — voir `keyOf`.
    key: route.key,
    distance_m: route.distance_m,
    duration_s: route.duration_s,
    ascent_m: route.ascent_m,
    descent_m: route.descent_m,
    grade: route.safety?.grade ?? null,
    safety: route.safety,
    surfaces: route.surfaces,
    crossings: route.crossings,
    elevation_profile: route.elevation_profile,
    // Les consignes sont gardées : sans elles, un favori relancé perd le
    // guidage vocal, et l'écran reste sur « en attente du signal GPS » sans
    // jamais rien dire. Elles pèsent quelques kilooctets, contre plusieurs
    // centaines pour la géométrie — que l'on garde déjà.
    instructions: route.instructions,
    direction: route.direction,
    bearing: route.bearing,
    shape: route.shape,
    roundness: route.roundness,
    // Un parcours à tours oublié en favori devenait une boucle simple : plus de
    // compteur de tours pendant la sortie, et une longueur de tour absente de
    // la carte. Deux nombres suffisent à le restituer.
    laps: route.laps ?? 1,
    lap_distance_m: route.lap_distance_m ?? route.distance_m,
    // Un « 8 » : ses deux boucles, chacune de sa longueur — voir `figure_eight`.
    lap_distances_m: route.lap_distances_m,
    figure_eight: route.figure_eight ?? false,
    // Où courir vite, et quand : sans elle, un favori rouvert serait un simple aller-retour.
    workout: route.workout,
    segments: lightSegments(route),
    geometry: route.geometry,
    // Un parcours venu d'un fichier ne sera jamais noté : le rouvrir doit le
    // dire, sinon l'absence de note passerait pour un calcul qui a échoué.
    imported: route.imported || undefined,
    // Reçu d'un ami sans son départ : rien dans le tracé ne dit qu'il manque un bout.
    hidden: route.hidden || undefined,
    // Un trajet ne finit pas à son départ : sans son arrivée, un favori relancé
    // redevenait une boucle pour le recalcul et l'écran de fin.
    destination: route.destination,
    roundtrip: route.roundtrip,
    savedAt: new Date().toISOString(),
  }
}

/**
 * Toutes les données locales, en un fichier.
 *
 * Elles ne vivent que dans cet appareil : supprimer l'app — ce que demande
 * parfois une réinstallation — les emporte. Une sauvegarde à soi, qu'on garde
 * où l'on veut, évite d'avoir à choisir entre réinstaller et garder ses
 * parcours.
 */
export async function exportAll() {
  const data = { ...load(), ...(vaultLists() && (await wholeLists())) }
  return JSON.stringify({ app: 'lacet', v: 1, savedAt: new Date().toISOString(), data })
}

/**
 * Remet une sauvegarde en place. Rend le nombre de parcours et de sorties
 * retrouvés, ou lève si le fichier n'en est pas une.
 *
 * Les listes sont **fusionnées**, pas remplacées : restaurer après avoir
 * recouru ne doit pas effacer les sorties faites entre-temps.
 */
export function importAll(text) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error(t('Ce fichier n\'est pas une sauvegarde Lacet.'))
  }
  const lu = parsed?.app === 'lacet' ? parsed.data : null
  if (!lu || typeof lu !== 'object') throw new Error(t('Ce fichier n\'est pas une sauvegarde Lacet.'))
  // Ce qui décrit l'appareil d'où vient la sauvegarde, et pas ses données : la
  // liste des cartes hors ligne — dont les fichiers sont restés là-bas, et que
  // l'app aurait annoncées « disponibles » sur un téléphone réinstallé —, une
  // sortie en cours, la trace d'un élagage.
  const { offlineMaps, run, trimmed, moved, ...data } = lu
  // Et ce que notre liste ajoute à ses lignes, qui ne vaut que chez elle.
  const own = ({ light, file, bytes, traced, ...entry }) => entry
  for (const list of ['favorites', 'history']) if (data[list]) data[list] = data[list].map(own)

  const current = load()
  // Ce qui est déjà là garde ce qu'on y a changé depuis — un nom, une zone mise en
  // sommeil ; la sauvegarde ajoute ce qui manque.
  const merge = (mine, theirs, key) => {
    const seen = new Set((mine || []).map(key))
    return [...(mine || []), ...(theirs || []).filter((item) => !seen.has(key(item)))]
  }
  const favorites = merge(current.favorites, data.favorites, (r) => `${r.id}|${r.distance_m}`)
  const runKey = (r) => r.ranAt || `${r.id}`
  // Une sortie dont la sauvegarde a la trace et pas nous la reprend : au-delà de
  // vingt-cinq, l'app ne la gardait pas.
  const theirs = new Map((data.history || []).map((r) => [runKey(r), r]))
  const richer = (ours) => {
    const kept = theirs.get(runKey(ours))
    if (!(kept?.track?.length > 1) || ours.track?.length > 1 || ours.traced) return ours
    const { geometry, ...mine } = own(ours)
    return { ...kept, ...mine }
  }
  const history = merge((current.history || []).map(richer), data.history, runKey)
  const reports = merge(current.reports, data.reports, (r) => r.id)
  // Les zones à éviter de même : une zone dessinée depuis ne doit pas disparaître.
  const zones = merge(current.zones, data.zones, (z) => z.id)
  // Les départs nommés aussi : « Chez moi » enregistré depuis la sauvegarde
  // ne doit pas disparaître parce qu'elle ne le connaissait pas.
  const places = merge(current.places, data.places, (p) => p.id ?? `${p.name}|${p.lat}|${p.lon}`)
  const searches = merge(current.searches, data.searches, (s) => s.id)
  const recents = merge(current.recentPlaces, data.recentPlaces, (p) => `${p.lat}|${p.lon}`).slice(0, RECENT_MAX)
  const workouts = {
    last: { ...data.workouts?.last, ...current.workouts?.last },
    kept: merge(current.workouts?.kept, data.workouts?.kept, (w) => JSON.stringify(w)),
  }
  history.sort((a, b) => String(b.ranAt || '').localeCompare(String(a.ranAt || '')))

  const tight = cramped()
  const kept = {
    favorites: tight ? favorites.slice(0, MAX_FAVORITES) : favorites,
    history: tight ? history.slice(0, MAX_HISTORY).map((s, i) => (i < MAX_TRACKS ? s : brief(s))) : history,
  }
  save({ ...data, ...kept, places, reports: reports.slice(0, 200), zones, searches, recentPlaces: recents, workouts })
  return {
    favorites: kept.favorites.length,
    history: kept.history.length,
    // Ce que les plafonds de secours ont laissé dehors.
    left: { favorites: favorites.length - kept.favorites.length, history: history.length - kept.history.length },
  }
}
