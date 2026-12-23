/**
 * « Contourner » avant de partir : la même boucle, sans un de ses passages.
 *
 * En course (`reroute.js`), on part de là où l'on est ; ici, on peut quitter la
 * boucle à n'importe quel carrefour avant le passage et la rejoindre à n'importe
 * lequel après. On garde la paire qui coûte le moins au profil, la route murée,
 * en tenant la distance. Le reste de la boucle ne bouge pas : c'est elle
 * qu'on avait choisie.
 *
 * Propre à l'app : le moteur Python ne retouche pas une boucle.
 */

import { INF, dijkstra, nodeSequence, reconstruct } from './dijkstra'
import { haversineM } from './geo'
import { Candidate, RETURN_PENALTY, keepSide, measure, repeatLoop } from './loops'
import { isWatched, worthwhile } from './reroute'
import { gradeRoute } from './safety'
import { BLOCKED_FACTOR } from './weights'

// Jusqu'où, de chaque côté du passage, on accepte de quitter la boucle, et combien
// de carrefours on y essaie : un Dijkstra par carrefour de départ.
const REACH_M = 1500
const MAX_JUNCTIONS = 12
// Les plus prometteurs, mesurés pour de bon.
const MAX_TRIED = 40
// On a choisi cette boucle pour sa distance : le détour la tient à 15 % près, et
// un mètre d'écart compte double. Sans lui, couper la boucle en deux coûtait
// toujours moins que d'en faire le tour par la rue d'à côté.
const DRIFT_SHARE = 0.15
const FREE_DRIFT_M = 300
const DRIFT_WEIGHT = 2
// Passer à côté d'un endroit demandé, c'est encore y passer.
const NEAR_STOP_M = 60

/**
 * @param cand    la boucle, telle que la recherche ou `matcher.js` l'a mesurée
 * @param from,to le passage, en mètres depuis le départ
 * @param keep    `[lon, lat]` des endroits demandés, à ne pas sauter
 * @returns la nouvelle boucle, mesurée, ou `null` quand aucun chemin ne vaut mieux
 */
export function avoidPassage(graph, weights, start, cand, { from, to, profile, night = false, keep = [] }) {
  // Le même tour, plusieurs fois : on en corrige un, et on le répète.
  const repeated = cand.laps > 1 && !cand.lapBreaks.length
  const count = repeated ? cand.edges.length / cand.laps : cand.edges.length
  const base = new Candidate(cand.edges.slice(0, count), cand.nodes.slice(0, count + 1))
  measure(graph, start, base, { night })
  const { edges, nodes } = base
  const along = [0]
  for (const e of edges) along.push(along.at(-1) + graph.edgeLen[e])
  if (repeated) {
    const before = Math.floor((from + 1) / along[count]) * along[count]
    from -= before
    to = Math.min(to - before, along[count])
  }

  const middle = (i) => (along[i] + along[i + 1]) / 2
  const inside = edges.map((_, i) => i).filter((i) => middle(i) >= from && middle(i) <= to)
  if (!inside.length) return null
  const [first, last] = [inside[0], inside.at(-1) + 1]
  const avoided = along[last] - along[first]
  // Un « 8 » repasse au départ : le détour ne déborde pas d'une moitié sur l'autre.
  const breaks = cand.lapBreaks
  const low = Math.max(0, ...breaks.filter((b) => b <= first))
  const high = Math.min(count, ...breaks.filter((b) => b >= last))

  const was = { watched: watchedM(base, profile.sport), grade: gradeRoute(base.stats)[0] }
  const stops = keep.filter((p) => passesNear(base, p))
  const priceOf = (list) => list.reduce((sum, e) => sum + weights[e], 0)

  // La route murée, et le reste de la boucle cher à reprendre : repasser par une
  // rue déjà courue ne se fait que faute de mieux.
  const own = Float64Array.from(weights)
  for (const e of edges) own[e] = weights[e] * RETURN_PENALTY
  for (let k = first; k < last; k += 1) own[edges[k]] = weights[edges[k]] * BLOCKED_FACTOR

  const limit = Math.max(FREE_DRIFT_M, DRIFT_SHARE * along[count])
  const leaves = junctions(along, first, low, -1)
  const joins = junctions(along, last, high, 1)
  const pairs = []
  for (const i of leaves) {
    const tree = dijkstra(graph, nodes[i], own, { maxDist: 2 * REACH_M + avoided + limit, slack: 1 })
    for (const j of joins) {
      const d = tree.dist[nodes[j]]
      if (nodes[i] === nodes[j] || d === INF) continue
      const extra = d - (along[j] - along[i])
      if (Math.abs(extra) > limit) continue
      const kept = priceOf(edges.slice(i, first)) + priceOf(edges.slice(last, j))
      pairs.push({ i, j, tree, price: tree.cost[nodes[j]] - kept + DRIFT_WEIGHT * Math.abs(extra) })
    }
  }
  pairs.sort((a, b) => a.price - b.price)

  let best = null
  for (const { i, j, tree } of pairs.slice(0, MAX_TRIED)) {
    const path = reconstruct(tree, nodes[j])
    // Repartir par où l'on arrive : l'aller-retour qu'un autre carrefour évite.
    if (!path?.length || path[0] === edges[i - 1] || path.at(-1) === edges[j]) continue
    const joined = keepSide(graph, nodes[i], path, profile)
    const list = [...edges.slice(0, i), ...joined, ...edges.slice(j)]
    const next = new Candidate(list, nodeSequence(graph, start, list))
    measure(graph, start, next, { night })
    const extra = next.distanceM - base.distanceM
    if (!worthwhile({ before: was.watched, after: watchedM(next, profile.sport), extra, avoided })) continue
    if (gradeRoute(next.stats)[0] > was.grade || !stops.every((p) => passesNear(next, p))) continue
    next.lapBreaks = breaks.map((b) => (b >= j ? b + joined.length - (j - i) : b))
    best = next
    break
  }
  if (!best) return null
  const found = repeated ? repeatLoop(graph, start, best, cand.laps) : best
  if (breaks.length) found.laps = cand.laps
  found.reversed = cand.reversed
  return found
}

/** Les carrefours de la boucle en s'éloignant du passage, de plus en plus espacés. */
function junctions(along, from, end, way) {
  const out = [from]
  for (let k = from; k !== end && out.length < MAX_JUNCTIONS; ) {
    k += way
    const away = Math.abs(along[k] - along[from])
    if (away > REACH_M) break
    if (away - Math.abs(along[out.at(-1)] - along[from]) >= away / 6) out.push(k)
  }
  return out
}

const watchedM = (cand, sport) => cand.segments.reduce((m, s) => m + (isWatched(s, sport) ? s.lengthM : 0), 0)

const passesNear = (cand, p) => cand.geometry.some((q) => haversineM(p, q) <= NEAR_STOP_M)
