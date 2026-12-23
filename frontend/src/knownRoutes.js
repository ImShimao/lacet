// « Je l'ai déjà courue, celle-là. »
//
// L'app propose cinq boucles et garde toutes les sorties passées, avec leur
// trace réelle. Elle avait pourtant tout oublié d'une fois sur l'autre : rien
// ne disait qu'une proposition était le chemin de dimanche dernier, et rien ne
// permettait de se comparer à soi-même.
//
// **Ce qu'on compare, ce sont des chemins, pas des chiffres.** Deux boucles de
// 10 km au même départ peuvent n'avoir aucune rue en commun ; deux tracés
// identiques peuvent différer de trois cents mètres parce qu'un jour on a
// contourné un chantier. On mesure donc le **recouvrement** : la part de la
// proposition qui passe là où l'on est déjà passé.
//
// Le calcul est fait pour tourner à chaque affichage des cartes. D'où un tri
// grossier d'abord — même longueur, même départ —, qui élimine presque tout
// sans rien mesurer, et la comparaison point à point seulement sur ce qui
// reste.

import { haversineM, resample } from './engine/geo'
import { STOPPED_MS } from './runTrace'

// Vingt-cinq mètres : la largeur d'une rue avec ses deux trottoirs, et l'ordre
// de grandeur de l'erreur d'un GPS urbain. En dessous, deux traces de la même
// rue passeraient pour deux chemins différents.
const NEAR_M = 25

// Les deux tiers du chemin en commun : au-dessous, c'est une autre boucle qui
// partage un bout de rue — le retour par la même avenue, typiquement.
const SAME_SHARE = 0.66

// Un point tous les cinquante mètres suffit à reconnaître un chemin, et rend la
// comparaison dix fois plus légère qu'avec tous les points du tracé.
const STEP_M = 50

// Deux boucles dont les longueurs diffèrent de plus d'un dixième ne sont pas la
// même, et deux départs distants de plus de trois cents mètres non plus. Ces
// deux tests écartent presque tout l'historique sans mesurer un seul point.
const LENGTH_TOLERANCE = 0.1
const START_M = 300

/**
 * La sortie passée qui a emprunté ce chemin, ou `null`.
 *
 * Rend la plus récente, avec la part du parcours déjà connue : c'est elle qui
 * permet de dire « déjà couru » sans mentir sur ce qu'on compare.
 */
export function alreadyRun(route, history, { near = NEAR_M, share = SAME_SHARE } = {}) {
  const points = sample(route?.geometry)
  if (points.length < 3) return null

  for (const past of history ?? []) {
    const trace = past.track?.length > 1 ? past.track : past.geometry
    if (!trace || trace.length < 2) continue
    if (!plausible(route, past, points[0], trace)) continue

    const overlap = coverage(points, sample(trace), near)
    if (overlap >= share) {
      return { run: past, share: overlap }
    }
  }
  return null
}

/**
 * Toutes les fois où l'on a couru ce chemin-là, la plus récente d'abord.
 *
 * `alreadyRun` répond « oui, dimanche dernier » — assez pour une pastille sur
 * une proposition. Relire une sortie demande autre chose : **où elle se situe
 * parmi les autres**. C'est la question qu'on se pose en rouvrant une sortie,
 * et la seule à laquelle une app de course peut répondre mieux qu'une montre
 * qu'on ne consulte plus : est-ce que je progresse sur cette boucle ?
 *
 * La sortie passée en argument est exclue du résultat : on ne se compare pas
 * à soi-même deux fois.
 */
export function sameRoute(entry, history, { near = NEAR_M, share = SAME_SHARE } = {}) {
  const points = sample(entry?.track?.length > 1 ? entry.track : entry?.geometry)
  if (points.length < 3) return []

  const out = []
  for (const past of history ?? []) {
    if (past === entry || (entry.ranAt && past.ranAt === entry.ranAt)) continue
    const trace = past.track?.length > 1 ? past.track : past.geometry
    if (!trace || trace.length < 2) continue
    if (!plausible({ distance_m: entry.actual_distance_m || entry.distance_m }, past, points[0], trace)) continue
    if (coverage(points, sample(trace), near) >= share) out.push(past)
  }
  // Une sortie de moins de cent mètres ne vaut pas d'être comparée ; une sortie
  // sans temps non plus — il n'y aurait rien à mettre en regard.
  return out
    .filter((r) => (r.actual_distance_m || 0) >= 100 && (r.actual_duration_s || 0) > 0)
    .sort((a, b) => String(b.ranAt || '').localeCompare(String(a.ranAt || '')))
}

/**
 * Où se situe une sortie parmi celles qui ont emprunté le même chemin.
 *
 * Rend `null` quand c'est la première fois : il n'y a alors rien à dire, et
 * inventer une comparaison serait pire que de se taire.
 *
 * L'allure est comparée plutôt que le temps : deux passages sur « le même
 * chemin » peuvent différer de trois cents mètres, et un temps brut ferait
 * alors passer un détour pour un jour sans.
 */
export function standing(entry, history, options) {
  const autres = sameRoute(entry, history, options)
  if (!autres.length) return null
  const allure = (r) => (r.actual_duration_s || 0) / ((r.actual_distance_m || 1) / 1000)
  const mienne = allure(entry)
  const meilleure = autres.reduce((best, r) => (allure(r) < allure(best) ? r : best), autres[0])
  const precedente = autres[0]
  return {
    count: autres.length + 1,
    others: autres,
    previous: precedente,
    best: meilleure,
    // Le record est à moi quand personne n'a fait mieux — l'égalité comprise,
    // parce qu'une seconde d'écart sur dix kilomètres ne veut rien dire.
    record: mienne <= allure(meilleure),
    // En secondes par kilomètre, négatif quand on a été plus rapide.
    vsPrevious: Math.round(mienne - allure(precedente)),
    vsBest: Math.round(mienne - allure(meilleure)),
  }
}

// Le tracé d'une boucle déjà vue, tel qu'on le garde et qu'on le passe au
// moteur (`familiar`, `engine/service.js`) : un point tous les cent mètres, cent
// vingt au plus, au mètre près. Une boucle de 10 km y tient en deux kilooctets,
// contre plusieurs dizaines pour sa géométrie.
const TRACE_STEP_M = 100
const TRACE_POINTS = 120
const toMeter = (v) => Math.round(v * 1e5) / 1e5

/** Le tracé gardé d'une boucle de `distanceM` mètres — voir `TRACE_STEP_M`. */
export function traceOf(geometry, distanceM = 0) {
  if (!geometry || geometry.length < 2) return []
  const step = Math.max(TRACE_STEP_M, distanceM / TRACE_POINTS)
  return resample(geometry, step).map(([, [lon, lat]]) => [toMeter(lon), toMeter(lat)])
}

/**
 * Ce chemin est-il l'un de ces tracés ? La mesure de « déjà couru », à la
 * densité près : un tracé gardé n'a qu'un point tous les cent mètres, et le
 * voisinage s'élargit d'autant — un point du chemin qui le suit tombe au plus
 * à cinquante mètres de l'un des siens.
 */
export function familiarTo(geometry, traces) {
  const points = sample(geometry)
  if (points.length < 3) return false
  return traces.some(
    (trace) =>
      trace.length > 1 && coverage(points, trace, Math.max(NEAR_M, 0.6 * haversineM(trace[0], trace[1]))) >= SAME_SHARE,
  )
}

/**
 * Les sorties déjà courues depuis ce départ, à peu près de cette longueur, en
 * tracés gardés : « Éviter › Boucles déjà courues » les fait passer après les
 * neuves. La plus récente d'abord, `max` au plus.
 */
export function ranFrom(history, start, distanceM, max = 20) {
  const out = []
  for (const past of history ?? []) {
    if (out.length >= max) break
    const trace = past.track?.length > 1 ? past.track : past.geometry
    const length = past.actual_distance_m || past.distance_m || 0
    if (!trace || trace.length < 2 || !length) continue
    if (Math.abs(length - distanceM) > distanceM * RAN_LENGTH_SHARE) continue
    if (haversineM([start.lon, start.lat], trace[0]) > START_M) continue
    out.push(traceOf(trace, length))
  }
  return out
}

// Plus large que `LENGTH_TOLERANCE` : la boucle proposée tombe déjà à ±10 % de
// la distance demandée, et celle qu'on a courue aussi.
const RAN_LENGTH_SHARE = 0.2

/** Le tri grossier : même longueur, même départ. */
function plausible(route, past, start, trace) {
  const mine = route.distance_m || 0
  const theirs = past.actual_distance_m || past.distance_m || 0
  if (!mine || !theirs) return false
  if (Math.abs(mine - theirs) > mine * LENGTH_TOLERANCE) return false
  // Le départ d'une sortie passée est le premier point de sa trace — celui où
  // l'on a appuyé sur « Démarrer », à quelques mètres près.
  return haversineM(start, trace[0]) <= START_M
}

/** Un point tous les cinquante mètres, premier et dernier compris. */
function sample(geometry, step = STEP_M) {
  if (!geometry || geometry.length < 2) return []
  // Posés sur le trait, pas choisis parmi ses points : le dessin léger d'une
  // sortie gardée n'en a aucun sur ses lignes droites (`vault.js`).
  return resample(geometry, step).map(([, point]) => point)
}

/**
 * La part des points de `mine` qui passent à moins de `near` d'un point de
 * `theirs`.
 *
 * Les points sont rangés par case de la taille du voisinage cherché : sans
 * cela, comparer deux boucles de dix kilomètres demanderait quarante mille
 * distances, à chaque affichage et pour chaque sortie passée.
 */
function coverage(mine, theirs, near) {
  const grid = new Map()
  const key = (lon, lat) => `${Math.floor((lon * 111_320) / near)}:${Math.floor((lat * 110_540) / near)}`
  for (const [lon, lat] of theirs) {
    const k = key(lon, lat)
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push([lon, lat])
  }

  let seen = 0
  for (const point of mine) {
    const [cx, cy] = key(point[0], point[1]).split(':').map(Number)
    let trouvé = false
    for (let dx = -1; dx <= 1 && !trouvé; dx += 1) {
      for (let dy = -1; dy <= 1 && !trouvé; dy += 1) {
        for (const other of grid.get(`${cx + dx}:${cy + dy}`) ?? []) {
          if (haversineM(point, other) <= near) {
            trouvé = true
            break
          }
        }
      }
    }
    if (trouvé) seen += 1
  }
  return seen / mine.length
}

// Les distances dont on retient son meilleur temps : le kilomètre, le cinq, le
// dix, puis 21 et 42 km.
const BEST_KM = [1, 5, 10, 21, 42]

/**
 * Les meilleurs temps d'une sortie, cherchés sur toute sa trace : `{ 1: 298, 5: … }`,
 * ou `null` sans trace horodatée. Aux bornes de kilomètre, un 5 km commencé au
 * milieu du troisième perdait jusqu'à onze secondes.
 */
export function bestTimes(entry) {
  const { track, track_t: times } = entry
  if (!(track?.length > 2) || times?.length !== track.length || !times.every(Number.isFinite)) return null
  const d = [0]
  const s = [0]
  for (let i = 1; i < track.length; i += 1) {
    const m = haversineM(track[i - 1], track[i])
    const dt = Math.max(0, times[i] - times[i - 1])
    // Un arrêt n'entre pas dans le temps, comme dans celui de la sortie.
    const stopped = !(m / dt >= STOPPED_MS)
    d.push(d[i - 1] + (stopped ? 0 : m))
    s.push(s[i - 1] + (stopped ? 0 : dt))
  }
  // La trace allégée coupe les virages : on la remet à la distance courue.
  const scale = entry.actual_distance_m > 0 && d[d.length - 1] > 0 ? entry.actual_distance_m / d[d.length - 1] : 1
  const out = {}
  for (const km of BEST_KM) {
    const span = (km * 1000) / scale
    let best = Infinity
    // Le meilleur départ ou la meilleure arrivée tombe sur un point de la trace.
    for (let i = 0, j = 0; i < d.length; i += 1) {
      while (j < d.length && d[j] < d[i] + span) j += 1
      if (j === d.length) break
      best = Math.min(best, s[j] - ((d[j] - d[i] - span) / (d[j] - d[j - 1])) * (s[j] - s[j - 1]) - s[i])
    }
    for (let j = d.length - 1, i = d.length - 1; j > 0; j -= 1) {
      while (i >= 0 && d[i] > d[j] - span) i -= 1
      if (i < 0) break
      best = Math.min(best, s[j] - (s[i] + ((d[j] - span - d[i]) / (d[i + 1] - d[i])) * (s[i + 1] - s[i])))
    }
    if (Number.isFinite(best) && best > 0) out[km] = Math.round(best)
  }
  return Object.keys(out).length ? out : null
}

/** Le meilleur temps sur `n` kilomètres de suite, ou `null` s'il n'y en a pas `n`. */
function bestWindow(splits, n) {
  if (!(splits?.length >= n)) return null
  let best = Infinity
  for (let i = 0; i + n <= splits.length; i += 1) {
    // Des bornes qui se suivent : une sortie reprise après une coupure peut en
    // avoir sauté, et dix tours épars ne font pas un dix kilomètres.
    if (splits[i + n - 1].km - splits[i].km !== n - 1) continue
    let sum = 0
    for (let j = i; j < i + n; j += 1) sum += splits[j].seconds
    if (sum > 0) best = Math.min(best, sum)
  }
  return Number.isFinite(best) ? best : null
}

/**
 * Les distances sur lesquelles cette sortie bat toutes les autres du même
 * sport : `[{ km, seconds }]`. Cherchés sur toute la trace — le meilleur 5 km peut
 * se cacher au milieu d'un 12. Une sortie d'avant n'a que ses temps au
 * kilomètre : on se compare alors à elle avec les siens, sinon la mesure plus
 * fine passerait pour un progrès.
 *
 * Rien la première fois qu'on court une distance : un record a besoin d'un
 * temps à battre.
 */
export function distanceRecords(entry, history = []) {
  const sport = entry.sport || 'run'
  const others = history.filter((r) => r.ranAt !== entry.ranAt && (r.sport || 'run') === sport)
  const mineAll = entry.bests ?? bestTimes(entry)
  const theirAll = others.map((r) => r.bests ?? bestTimes(r))
  const out = []
  for (const km of BEST_KM) {
    const rough = bestWindow(entry.splits, km)
    const mine = mineAll?.[km] ?? rough
    if (mine === null) continue
    const gaps = others
      .map((r, i) => {
        const exact = theirAll[i]?.[km]
        const theirs = exact ?? bestWindow(r.splits, km)
        const same = exact != null ? mine : rough
        return theirs === null || same === null ? null : theirs - same
      })
      .filter((g) => g !== null)
    if (gaps.length && Math.min(...gaps) > 0) out.push({ km, seconds: mine })
  }
  return out
}

// Sous trois kilomètres, une allure ne dit pas grand-chose : un aller-retour à
// la boulangerie au pas de course battrait tous les records.
const RECORD_MIN_M = 3000

/** Les distances où ces sorties à pied ont un temps : 1, 5, 10 km… */
export const bestKms = (history) => {
  const known = history.filter((r) => (r.sport || 'run') === 'run').map((r) => r.bests ?? bestTimes(r))
  return BEST_KM.filter((km) => known.some((b) => b?.[km]))
}

/**
 * Ce que cette sortie a de remarquable parmi toutes les autres, quel que soit
 * le chemin : la plus longue, la plus rapide, et où l'on en est du mois.
 *
 * `history` peut contenir la sortie elle-même — l'écran de fin la reçoit juste
 * après l'avoir rangée : elle est écartée par son heure de départ.
 */
export function records(entry, history = []) {
  const sport = entry.sport || 'run'
  const mine = entry.actual_distance_m || 0
  const others = history.filter((r) => r.ranAt !== entry.ranAt && (r.sport || 'run') === sport && r.actual_distance_m > 0)
  const perKm = (r) => (r.actual_duration_s || 0) / ((r.actual_distance_m || 1) / 1000)
  const out = []
  if (others.length && mine > Math.max(...others.map((r) => r.actual_distance_m))) out.push('longest')
  const comparable = others.filter((r) => r.actual_distance_m >= RECORD_MIN_M && r.actual_duration_s > 0)
  if (comparable.length && mine >= RECORD_MIN_M && perKm(entry) < Math.min(...comparable.map(perKm))) out.push('fastest')

  const month = (r) => new Date(r.ranAt).getFullYear() * 12 + new Date(r.ranAt).getMonth()
  const sameMonth = others.filter((r) => month(r) === month(entry))
  return {
    list: out,
    monthCount: sameMonth.length + 1,
    monthM: sameMonth.reduce((m, r) => m + r.actual_distance_m, 0) + mine,
  }
}
