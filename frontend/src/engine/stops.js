// Une boucle qui passe par deux ou trois étapes choisies, et tient la distance.
//
// Propre à l'app, comme le point de passage unique. On cherche d'abord le
// meilleur ordre des étapes ; la distance qui manque se gagne ensuite par un ou
// deux coins libres, posés sur une ellipse entre deux étapes ; les formes les
// plus rondes se tracent en premier.

import { INF, dijkstra, nodeSequence } from './dijkstra'
import { Candidate, GOLDEN, RETURN_PENALTY, VIA_UTURN_PENALTY, keepSide, measure, passesBy, runLeg, trimSpurs } from './loops'

export const MAX_STOPS = 3
// Un chemin par les rues est plus long que la ligne droite.
const ROAD_OVER_STRAIGHT = 1.25
// Aussi loin qu'on cherche une rue autour d'un coin libre.
const CORNER_SNAP_M = 700
const LIMIT_SHARE = 1.2
// Un tirage s'arrête là dès qu'il tient une boucle : sans limite, la plus lente
// des 126 recherches mesurées prenait 11 s sur un PC.
const DRAW_BUDGET_MS = 800
const ORDERS_KEPT = 3
const TURNS = 12
const M_PER_DEG_LAT = 110_540

const permutations = (items) =>
  items.length < 2 ? [items] : items.flatMap((first, i) => permutations(items.filter((_, j) => j !== i)).map((rest) => [first, ...rest]))

/**
 * Les ordres possibles, du plus court au plus long, d'après les distances entre
 * le départ (rang 0) et les étapes. Un ordre et son inverse n'en font qu'un.
 */
export function bestOrders(between) {
  const n = between.length - 1
  return permutations(Array.from({ length: n }, (_, i) => i + 1))
    .filter((order) => n < 2 || order[0] < order[n - 1])
    .map((order) => {
      const tour = [0, ...order, 0]
      return { order, m: tour.slice(1).reduce((sum, to, i) => sum + between[tour[i]][to], 0) }
    })
    .filter(({ m }) => m < INF)
    .sort((a, b) => a.m - b.m)
}

/** Les distances par les rues entre le départ et les étapes, et les ordres possibles. */
export function stopOrders(graph, start, stops, weights, targetM) {
  const nodes = [start, ...stops]
  const between = nodes.map((from) => {
    const { dist } = dijkstra(graph, from, weights, { maxDist: targetM * LIMIT_SHARE, slack: 1 })
    return nodes.map((to) => (to === from ? 0 : dist[to]))
  })
  return { nodes, between, orders: bestOrders(between) }
}

const gap = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1])

/** `count` coins entre `a` et `b`, sur l'ellipse où le détour, à vol d'oiseau, mesure `length`. */
function cornersBetween(a, b, theta, count, length) {
  const half = gap(a, b) / 2
  const [ux, uy] = half > 0.5 ? [(b[0] - a[0]) / (2 * half), (b[1] - a[1]) / (2 * half)] : [1, 0]
  const side = Math.sin((theta * Math.PI) / 180) < 0 ? -1 : 1
  const place = (big) => {
    const small = Math.sqrt(Math.max(0, big * big - half * half))
    return (count === 1 ? [0] : [38, -38]).map((spread) => {
      const angle = ((theta + side * spread) * Math.PI) / 180
      const x = big * Math.cos(angle)
      const y = small * Math.sin(angle)
      return [(a[0] + b[0]) / 2 + x * ux - y * uy, (a[1] + b[1]) / 2 + x * uy + y * ux]
    })
  }
  const detour = (corners) => [...corners, b].reduce(([m, from], to) => [m + gap(from, to), to], [0, a])[0]
  let low = half + 1
  let high = Math.max(low * 2, length)
  for (let i = 0; i < 24; i += 1) {
    const mid = (low + high) / 2
    if (detour(place(mid)) < length) low = mid
    else high = mid
  }
  return place(high)
}

/** 1 pour un cercle, 0 pour un aller-retour, bas pour une forme qui se recoupe. */
function roundnessOf(points) {
  let area = 0
  let around = 0
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]
    area += p[0] * q[1] - q[0] * p[1]
    around += gap(p, q)
  })
  return around ? (2 * Math.PI * Math.abs(area)) / around ** 2 : 0
}

/** Les boucles qui passent par toutes les étapes — le pendant de `generateLoops`. */
export function generateStops(
  graph, start, targetM, profile,
  { stops, tolerance, variation = 0, maxCandidates = 24, terrain = null, climbFit = null, reuse = {}, timed = false, budgetMs = DRAW_BUDGET_MS },
) {
  const weights = profile.precompute(graph)
  const { nodes, between, orders } = stopOrders(graph, start, stops, weights, targetM)
  const low = targetM * (1 - tolerance)
  const high = targetM * (1 + tolerance)
  const keep = new Set(stops)
  const seen = (reuse.seen ??= new Set())
  const [lon0, lat0] = graph.node(start)
  const lonM = 111_320 * Math.cos((lat0 * Math.PI) / 180)
  const flat = (node) => {
    const [lon, lat] = graph.node(node)
    return [(lon - lon0) * lonM, (lat - lat0) * M_PER_DEG_LAT]
  }
  const lonLat = ([x, y]) => [lon0 + x / lonM, lat0 + y / M_PER_DEG_LAT]

  const trace = (sequence) => {
    const used = new Map()
    const edges = []
    for (let i = 1; i < sequence.length; i += 1) {
      const leg = runLeg(graph, sequence[i - 1], sequence[i], weights, profile, targetM * LIMIT_SHARE, used, null, null, null)
      if (!leg?.length) return null
      edges.push(...leg)
      for (const e of leg) used.set(e, RETURN_PENALTY)
      // D'une étape, on ne repart pas par la rue d'où l'on vient.
      if (keep.has(sequence[i])) used.set(leg[leg.length - 1], VIA_UTURN_PENALTY)
    }
    const trimmed = keepSide(graph, start, trimSpurs(graph, start, edges, weights, keep), profile)
    if (!trimmed.length) return null
    const cand = new Candidate(trimmed, nodeSequence(graph, start, trimmed))
    if (!stops.every((stop) => passesBy(graph, cand, stop))) return null
    measure(graph, start, cand, { night: profile.night })
    cand.shape = stops.length + 1
    if (timed && terrain) cand.slope = terrain.slope(cand.geometry)
    return cand
  }

  const out = []
  const plans = []
  for (const { order, m } of orders.slice(0, ORDERS_KEPT)) {
    if (m > high || m > orders[0].m * 1.3) continue
    const ranks = [0, ...order, 0]
    const sequence = ranks.map((i) => nodes[i])
    if (!seen.has(sequence.join())) {
      seen.add(sequence.join())
      const plain = trace(sequence)
      if (plain && plain.lengthM >= low && plain.lengthM <= high) out.push(plain)
    }
    const extra = targetM - m
    if (extra < targetM * 0.04) continue
    const points = sequence.map(flat)
    for (let leg = 0; leg < sequence.length - 1; leg += 1) {
      const length = (between[ranks[leg]][ranks[leg + 1]] + extra) / ROAD_OVER_STRAIGHT
      for (const count of extra > targetM * 0.3 ? [2, 1] : [1]) {
        for (let turn = 0; turn < TURNS; turn += 1) {
          const theta = (turn + ((variation * GOLDEN) % 1)) * (360 / TURNS)
          const shape = [...points.slice(0, leg + 1), ...cornersBetween(points[leg], points[leg + 1], theta, count, length), ...points.slice(leg + 1, -1)]
          let misfit = 0
          if (terrain && climbFit) {
            const heights = shape.map((p) => terrain.at(...lonLat(p)))
            const up = heights.reduce((sum, z, i) => sum + Math.max(0, heights[(i + 1) % heights.length] - z), 0)
            misfit = climbFit(up / (targetM / 1000))
          }
          plans.push({ sequence, points, leg, count, theta, length, round: roundnessOf(shape), misfit })
        }
      }
    }
  }
  plans.sort((a, b) => a.misfit - b.misfit || b.round - a.round)

  const end = performance.now() + budgetMs
  let traced = 0
  for (const { sequence, points, leg, count, theta, length: first } of plans) {
    if (traced >= maxCandidates || (out.length && performance.now() > end)) break
    let length = first
    let best = null
    let tried = false
    // Trop long ou trop court : le détour change de taille, trois fois au plus.
    for (let round = 0; round < 3; round += 1) {
      const corners = cornersBetween(points[leg], points[leg + 1], theta, count, length).map((p) => graph.nearestNode(...lonLat(p), CORNER_SNAP_M))
      if (corners.some((n) => n === null || n === start || keep.has(n)) || new Set(corners).size < corners.length) break
      const through = [...sequence.slice(0, leg + 1), ...corners, ...sequence.slice(leg + 1)]
      if (seen.has(through.join())) break
      seen.add(through.join())
      tried = true
      const cand = trace(through)
      if (!cand) break
      const off = cand.lengthM - targetM
      if (cand.lengthM >= low && cand.lengthM <= high && (!best || Math.abs(off) < Math.abs(best.lengthM - targetM))) best = cand
      if (Math.abs(off) <= (targetM * tolerance) / 2) break
      length = Math.max(length * 0.35, length - off / ROAD_OVER_STRAIGHT)
    }
    if (tried) traced += 1
    if (best) out.push(best)
  }
  return out
}
