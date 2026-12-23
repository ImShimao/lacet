// Le recalcul en course : revenir sur la boucle quand on s'en est écarté.
//
// Un raté de virage, une rue barrée, une envie de passer par le parc : on se
// retrouve hors du tracé. Dire « reviens sur le tracé » ne suffit pas — encore
// faut-il savoir par où. Ce module cherche le chemin qui ramène sur la boucle,
// **en tenant la distance prévue** : c'est elle qu'on est sorti courir.
//
// **Où rejoindre ?** Chaque point de ce qui reste de la boucle est un candidat.
// Un seul Dijkstra depuis la position donne la distance jusqu'à tous. Pour
// chacun, on estime la sortie complète — déjà couru, plus le raccord, plus la
// fin de la boucle depuis ce point — et on retient celui qui tombe le plus
// près de la distance prévue, le raccord comptant un peu en plus : entre deux
// solutions aussi justes, la plus directe. Trois cents mètres d'écart ne
// comptent presque pas : on ne fait pas demi-tour pour si peu (`FREE_GAP_M`).
//
// Ce qui en découle, sans règle particulière :
// - après un simple écart dans une rue parallèle, on rejoint la boucle au plus
//   près, devant soi ;
// - après un raccourci, on revient chercher ce qu'on a sauté plutôt que de
//   rentrer avec un kilomètre de moins ;
// - après un grand détour, on coupe au plus court vers l'arrivée.
//
// Le chemin suit les mêmes préférences que la boucle — trottoirs, pistes,
// rues calmes — puisqu'il est calculé avec le même profil.
//
// **Rentrer au départ** (`home`) est l'autre geste : une blessure, un orage, la
// nuit qui tombe — on abandonne la distance, on veut sa porte. Le même Dijkstra
// depuis la position, mais vers le seuil de la porte seul, au moins coûteux
// pour le profil : le plus court chemin *sûr*, pas le plus court tout court.

import { BLOCK_RADIUS_M, toSegment } from './blocked'
import { INF, dijkstra, nodeSequence, reconstruct } from './dijkstra'
import { carryWeights, nearestSpot, openDoor } from './door'
import { bearingDeg, haversineM } from './geo'
import { headings, pathSteps, turnOf } from './navigation'
import { withLandmarks } from './landmarks'
import { pymod } from './py'
import { Candidate, measure } from './loops'
import { BLOCKED_FACTOR, UNSURE_FACTOR } from './weights'

// Un point candidat tous les 25 m de boucle : assez fin pour rejoindre au bon
// carrefour, assez peu pour rester instantané sur 20 km.
const SAMPLE_M = 25
// Un point de la boucle doit tomber sur un carrefour du réseau pour qu'on y
// arrive : les points intermédiaires d'une rue courbe n'en sont pas.
const SNAP_M = 15
// Le poids du raccord lui-même, en plus de l'écart à la distance prévue. Compté
// au coût du profil, pas en mètres : un raccord par une route passante ne vaut
// pas le même détour par des rues calmes.
const CONNECT_WEIGHT = 0.5
// L'écart à la distance prévue qu'on accepte sans chercher à le rattraper. Tenue
// au mètre près, elle faisait dire « Fais demi-tour » à qui courait dans une rue
// qui retombait sur la boucle trente mètres plus loin, pour 180 m de moins à
// l'arrivée (sortie du 19 décembre 2026). Rejoué autour de Guebwiller, Soultz et
// Colmar, en ratant chaque virage : 109 demi-tours sur 173. Il garde un petit
// poids, pour départager deux raccords aussi directs.
const FREE_GAP_M = 300
const FREE_GAP_WEIGHT = 0.1
// Au-delà, on ne cherche plus : c'est qu'on est parti ailleurs, pas perdu.
const MAX_CONNECT_M = 5000
// Un raccord qui passe par la boucle un peu plus loin puis revient en arrière
// ferait faire l'aller-retour : on rejoindrait plutôt là où il la croise.
const SPUR_M = 400

const CARDINALS = ['le nord', 'le nord-est', "l'est", 'le sud-est', 'le sud', 'le sud-ouest', "l'ouest", 'le nord-ouest']

/**
 * Le chemin qui ramène sur la boucle.
 *
 * @param graph    le graphe de la zone
 * @param weights  les poids du profil (`profile.precompute(graph)`)
 * @param position [lon, lat] — là où l'on est
 * @param heading  le cap suivi, en degrés, pour dire « fais demi-tour » ; ou null
 * @param geometry le tracé suivi jusqu'ici
 * @param fromAlong où l'on a quitté ce tracé, en mètres depuis son début
 * @param travelledM la distance déjà courue
 * @param plannedM la distance prévue pour toute la sortie
 * @param blocked  les signalements `[lon, lat]` à contourner — dont celui qu'on
 *   vient de faire, qui a souvent déclenché ce recalcul
 * @param sport    pour qualifier le raccord jusqu'à la rue
 * @param home     [lon, lat] du départ pour y rentrer au plus court sûr, la
 *   distance prévue oubliée ; ou null pour finir la boucle
 * @param onward   on vient d'ignorer un « fais demi-tour » : chercher plus loin devant
 * @param around   `[début, fin]` d'un passage du tracé à éviter, en mètres : « Contourner ».
 *   Le chemin rejoint la boucle après lui, et n'est rendu que s'il vaut le coup
 * @param watched  tous les passages à surveiller du tracé, sous la même forme
 * @returns `{ coords, connectM, joinIndex, steps, cand }` ou `null` s'il n'y a pas de chemin.
 *   `coords` va de la position au point de jonction, `geometry[joinIndex]` —
 *   avec `home`, au départ, et `joinIndex` est la fin du tracé : rien ne suit ;
 *   `steps` sont les consignes du raccord, distances comptées depuis la position ;
 *   `cand`, ses rues mesurées comme celles d'une boucle.
 */
export function planRejoin(
  area,
  areaWeights,
  { position, heading = null, geometry, fromAlong = 0, travelledM = 0, plannedM = null, blocked = [], sport = 'run', home = null, onward = false, around = null, watched = around ? [around] : [] },
) {
  if (!geometry || geometry.length < 2 || !position) return null

  // **D'où l'on est, pas du carrefour le plus proche.** Partir du carrefour,
  // c'était souvent partir de celui qu'on venait de passer : la première
  // consigne disait « fais demi-tour » alors que la rue continuait devant.
  // La rue est coupée à la position, comme au départ de la boucle (`door.js`),
  // et le chemin peut la prendre dans un sens ou dans l'autre.
  const door = openDoor(area, position[0], position[1], { sport })
  if (!door) return null
  const graph = door.graph
  let weights = carryWeights(graph, areaWeights)
  const source = door.start
  const lead = haversineM(position, graph.node(source))
  if (lead > MAX_LEAD_M) return null
  if (home) return towardHome(area, graph, weights, source, home, { position, heading, geometry, lead, sport })
  // Rejoindre la boucle ne compte pas les routes passantes trois fois
  // (`UNSURE_FACTOR`) : la rue de devant devenait plus chère qu'un demi-tour. Sur
  // 859 virages ratés en Alsace, on redisait « Fais demi-tour » 43 fois sur 100 à
  // qui venait de l'ignorer, contre 33 ainsi. Le retour au départ, lui, les évite.
  // « Contourner » non plus n'en veut pas : c'est pour les fuir qu'on l'a touché.
  if (!around) weights = weights.map((w, e) => (graph.edgeSafety[e].unsure ? w / UNSURE_FACTOR : w))
  const threshold = graph.door?.node ?? source

  const cumulative = new Float64Array(geometry.length)
  for (let i = 1; i < geometry.length; i += 1) cumulative[i] = cumulative[i - 1] + haversineM(geometry[i - 1], geometry[i])
  const total = cumulative[geometry.length - 1]
  // Contourner se compare à ce qui restait à courir, pas à la distance demandée :
  // un détour déjà fait n'a pas à se rattraper ici.
  const planned = around ? travelledM + total - fromAlong : (plannedM ?? total)
  const beyond = Math.max(around ? around[1] - PASSED_M : -Infinity, obstacleAlong(geometry, cumulative, fromAlong, blocked))
  if (around) weights = weights.map(wall(graph, geometry, cumulative, around))

  // Le demi-tour se paie dans la recherche elle-même : ajouté après coup, il
  // laissait caché tout chemin devant soi à peine plus long que celui de derrière.
  const turnBack = (TURN_BACK_COST_M * (onward ? 2 : 1)) / CONNECT_WEIGHT
  const forward = Float64Array.from(weights)
  for (const e of behind(graph, threshold, heading)) forward[e] += turnBack
  const tree = dijkstra(graph, source, forward, { maxDist: MAX_CONNECT_M, slack: 1 })

  const candidates = []
  // Les passages de la boucle par chaque carrefour — une boucle peut repasser
  // deux fois au même endroit.
  const visits = new Map()
  let lastAlong = -Infinity
  for (let i = 0; i < geometry.length; i += 1) {
    const along = cumulative[i]
    if (along < fromAlong) continue
    const finish = i === geometry.length - 1
    if (!finish && along - lastAlong < SAMPLE_M) continue
    // Les carrefours du réseau de la zone : le seuil posé à l'instant n'en est
    // pas un, et les numéros sont les mêmes dans les deux graphes.
    const node = area.nearestNode(geometry[i][0], geometry[i][1], SNAP_M)
    if (node === null) continue
    lastAlong = along
    if (!visits.has(node)) visits.set(node, [])
    visits.get(node).push(along)
    // Rejoindre la boucle avant l'obstacle, ce serait y retourner.
    if (along <= beyond) continue
    const d = tree.dist[node]
    if (d === INF) continue
    const estimate = travelledM + lead + d + (total - along)
    const gap = Math.abs(estimate - planned)
    candidates.push({
      index: i,
      node,
      along,
      connectM: d,
      score: Math.max(0, gap - FREE_GAP_M) + FREE_GAP_WEIGHT * gap + CONNECT_WEIGHT * tree.cost[node],
    })
  }
  candidates.sort((a, b) => a.score - b.score || a.along - b.along)

  for (const best of candidates.slice(0, 25)) {
    const edges = reconstruct(tree, best.node)
    if (!edges) continue
    const nodes = nodeSequence(graph, source, edges)
    const spur = nodes
      .slice(0, -1)
      .some((n) => (visits.get(n) ?? []).some((a) => a > best.along && a - best.along <= SPUR_M))
    if (spur) continue
    const found = connection(graph, source, edges, best, { position, heading, geometry, lead, sport })
    if (around && !worthIt(found, best.along, { fromAlong, around, watched, sport })) continue
    return found
  }
  return null
}

// La fin d'un passage tombe sur un carrefour, à l'arrondi près.
const PASSED_M = 5
// Une rue est celle du passage quand son milieu tombe dessus. Les rues qui le
// croisent, elles, restent ouvertes : il faut parfois traverser pour l'éviter.
const SAME_STREET_M = 8
// Ce qu'un détour a le droit d'ajouter, ou d'enlever : deux fois la route évitée,
// et un peu. Près de la fin, couper court la moitié de la boucle l'évitait aussi.
const EXTRA_SHARE = 2
const EXTRA_M = 300
// Il doit retirer au moins la moitié de la route qu'on voulait éviter.
const RELIEF_SHARE = 0.5

/** Le poids de chaque rue, celles du passage à contourner murées. */
function wall(graph, geometry, cumulative, [from, to]) {
  const line = geometry.filter((_, i) => cumulative[i] >= from - PASSED_M && cumulative[i] <= to + PASSED_M)
  if (line.length < 2) line.splice(0, line.length, advanceAlong(geometry, 0, from), advanceAlong(geometry, 0, to))
  const kx = Math.cos((line[0][1] * Math.PI) / 180) * 111_320
  const [lons, lats] = [line.map((p) => p[0]), line.map((p) => p[1])]
  const box = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)]
  return (w, e) => {
    const [lon, lat] = graph.node(graph.edgeA[e])
    const reach = graph.edgeLen[e] + SAME_STREET_M
    if (lon < box[0] - reach / kx || lon > box[1] + reach / kx || lat < box[2] - reach / 110_540 || lat > box[3] + reach / 110_540) return w
    const [x, y] = upTo(graph.coordsFrom(e, graph.edgeA[e]), graph.edgeLen[e] / 2).at(-1)
    return line.some((p, i) => i > 0 && toSegment(x, y, ...line[i - 1], ...p, kx) <= SAME_STREET_M) ? w * BLOCKED_FACTOR : w
  }
}

/** Longe-t-on des voitures sur ce tronçon ? — les sortes `axe` et `route` de `stretches.js`. */
export const isWatched = (s, sport) =>
  s.separation < 2 && s.speedKmh > 30 && (s.level !== 'safe' || (sport !== 'bike' && s.separation < 1.5))

/** Ce chemin évite-t-il vraiment la route, sans rallonger plus qu'elle ne vaut ? */
function worthIt({ cand, connectM }, joinAlong, { fromAlong, around: [from, to], watched, sport }) {
  const before = watched.reduce((m, [a, b]) => m + Math.max(0, Math.min(b, joinAlong) - Math.max(a, fromAlong)), 0)
  const after = cand.segments.reduce((m, s) => m + (isWatched(s, sport) ? s.lengthM : 0), 0)
  const avoided = to - Math.max(from, fromAlong)
  return worthwhile({ before, after, extra: connectM - (joinAlong - fromAlong), avoided })
}

/** Au moins la moitié de la route en moins, sans rallonger ni raccourcir plus qu'elle ne vaut. */
export const worthwhile = ({ before, after, extra, avoided }) =>
  after <= before - RELIEF_SHARE * avoided && Math.abs(extra) <= EXTRA_SHARE * avoided + EXTRA_M

// Au-delà, on n'est plus sur un chemin qu'on a quitté : on est ailleurs.
const MAX_LEAD_M = 400

/**
 * Rentrer au départ : le chemin le moins coûteux pour le profil jusqu'au seuil
 * de la porte — un raccord par la rue signalée pèse quatre cents fois sa
 * longueur, une départementale à 80 bien plus qu'une rue calme.
 *
 * Le seuil est rarement un carrefour : la boucle part du trottoir, au milieu de
 * la rue (`door.js`). Viser le carrefour le plus proche, c'était passer devant
 * la porte pour aller au coin, puis revenir. On vise le point de la rue
 * lui-même, par celui de ses deux bouts qui coûte le moins.
 */
function towardHome(area, graph, weights, source, home, { position, heading, geometry, lead, sport }) {
  const spot = nearestSpot(area, home[0], home[1])
  if (!spot) return null
  // La position a pu couper la même rue : la porte tombe alors sur l'une des
  // deux moitiés, et sa distance se compte depuis le bout de celle-ci.
  let e = spot.edge
  let offset = area.edgeLen[e] * spot.share
  const split = graph.door?.split
  if (split && split[0] === e && offset > graph.edgeLen[e]) {
    offset -= graph.edgeLen[e]
    e = split[1]
  }
  const tree = dijkstra(graph, source, weights)
  const length = graph.edgeLen[e]
  const share = length > 0 ? Math.min(1, offset / length) : 0
  const [a, b] = [graph.edgeA[e], graph.edgeB[e]]
  // Les sens uniques, comme dans `dijkstra` : 1 se prend depuis A, -1 depuis B.
  const sens = graph.edgeOneway[e]
  const viaA = sens < 0 ? INF : tree.cost[a] + weights[e] * share
  const viaB = sens > 0 ? INF : tree.cost[b] + weights[e] * (1 - share)
  if (viaA === INF && viaB === INF) return null
  const end = viaA <= viaB ? a : b
  const edges = reconstruct(tree, end)
  if (!edges) return null
  // La porte sur un carrefour : sa rue n'est pas à prendre, on y est.
  const lastM = end === a ? share * length : (1 - share) * length
  const onStreet = lastM > 1
  if (onStreet) edges.push(e)
  const best = { index: geometry.length - 1, connectM: tree.dist[end] + (onStreet ? lastM : 0) }
  return connection(graph, source, edges, best, {
    position, heading, geometry, lead, sport, home: true, lastM: onStreet ? lastM : null,
  })
}

// Ce que coûte un demi-tour dans le choix de la jonction, en mètres : à
// distance à peu près égale, on continue devant soi plutôt que de faire volte-
// face — mais on fait demi-tour quand c'est vraiment plus juste. Sur les mêmes
// 173 virages ratés, il reste 49 demi-tours ; à 250, des raccords de plus de deux
// kilomètres apparaissent pour éviter cent mètres de retour.
const TURN_BACK_COST_M = 200
const BEHIND_DEG = 110

/**
 * Les moitiés de rue qui partent derrière soi, depuis le seuil.
 *
 * Rien sans cap connu : on ne sait pas alors ce qui est devant.
 */
function behind(graph, node, heading) {
  const out = new Set()
  if (heading == null) return out
  for (let k = graph.adjOffset[node]; k < graph.adjOffset[node + 1]; k += 1) {
    const e = graph.adjEdges[k]
    if (e === graph.door?.connector) continue
    const [bearing] = headings(graph.coordsFrom(e, node))
    if (Math.abs(pymod(bearing - heading + 180, 360) - 180) > BEHIND_DEG) out.add(e)
  }
  return out
}

/**
 * Le point de la boucle au-delà duquel il faut la rejoindre.
 *
 * Un signalement qui tombe sur la suite du parcours — le portail qu'on vient de
 * trouver fermé — n'est contourné qu'à condition de rejoindre la boucle
 * **après** lui : la rejoindre avant, c'était y être renvoyé. On ne regarde que
 * les six cents mètres qui suivent : un vieux signalement à l'autre bout de la
 * boucle ne doit pas en faire sauter la moitié.
 */
function obstacleAlong(geometry, cumulative, fromAlong, blocked) {
  let beyond = -Infinity
  if (!blocked?.length) return beyond
  for (let i = 0; i < geometry.length; i += 1) {
    const along = cumulative[i]
    if (along < fromAlong - OBSTACLE_BEHIND_M) continue
    if (along > fromAlong + OBSTACLE_AHEAD_M) break
    if (blocked.some((p) => haversineM(p, geometry[i]) <= BLOCK_RADIUS_M)) beyond = Math.max(beyond, along)
  }
  return beyond
}

const OBSTACLE_AHEAD_M = 600
// Un peu en arrière aussi : on signale souvent l'obstacle après avoir
// rebroussé chemin, et « l'endroit où l'on a quitté le tracé » est alors en
// deçà de lui.
const OBSTACLE_BEHIND_M = 150

/**
 * Le raccord : sa géométrie, sa longueur et ses consignes.
 *
 * `lastM` : la dernière arête ne se prend que sur ce nombre de mètres — la rue
 * de la porte, jusqu'au seuil.
 */
function connection(graph, source, edges, best, { position, heading, geometry, lead, sport = 'run', home = false, lastM = null }) {
  const coords = [position]
  const sourceCoord = graph.node(source)
  if (lead > 1) coords.push(sourceCoord)
  let cursor = source
  edges.forEach((e, k) => {
    let c = graph.coordsFrom(e, cursor)
    if (lastM !== null && k === edges.length - 1) c = upTo(c, lastM)
    for (let i = 1; i < c.length; i += 1) coords.push(c[i])
    cursor = graph.other(e, cursor)
  })
  const goal = home ? 'rentrer' : 'rejoindre le parcours'
  const connectM = lead + best.connectM
  // L'allée jusqu'à la rue n'a pas de nom : c'est la rue qu'on nomme.
  const connector = graph.door?.connector
  const street = edges.find((e) => e !== connector)
  const firstRoad = street !== undefined ? graph.edgeName[street] : null
  // La direction se lit sur la rue, pas sur les quelques mètres pour l'atteindre.
  const onStreet = connector != null && edges[0] === connector ? coords.slice(1) : coords

  const steps = []
  if (coords.length >= 2 && connectM >= 10) {
    const [departure] = headings(onStreet.length >= 2 ? onStreet : coords)
    if (heading != null) {
      const angle = pymod(departure - heading + 180, 360) - 180
      const { turn, text } = turnOf(angle, firstRoad)
      steps.push(step(0, turn, `${text} pour ${goal}.`, coords[0], firstRoad))
    } else {
      const words = CARDINALS[Math.trunc(pymod(departure + 22.5, 360) / 45)]
      steps.push(step(0, 'start', `Pars vers ${words}${firstRoad ? ` sur ${firstRoad}` : ''} pour ${goal}.`, coords[0], firstRoad))
    }
    // Le virage sur la rue, au bout de l'allée, est celui que la première
    // consigne vient de dire : pas de seconde annonce trois mètres plus loin.
    const quiet = onStreet !== coords ? graph.door.node : null
    for (const s of withLandmarks(graph, source, edges, pathSteps(graph, source, edges, quiet, sport))) steps.push({ ...s, dist_m: Math.round((s.dist_m + lead) * 10) / 10 })
  }

  // La jonction elle-même : dans quel sens repartir sur la boucle.
  const finish = best.index === geometry.length - 1
  if (!finish) {
    const arrival = coords.length >= 2 ? headings(coords)[1] : heading
    const ahead = advanceAlong(geometry, best.index, 20)
    const onward = bearingDeg(geometry[best.index], ahead)
    const angle = arrival == null ? 0 : pymod(onward - arrival + 180, 360) - 180
    const { turn, text } = turnOf(angle)
    steps.push(
      step(
        Math.round(connectM * 10) / 10,
        turn,
        turn === 'straight' ? 'Tu retrouves le parcours. Continue tout droit' : `${text} : tu retrouves le parcours.`,
        geometry[best.index],
        null,
      ),
    )
  }

  const cand = new Candidate(edges, nodeSequence(graph, source, edges))
  measure(graph, source, cand, { night: false })
  const end = cand.segments.at(-1)
  if (lastM !== null && end) {
    end.lengthM -= graph.edgeLen[edges.at(-1)] - lastM
    end.coords = upTo(end.coords, end.lengthM)
  }
  return { coords, connectM, joinIndex: best.index, steps, cand }
}

const step = (distM, turn, text, [lon, lat], road) => ({
  dist_m: distM, turn, angle: 0, road, text, lon, lat, caution: false,
})

/** Le point situé `metres` plus loin sur la géométrie, depuis le sommet `index`. */
const advanceAlong = (geometry, index, metres) => upTo(geometry.slice(index), metres).at(-1)

/** Le début d'une ligne, sur `metres`, coupé au point exact ; toute la ligne si elle est plus courte. */
function upTo(line, metres) {
  const out = [line[0]]
  let left = metres
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1], line[i]]
    const d = haversineM(a, b)
    if (d >= left && d > 0) {
      const t = left / d
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      return out
    }
    out.push(b)
    left -= d
  }
  return out
}
