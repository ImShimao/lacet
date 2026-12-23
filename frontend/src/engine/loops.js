// Génération de boucles — portage fidèle de `backend/app/routing/loops.py`.
//
// « Une boucle est un polygone dont le départ est un sommet. » Tout le
// raisonnement — placement des sommets par le théorème de l'angle inscrit,
// zone centrale interdite, couloir de progression, passes d'ajustement — est
// expliqué dans le module Python, qui fait foi.

import { astar, dijkstra, INF, nodeSequence, reconstruct } from './dijkstra'
import { backtrackShare, bearingDeg, haversineM, roundness } from './geo'
import { degrees, pyfloordiv, pymod, pyMax, pyMin, pyRoundInt, pySum, radians } from './py'
import { EXPOSED_RISK, FAST_RISK, RouteStats, unlitLength } from './safety'

export const RETURN_PENALTY = 6
const SHAPES = [3, 4, 5, 6]
const ORIENTATIONS = 12
// Orientations essayées quand le relief est connu — voir `TERRAIN_DENSITY` en Python.
const TERRAIN_DENSITY = 3
const MAX_ATTEMPTS = 3
const ENOUGH_IN_RANGE = 8
const CORE_CLEARANCE = 0.75
const RETURN_EPSILON = 1.25
const LEG_MAX_SHARE = 0.7

const FINE_SECTORS = 72
const FINE_WIDTH = 360 / FINE_SECTORS
const BAND_RATIO = 0.06
const W_RADIUS = 3
const W_ANGLE = 1.4
const W_QUALITY = 1.2
const ANGLE_TOLERANCE = 0.25
const SPAN_MIN = 0.55
const SPAN_MAX = 1.3
const SWEEP_MARGIN_DEG = 30
const RADIUS_TOLERANCE = 0.35
// Terrain « Route » : voir `ROAD_QUALITY_CAP` dans `loops.py`.
const ROAD_QUALITY_CAP = 3
const CORE_RADIUS_BUCKET_M = 50
// La direction demandée dans les filtres : une boucle part « vers le nord »
// quand son centre de gravité tombe à moins de 45° du nord. Un huitième de tour
// de chaque côté : deux directions voisines se recouvrent de moitié, et aucune
// boucle ne tombe entre deux. Propre à l'app : Python ne connaît pas de
// direction imposée.
export const HEADING_WINDOW_DEG = 45

// Jusqu'où l'arbre des départs doit porter pour atteindre un point de passage,
// en multiple de sa distance à vol d'oiseau : les rues font des détours.
const VIA_REACH = 1.8
// Ce que coûte, juste après le point de passage, de repartir par la rue
// d'arrivée : de quoi préférer n'importe quel détour raisonnable.
export const VIA_UTURN_PENALTY = 1000
// Assez près pour dire qu'on y est passé : le bout d'une impasse courte.
const VIA_NEAR_M = 60

/** Écart entre deux caps, en degrés, de 0 à 180. */
export const bearingGap = (a, b) => Math.abs(pymod(a - b + 180, 360) - 180)

/** `int(a // b)` */
const floorInt = (a, b) => Math.trunc(pyfloordiv(a, b))

export function nodeSectors(graph, start) {
  const slon = graph.nodeLon[start]
  const slat = graph.nodeLat[start]
  const kx = Math.cos(radians(slat))
  const inv = FINE_SECTORS / 360
  const out = new Uint8Array(graph.nodeCount)
  for (let i = 0; i < out.length; i += 1) {
    const angle = degrees(Math.atan2((graph.nodeLon[i] - slon) * kx, graph.nodeLat[i] - slat))
    out[i] = pymod(Math.trunc(pymod(angle, 360) * inv), FINE_SECTORS)
  }
  return out
}

export function sweepGate(fromDeg, toDeg, margin = SWEEP_MARGIN_DEG) {
  const span = pymod(toDeg - fromDeg, 360)
  const lo = fromDeg - margin
  const total = span + 2 * margin
  const allowed = new Uint8Array(FINE_SECTORS)
  const steps = Math.trunc(total / FINE_WIDTH) + 2
  const base = floorInt(lo, FINE_WIDTH)
  for (let k = 0; k < steps; k += 1) allowed[pymod(base + k, FINE_SECTORS)] = 1
  return allowed
}

export function waypointPlan(m, perimeterM) {
  const step = 180 / m
  const scale = perimeterM / (m * Math.sin(Math.PI / m))
  const out = []
  for (let k = 1; k < m; k += 1) out.push([(k - 1) * step, scale * Math.sin((k * Math.PI) / m)])
  return out
}

// Une boucle étirée — voir `STRETCH` et `stretched_plan` en Python.
const STRETCH = 0.4
const STRETCH_SHAPES = [3, 4]

export function stretchedPlan(m, perimeterM) {
  const plan = waypointPlan(m, perimeterM)
  const axis = plan[plan.length - 1][0] / 2
  const points = plan.map(([offset, distance]) => {
    const a = radians(offset - axis)
    return [distance * Math.cos(a), distance * Math.sin(a) * STRETCH]
  })
  const ring = [[0, 0], ...points, [0, 0]]
  let length = 0
  for (let i = 1; i < ring.length; i += 1) {
    const dx = ring[i][0] - ring[i - 1][0]
    const dy = ring[i][1] - ring[i - 1][1]
    length += Math.sqrt(dx * dx + dy * dy)
  }
  const grow = perimeterM / length
  const angles = points.map(([x, y]) => degrees(Math.atan2(y, x)))
  return points.map(([x, y], i) => [angles[i] - angles[0], Math.sqrt(x * x + y * y) * grow])
}

/** Jusqu'où l'on s'éloigne du départ, en part de la longueur — `reach_share`. */
export function reachShare(cand) {
  if (!cand.geometry.length || cand.distanceM <= 0) return 0
  let far = 0
  for (const p of cand.geometry) far = Math.max(far, haversineM(cand.geometry[0], p))
  return far / cand.distanceM
}

export class Candidate {
  constructor(edges, nodes) {
    this.edges = edges
    this.nodes = nodes
    this.geometry = []
    this.segments = []
    this.crossings = []
    this.stats = null
    this.bearing = 0
    this.roundness = 0
    this.backtrack = 0
    this.knots = 0
    this.shape = 0
    this.laps = 1
    // Où commence chaque tour après le premier, en rang d'arête — seulement
    // pour un « 8 » (`figureEight`) ; vide pour une boucle répétée.
    this.lapBreaks = []
    // Ce que la pente ajoute à la durée ; 1 quand on a demandé une distance.
    this.slope = 1
    this._edgeSet = null
  }

  get distanceM() {
    return this.stats ? this.stats.distanceM : 0
  }

  /** La longueur à plat qui demande le même temps, comparée à la cible — `length_m`. */
  get lengthM() {
    return this.distanceM * this.slope
  }

  get edgeSet() {
    if (this._edgeSet === null) this._edgeSet = new Set(this.edges)
    return this._edgeSet
  }
}

class VertexIndex {
  constructor(graph, start, outbound, bandM, minDistM, maxDistM, qualityCap = null) {
    this.bandM = bandM
    const startCoord = graph.node(start)
    const cells = new Map()
    const { dist, cost } = outbound
    let bestQuality = INF

    for (const node of outbound.reached) {
      const d = dist[node]
      if (d < minDistM || d > maxDistM) continue
      const quality = cost[node] / d
      if (quality < bestQuality) bestQuality = quality
      const b = bearingDeg(startCoord, graph.node(node))
      const sector = pymod(floorInt(b, FINE_WIDTH), FINE_SECTORS)
      const key = floorInt(d, bandM) * FINE_SECTORS + sector
      const current = cells.get(key)
      if (current === undefined || quality < current[3]) cells.set(key, [node, d, b, quality])
    }

    this.bestQuality = bestQuality < INF ? bestQuality : 1
    if (qualityCap !== null) {
      const ceiling = this.bestQuality * qualityCap
      for (const [key, cell] of cells) if (cell[3] > ceiling) cells.delete(key)
    }
    this.cells = cells
  }

  get empty() {
    return this.cells.size === 0
  }

  pick(angle, radiusM, maxAngleDev, taken) {
    const lo = radiusM * (1 - RADIUS_TOLERANCE)
    const hi = radiusM * (1 + RADIUS_TOLERANCE)
    const bandLo = floorInt(lo, this.bandM)
    const bandHi = floorInt(hi, this.bandM)
    const fineSpan = floorInt(maxAngleDev, FINE_WIDTH) + 1
    const centre = pymod(floorInt(angle, FINE_WIDTH), FINE_SECTORS)

    let best = null
    let bestPenalty = INF

    for (let df = -fineSpan; df <= fineSpan; df += 1) {
      const fine = pymod(centre + df, FINE_SECTORS)
      for (let band = bandLo; band <= bandHi; band += 1) {
        const entry = this.cells.get(band * FINE_SECTORS + fine)
        if (entry === undefined) continue
        const [node, d, bearing, quality] = entry
        if (taken.has(node)) continue

        const angErr = Math.abs(pymod(bearing - angle + 180, 360) - 180)
        if (angErr > maxAngleDev) continue
        const radErr = (d - radiusM) / radiusM
        const a = angErr / maxAngleDev

        const penalty =
          W_RADIUS * radErr * radErr +
          W_ANGLE * (a * a) +
          W_QUALITY * Math.max(0, quality / this.bestQuality - 1)
        if (penalty < bestPenalty) {
          bestPenalty = penalty
          best = [node, d, bearing]
        }
      }
    }
    return best
  }
}

// Rotation des polygones d'un essai à l'autre, en fraction du pas entre deux
// orientations. Le nombre d'or étale les rotations successives sans jamais
// retomber sur un angle déjà essayé — un pas fixe reviendrait au départ.
export const GOLDEN = 0.6180339887498949

/**
 * `reuse` : ce qu'un tirage laisse au suivant, propre à l'app — l'échelle à
 * laquelle il a fini, et les polygones déjà tracés (leurs sommets). Les mêmes
 * sommets donnent la même boucle : un tirage tourné qui retombe dessus ne la
 * retrace pas, et garde sa place pour une boucle neuve. Rempli à la fin de
 * l'appel seulement : le premier tirage reste celui du moteur Python.
 *
 * `variation` : 0 pour la recherche ordinaire — identique au moteur Python. Au-delà,
 * les polygones tournent d'un cran fractionnaire : les sommets visés changent,
 * donc les boucles aussi. C'est ce que demande « Régénérer d'autres boucles »,
 * qui relançait jusque-là exactement le même calcul.
 *
 * `terrain`, `climbFit` : le relief de la zone, et ce que vaut un polygone selon
 * ce qu'il monte au moins — voir `generate_loops` en Python.
 *
 * `heading` : `null` pour la recherche ordinaire. Un cap, et tous les polygones
 * se serrent dans les ±45° autour de lui au lieu de faire le tour du départ ;
 * seules restent les boucles dont le centre de gravité y tombe — la direction
 * qu'affichent les cartes. Un sur quatre seulement des polygones ordinaires
 * visait ce côté-là : les filtrer après coup aurait laissé deux ou trois
 * boucles là où on en demande cinq.
 */
// Boucles brutes, non filtrées : le tri se fait ailleurs.
export function generateLoops(
  graph,
  start,
  targetM,
  profile,
  {
    sectors = 12, maxCandidates = 24, tolerance = 0.1, variation = 0, terrain = null, climbFit = null, heading = null,
    reuse = null, via = null, stretched = false, timed = false,
  } = {},
) {
  // La cible vient d'une durée : chaque boucle se mesure pente comprise.
  const slopes = timed ? terrain : null
  const phase = variation ? (variation * GOLDEN) % 1 : 0
  const collected = []
  let scale = reuse?.scale ?? 1
  const traced = new Set()
  const lo = targetM * (1 - tolerance)
  const hi = targetM * (1 + tolerance)

  const weights = profile.precompute(graph)
  const orientations = Math.max(3, Math.min(ORIENTATIONS, Math.trunc(sectors / 2)))
  const tree = new OutboundTree(graph, start, weights)

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    // Un point de passage oriente les polygones vers lui, comme une direction :
    // c'est de ce côté-là que la boucle a une chance de l'attraper.
    const batch = generateOnce(
      graph, start, targetM, profile, weights, tree, scale, orientations, maxCandidates, phase, terrain, climbFit,
      via ? via.bearing : heading, reuse?.seen ?? null, traced, via, stretched,
    )
    if (slopes) for (const cand of batch) cand.slope = slopes.slope(cand.geometry)
    if (via) collected.push(...batch.filter((c) => passesBy(graph, c, via.node)))
    else if (heading === null) collected.push(...batch)
    else collected.push(...batch.filter((c) => bearingGap(c.bearing, heading) <= HEADING_WINDOW_DEG))

    let usable = 0
    for (const c of collected) if (c.stats && lo <= c.lengthM && c.lengthM <= hi) usable += 1
    if (usable >= ENOUGH_IN_RANGE) break

    if (!batch.length) {
      scale *= 1.3
      continue
    }

    const distances = batch.filter((c) => c.stats).map((c) => c.lengthM)
    distances.sort((a, b) => a - b)
    const median = distances[Math.trunc(distances.length / 2)]
    if (median <= 0) break
    scale *= Math.max(0.6, Math.min(1.7, targetM / median))
  }
  if (reuse) {
    reuse.scale = scale
    reuse.seen ??= new Set()
    for (const signature of traced) reuse.seen.add(signature)
  }
  for (const cand of collected) {
    const edges = cutKnots(graph, start, cand.edges, (targetM * (1 - tolerance / 2)) / cand.slope, targetM * KNOT_MAX_SHARE)
    if (edges.length === cand.edges.length) continue
    const cut = new Candidate(edges, nodeSequence(graph, start, edges))
    // Le point de passage demandé, propre à l'app, n'est jamais coupé.
    if (via && !passesBy(graph, cut, via.node)) continue
    cand.edges = cut.edges
    cand.nodes = cut.nodes
    cand._edgeSet = null
    measure(graph, start, cand, { night: profile.night })
    if (slopes) cand.slope = slopes.slope(cand.geometry)
  }
  return collected
}

class OutboundTree {
  constructor(graph, start, weights) {
    this.graph = graph
    this.start = start
    this.weights = weights
    this.reach = 0
    this.sectorTable = null
    this.result = null
  }

  sectors() {
    if (this.sectorTable === null) this.sectorTable = nodeSectors(this.graph, this.start)
    return this.sectorTable
  }

  forRadius(radiusM) {
    const needed = radiusM * (1 + RADIUS_TOLERANCE) + 50
    if (this.result === null || needed > this.reach) {
      this.reach = needed * 1.15
      this.result = dijkstra(this.graph, this.start, this.weights, { maxDist: this.reach, slack: 1 })
    }
    return this.result
  }
}

function generateOnce(
  graph, start, targetM, profile, weights, tree, scale, orientations, maxCandidates, phase = 0, terrain = null, climbFit = null,
  heading = null, seen = null, traced = null, via = null, stretched = false,
) {
  const shapes = stretched ? STRETCH_SHAPES : SHAPES
  const planOf = stretched ? stretchedPlan : waypointPlan
  const plans = new Map(shapes.map((m) => [m, planOf(m, targetM * scale)]))
  const allDistances = []
  for (const plan of plans.values()) for (const [, d] of plan) allDistances.push(d)

  const farthest = pyMax(allDistances)
  // L'arbre des départs doit atteindre le point de passage, où qu'il soit.
  const outbound = tree.forRadius(via ? Math.max(farthest, via.straightM * VIA_REACH) : farthest)
  const viaVertex = via ? [via.node, outbound.dist[via.node], via.bearing] : null
  if (viaVertex && !(viaVertex[1] < INF)) return []

  const closest = pyMin(allDistances)
  const index = new VertexIndex(
    graph, start, outbound,
    Math.max(25, closest * BAND_RATIO),
    closest * (1 - RADIUS_TOLERANCE),
    farthest * (1 + RADIUS_TOLERANCE),
    profile.surface === 'road' ? ROAD_QUALITY_CAP : null,
  )
  if (index.empty) {
    return fallbackOutAndBack(graph, start, outbound, weights, profile, targetM, scale, maxCandidates)
  }

  let candidates = []
  const coreMemo = new Map()
  const signatures = new Set()
  const nodeSector = tree.sectors()

  // Tous les polygones d'abord, rangés ; on ne trace qu'ensuite — voir
  // `_generate_once` en Python.
  const density = terrain !== null && climbFit !== null ? TERRAIN_DENSITY : 1
  const zStart = density > 1 ? terrain.at(graph.nodeLon[start], graph.nodeLat[start]) : 0
  const polygons = []
  shapes.forEach((m, shapeRank) => {
    const plan = plans.get(m)
    const step = stretched ? plan[1][0] : 180 / m
    const maxDev = step * ANGLE_TOLERANCE
    for (let k = 0; k < orientations * density; k += 1) {
      const theta =
        heading === null
          ? ((k / density + phase) * 360) / orientations
          : facingTheta(heading, plan, (k / density + phase + 0.5) / orientations)
      const picked = pickVertices(index, plan, theta, maxDev)
      const vertices = picked && viaVertex ? threadVia(picked, viaVertex, step) : picked
      if (vertices === null) continue
      const fit = density > 1 ? climbFit(leastClimb(graph, terrain, zStart, vertices) / (targetM / 1000)) : 0
      polygons.push({ fit, extra: k % density !== 0 ? 1 : 0, shapeRank, k, vertices })
    }
  })
  polygons.sort((a, b) => a.fit - b.fit || a.extra - b.extra || a.shapeRank - b.shapeRank || a.k - b.k)

  for (const { shapeRank, vertices } of polygons) {
    if (candidates.length >= maxCandidates) break

    const signature = vertices.map((v) => v[0]).join(',')
    if (signatures.has(signature) || seen?.has(signature)) continue
    signatures.add(signature)
    traced?.add(signature)

    const cand = buildPolygon(graph, start, vertices, outbound, weights, profile, targetM, nodeSector, coreMemo, via?.node)
    if (cand !== null) {
      cand.shape = shapes[shapeRank]
      candidates.push(cand)
    }
  }

  if (!candidates.length) {
    candidates = fallbackOutAndBack(graph, start, outbound, weights, profile, targetM, scale, maxCandidates)
  }
  return candidates
}

/**
 * L'orientation d'un polygone tourné vers `heading`, `share` (de 0 à 1) le
 * plaçant d'un bord à l'autre de la fenêtre de ±45°.
 *
 * `theta` est le cap du premier sommet ; l'axe du polygone — du départ à son
 * centre de gravité — est à mi-chemin du dernier.
 */
function facingTheta(heading, plan, share) {
  return heading - plan[plan.length - 1][0] / 2 + (pymod(share, 1) * 2 - 1) * HEADING_WINDOW_DEG
}

/** Ce qu'un polygone fera monter au moins — voir `_least_climb` en Python. */
function leastClimb(graph, terrain, zStart, vertices) {
  let total = 0
  let prev = zStart
  for (const [node] of vertices) {
    const z = terrain.at(graph.nodeLon[node], graph.nodeLat[node])
    total += Math.max(0, z - prev)
    prev = z
  }
  return total + Math.max(0, zStart - prev)
}

function pickVertices(index, plan, theta, maxDev) {
  const vertices = []
  const taken = new Set()
  for (const [offset, distance] of plan) {
    const angle = pymod(theta + offset, 360)
    const found = index.pick(angle, distance, maxDev, taken)
    if (found === null) return null
    taken.add(found[0])
    vertices.push(found)
  }

  const ideal = plan.length > 1 ? plan[1][0] - plan[0][0] : 0
  for (let i = 0; i < vertices.length - 1; i += 1) {
    const span = pymod(vertices[i + 1][2] - vertices[i][2], 360)
    if (!(ideal * SPAN_MIN <= span && span <= ideal * SPAN_MAX)) return null
  }
  return vertices
}

/**
 * Le point de passage pris parmi les sommets d'un polygone, à sa place dans
 * l'ordre des caps : il remplace le sommet qu'il côtoie, ou s'ajoute entre
 * deux. Hors de l'éventail du polygone, il y ferait une pointe — on renonce.
 *
 * Propre à l'app, comme `heading` : Python ne connaît pas de point de passage.
 */
export function threadVia(vertices, via, step) {
  if (vertices.some(([node]) => node === via[0])) return vertices
  const first = vertices[0][2]
  const rel = (b) => pymod(b - first + SWEEP_MARGIN_DEG, 360) - SWEEP_MARGIN_DEG
  const r = rel(via[2])
  if (r > rel(vertices[vertices.length - 1][2]) + SWEEP_MARGIN_DEG) return null
  let nearest = 0
  for (let i = 1; i < vertices.length; i += 1) {
    if (Math.abs(rel(vertices[i][2]) - r) < Math.abs(rel(vertices[nearest][2]) - r)) nearest = i
  }
  const out = [...vertices]
  if (Math.abs(rel(vertices[nearest][2]) - r) < step / 2) {
    out[nearest] = via
    return out
  }
  const at = out.findIndex((v) => rel(v[2]) > r)
  out.splice(at < 0 ? out.length : at, 0, via)
  return out
}

function buildPolygon(graph, start, vertices, outbound, weights, profile, targetM, nodeSector, coreMemo, viaNode = null) {
  for (const clearance of [CORE_CLEARANCE, CORE_CLEARANCE * 0.5, 0]) {
    const edges = chainLegs(graph, start, vertices, outbound, weights, profile, targetM, clearance, nodeSector, coreMemo, viaNode)
    if (edges) {
      const cand = new Candidate(edges, nodeSequence(graph, start, edges))
      measure(graph, start, cand, { night: profile.night })
      return cand
    }
  }
  return null
}

function chainLegs(graph, start, vertices, outbound, weights, profile, targetM, clearance, nodeSector, coreMemo, viaNode = null) {
  const first = vertices[0][0]
  const leg = reconstruct(outbound, first)
  if (!leg || !leg.length) return null

  const edges = [...leg]
  const used = new Map()
  for (const e of leg) used.set(e, RETURN_PENALTY)
  // Arrivé au point de passage, on n'en repart pas par la rue d'où l'on
  // vient : chaque tronçon est calculé à part, et le suivant y faisait souvent
  // demi-tour — l'aller-retour, rogné ensuite (`trimSpurs`), emportait le point
  // avec lui.
  const arrived = (piece, node) => {
    if (node === viaNode) used.set(piece[piece.length - 1], VIA_UTURN_PENALTY)
  }
  arrived(leg, first)

  const core = clearance > 0 ? coreNodes(outbound, vertices[0][1] * clearance, coreMemo) : null
  const legLimit = targetM * LEG_MAX_SHARE

  let cursor = first
  let cursorBearing = vertices[0][2]
  for (let i = 1; i < vertices.length; i += 1) {
    const [node, , bearing] = vertices[i]
    const gate = clearance > 0 ? sweepGate(cursorBearing, bearing) : null
    const piece = runLeg(graph, cursor, node, weights, profile, legLimit, used, core, nodeSector, gate)
    if (!piece || !piece.length) return null
    edges.push(...piece)
    for (const e of piece) used.set(e, RETURN_PENALTY)
    arrived(piece, node)
    cursor = node
    cursorBearing = bearing
  }

  const closing = runLeg(graph, cursor, start, weights, profile, legLimit, used, null, null, null)
  if (!closing || !closing.length) return null
  edges.push(...closing)

  const trimmed = keepSide(graph, start, trimSpurs(graph, start, edges, weights, viaNode), profile)
  return trimmed.length ? trimmed : null
}

// Plus long, ce n'est plus un petit rond mais un lobe de la boucle — voir
// `KNOT_MAX_SHARE` en Python.
const KNOT_MAX_SHARE = 0.15
const KNOT_NATURE_MARGIN = 0.25
const OFF_ROAD = new Set(['gravel', 'trail'])

/**
 * Coupe les petits ronds : la portion qui ramène à un carrefour déjà passé, tant
 * que la boucle garde au moins `floorM` — voir `cut_knots`. Un rond
 * nettement plus « nature » que la boucle, le tour d'un étang, reste.
 */
export function cutKnots(graph, start, edges, floorM, maxM) {
  const out = []
  const nodes = [start]
  const along = [0]
  let left = pySum(edges.map((e) => graph.edgeLen[e]))
  const offRoad = edges.map((e) => (OFF_ROAD.has(graph.edgeSafety[e].surface) ? graph.edgeLen[e] : 0))
  const share = left ? pySum(offRoad) / left : 0
  const nature = [0]
  for (const [i, e] of edges.entries()) {
    const node = graph.other(e, nodes[nodes.length - 1])
    const reach = along[along.length - 1] + graph.edgeLen[e]
    const green = nature[nature.length - 1] + offRoad[i]
    let k = nodes.length - 1
    while (k > 0 && reach - along[k] <= maxM && nodes[k] !== node) k -= 1
    const knot = reach - along[k]
    if (k > 0 && nodes[k] === node && knot <= maxM && left - knot >= floorM && green - nature[k] <= (share + KNOT_NATURE_MARGIN) * knot) {
      out.length = k
      nodes.length = k + 1
      along.length = k + 1
      nature.length = k + 1
      left -= knot
    } else {
      out.push(e)
      nodes.push(node)
      along.push(reach)
      nature.push(green)
    }
  }
  return out
}

/**
 * La boucle passe-t-elle par le point demandé ? Par lui, ou à deux pas : au
 * bout d'une impasse, l'aller-retour jusqu'au point est rogné (`trimSpurs`), et
 * la boucle s'arrête à l'entrée de l'impasse.
 */
export function passesBy(graph, cand, node) {
  const target = graph.node(node)
  return cand.nodes.some((n) => n === node || haversineM(graph.node(n), target) <= VIA_NEAR_M)
}

// Plus court que ça, un retour au même carrefour est une épingle ou un lasso —
// voir `SPUR_MAX_M` en Python.
const SPUR_MAX_M = 150
// Deux nœuds qu'une arête plus courte que ça relie sont le même carrefour —
// voir `SAME_SPOT_M` en Python.
const SAME_SPOT_M = 10

/**
 * Supprime les allers-retours et les détours qui ramènent au même carrefour, ou
 * à deux pas, en moins de `SPUR_MAX_M` — voir `_trim_spurs`. `keep` : un nœud à
 * ne pas rogner, le point par lequel l'utilisateur a demandé de passer, ou
 * l'ensemble de ses étapes — d'où l'on peut alors faire demi-tour, au bout d'une
 * impasse (propre à l'app).
 */
export function trimSpurs(graph, start, edges, weights, keep = null) {
  const stops = keep instanceof Set ? keep : null
  const kept = stops ? (n) => stops.has(n) : (n) => n === keep
  const out = []
  const nodes = [start]
  const along = [0]
  const paid = [0]
  for (const e of edges) {
    if (out.length && out[out.length - 1] === e && !stops?.has(nodes[nodes.length - 1])) {
      out.pop()
      nodes.pop()
      along.pop()
      paid.pop()
      continue
    }
    const node = graph.other(e, nodes[nodes.length - 1])
    const reach = along[along.length - 1] + graph.edgeLen[e]
    const cost = paid[paid.length - 1] + weights[e]
    let k = nodes.length - 1
    let link = null
    while (k >= 0 && reach - along[k] < SPUR_MAX_M && nodes[k] !== node) {
      // L'arête prise elle-même n'est jamais moins chère qu'elle-même.
      link = sameSpot(graph, nodes[k], node, weights, cost - paid[k])
      if (link !== null) break
      k -= 1
    }
    if (k >= 0 && reach - along[k] < SPUR_MAX_M && (keep === null || !nodes.slice(k + 1).some(kept))) {
      out.length = k
      nodes.length = k + 1
      along.length = k + 1
      paid.length = k + 1
      if (link !== null) {
        out.push(link)
        nodes.push(node)
        along.push(along[k] + graph.edgeLen[link])
        paid.push(paid[k] + weights[link])
      }
    } else {
      out.push(e)
      nodes.push(node)
      along.push(reach)
      paid.push(cost)
    }
  }
  return out
}

/** L'arête de moins de `SAME_SPOT_M` de `source` à `target`, moins chère que `detour` — `_same_spot`. */
function sameSpot(graph, source, target, weights, detour) {
  for (let k = graph.adjOffset[source]; k < graph.adjOffset[source + 1]; k += 1) {
    const e = graph.adjEdges[k]
    const sens = graph.edgeOneway[e]
    if (
      graph.other(e, source) === target &&
      graph.edgeLen[e] <= SAME_SPOT_M &&
      weights[e] < detour &&
      !(sens && (graph.edgeA[e] === source) !== sens > 0)
    ) {
      return e
    }
  }
  return null
}

// Jusqu'où l'on allonge le tour d'un rond-point pour le faire du bon côté —
// voir `SIDE_RING_RATIO` en Python.
const SIDE_RING_RATIO = 1.6
// …ou de quelques pas, sur un petit rond-point — voir `SIDE_RING_EXTRA_M`.
const SIDE_RING_EXTRA_M = 20

/**
 * Fait le tour des ronds-points du côté où l'on court — voir `keep_side`.
 * L'anneau suivi dans son sens garde à droite, remonté il garde à gauche.
 */
export function keepSide(graph, start, edges, profile) {
  if (profile.sport === 'bike' || (profile.side !== 'right' && profile.side !== 'left')) return edges
  const forward = profile.side === 'right'
  const ring = graph.edgeRing
  const out = []
  let cursor = start
  let i = 0
  while (i < edges.length) {
    if (!ring[edges[i]]) {
      out.push(edges[i])
      cursor = graph.other(edges[i], cursor)
      i += 1
      continue
    }
    const entry = cursor
    let j = i
    let length = 0
    let wrong = false
    while (j < edges.length && ring[edges[j]]) {
      if ((graph.edgeA[edges[j]] === cursor) !== forward) wrong = true
      length += graph.edgeLen[edges[j]]
      cursor = graph.other(edges[j], cursor)
      j += 1
    }
    const arc = wrong ? ringArc(graph, entry, cursor, forward, pyMax([length * SIDE_RING_RATIO, length + SIDE_RING_EXTRA_M])) : null
    out.push(...(arc ?? edges.slice(i, j)))
    i = j
  }
  return out
}

/** L'anneau de `source` à `target` dans un seul sens, ou `null` au-delà de `limitM`. */
function ringArc(graph, source, target, forward, limitM) {
  const arc = []
  let node = source
  let length = 0
  while (node !== target || !arc.length) {
    let step = -1
    for (let k = graph.adjOffset[node]; k < graph.adjOffset[node + 1]; k += 1) {
      const e = graph.adjEdges[k]
      if (graph.edgeRing[e] && (forward ? graph.edgeA[e] : graph.edgeB[e]) === node) {
        step = e
        break
      }
    }
    if (step < 0) return null
    length += graph.edgeLen[step]
    if (length > limitM) return null
    arc.push(step)
    node = graph.other(step, node)
  }
  return arc
}

function coreNodes(outbound, radiusM, memo) {
  if (radiusM <= 0) return []
  const key = pyRoundInt(radiusM / CORE_RADIUS_BUCKET_M)
  const cached = memo.get(key)
  if (cached !== undefined) return cached

  const bucket = key * CORE_RADIUS_BUCKET_M
  const inside = []
  for (const node of outbound.reached) if (outbound.dist[node] <= bucket) inside.push(node)
  memo.set(key, inside)
  return inside
}

export function runLeg(graph, source, target, weights, profile, limitM, penalties, blocked, nodeSector, gate) {
  const result = astar(graph, source, target, weights, {
    minFactor: profile.minFactor,
    maxDist: limitM,
    penalties,
    blocked,
    sector: nodeSector,
    allowed: gate,
    epsilon: RETURN_EPSILON,
  })
  return reconstruct(result, target)
}

function fallbackOutAndBack(graph, start, outbound, weights, profile, targetM, scale, limit) {
  const radius = targetM * 0.5 * scale
  const index = new VertexIndex(graph, start, outbound, Math.max(25, radius * BAND_RATIO), radius * 0.6, radius * 1.4)
  if (index.empty) return []

  const candidates = []
  const taken = new Set()
  const count = Math.max(4, limit)
  for (let k = 0; k < count; k += 1) {
    const angle = (k * 360) / count
    const found = index.pick(angle, radius, 45, taken)
    if (found === null) continue
    const node = found[0]
    taken.add(node)

    const outEdges = reconstruct(outbound, node)
    if (!outEdges || !outEdges.length) continue
    const penalties = new Map()
    for (const e of outEdges) penalties.set(e, RETURN_PENALTY)
    const backEdges = runLeg(graph, node, start, weights, profile, targetM * 0.8, penalties, null, null, null)
    if (!backEdges || !backEdges.length) continue
    const edges = keepSide(graph, start, trimSpurs(graph, start, [...outEdges, ...backEdges], weights), profile)
    if (!edges.length) continue
    const cand = new Candidate(edges, nodeSequence(graph, start, edges))
    measure(graph, start, cand, { night: profile.night })
    candidates.push(cand)
  }
  return candidates
}

/** Géométrie, tronçons homogènes, traversées et statistiques L3. */
export function measure(graph, start, cand, { night }) {
  const geometry = []
  const segments = []

  let total = 0
  let exposed = 0
  let protectedM = 0
  let inferred = 0
  let unlit = 0
  let tunnelUnlit = 0
  let longestExposed = 0
  let fast = 0
  let currentExposed = 0
  let unsure = 0
  let longestUnsure = 0
  let currentUnsure = 0

  let cursor = start
  for (const e of cand.edges) {
    const coords = graph.coordsFrom(e, cursor)
    cursor = graph.other(e, cursor)

    const s = graph.edgeSafety[e]
    const length = graph.edgeLen[e]
    total += length

    if (s.risk >= EXPOSED_RISK) {
      exposed += length
      currentExposed += length
      longestExposed = Math.max(longestExposed, currentExposed)
    } else {
      currentExposed = 0
    }

    if (s.unsure) {
      unsure += length
      currentUnsure += length
      longestUnsure = Math.max(longestUnsure, currentUnsure)
    } else {
      currentUnsure = 0
    }

    if (s.risk >= FAST_RISK) fast += length
    if (s.separation >= 2) protectedM += length
    if (s.inferred) inferred += length
    unlit += unlitLength(s, length)
    if (graph.edgeTunnel[e]) tunnelUnlit += length

    if (!geometry.length) geometry.push(...coords)
    else for (let k = 1; k < coords.length; k += 1) geometry.push(coords[k])

    const name = graph.edgeName[e]
    const last = segments[segments.length - 1]
    // Un trottoir connu et un trottoir probable se comptent à part.
    if (last && last.level === s.level && last.surface === s.surface && last.road === name && last.separation === s.separation) {
      for (let k = 1; k < coords.length; k += 1) last.coords.push(coords[k])
      last.lengthM += length
    } else {
      segments.push({
        coords: [...coords],
        lengthM: length,
        risk: s.risk,
        level: s.level,
        separation: s.separation,
        speedKmh: s.speedKmh,
        surface: s.surface,
        lit: s.lit,
        road: name,
        inferred: s.inferred,
      })
    }
  }

  const crossings = detectCrossings(graph, cand)
  let unprotected = 0
  for (const c of crossings) if (!c.protected) unprotected += 1

  // Recouvrement : `Counter(cand.edges)` garde l'ordre de première apparition,
  // et la somme compensée suit cet ordre.
  const counts = new Map()
  for (const e of cand.edges) counts.set(e, (counts.get(e) ?? 0) + 1)
  const repeatedParts = []
  for (const [e, n] of counts) if (n > 1) repeatedParts.push(graph.edgeLen[e] * (n - 1))
  const repeated = pySum(repeatedParts)

  const closure = geometry.length ? haversineM(geometry[0], geometry[geometry.length - 1]) : 0

  cand.geometry = geometry
  cand.segments = segments
  cand.crossings = crossings
  cand.roundness = roundness(geometry)
  cand.backtrack = backtrackShare(geometry)
  cand.knots = knotShare(graph, start, cand.edges, total)
  cand.bearing = loopBearing(graph.node(start), geometry)
  cand.stats = new RouteStats({
    distanceM: total,
    exposedM: exposed,
    longestExposedM: longestExposed,
    fastM: fast,
    unprotectedCrossings: unprotected,
    protectedCrossings: crossings.length - unprotected,
    tunnelUnlitM: tunnelUnlit,
    closureM: closure,
    overlapShare: total ? repeated / total : 0,
    protectedM,
    inferredM: inferred,
    unlitM: night ? unlit : null,
    unsureM: unsure,
    longestUnsureM: longestUnsure,
  })
}

/** Part du tracé en petits ronds, ceux que `cutKnots` a dû laisser — `knot_share`. */
export function knotShare(graph, start, edges, total) {
  const kept = cutKnots(graph, start, edges, 0, KNOT_MAX_SHARE * total)
  if (kept.length === edges.length) return 0
  return (total - pySum(kept.map((e) => graph.edgeLen[e]))) / total
}

function loopBearing(start, geometry) {
  if (!geometry.length) return 0
  const n = geometry.length
  const centroid = [pySum(geometry.map((c) => c[0])) / n, pySum(geometry.map((c) => c[1])) / n]
  return bearingDeg(start, centroid)
}

/**
 * La même boucle, parcourue à l'envers.
 *
 * Le sens n'est pas décoratif : il décide des côtes qu'on prend en montant, du
 * vent qu'on a dans le dos à la fin, et de chaque consigne de virage. Une
 * boucle retournée est **le même chemin**, donc les mêmes rues, la même
 * distance et la même note de sécurité — mais un autre tracé vécu.
 *
 * On retourne la suite d'arêtes et de nœuds, puis on laisse `measure` tout
 * recalculer : géométrie, segments, traversées, cap, statistiques. Rien n'est
 * recopié à la main, donc rien ne peut diverger de ce qu'aurait produit une
 * recherche qui l'aurait trouvée dans ce sens-là.
 */
export function reverseCandidate(graph, start, cand, options) {
  const flipped = new Candidate([...cand.edges].reverse(), [...cand.nodes].reverse())
  flipped.laps = cand.laps
  // Un « 8 » retourné commence par sa seconde boucle, parcourue à l'envers.
  flipped.lapBreaks = (cand.lapBreaks ?? []).map((b) => cand.edges.length - b).reverse()
  // Retourner deux fois ramène au sens d'origine : le drapeau suit, pour que
  // le bouton soit une bascule et non un aller simple.
  flipped.reversed = !cand.reversed
  measure(graph, start, flipped, options)
  return flipped
}

// Deux traversées à moins de tant de mètres le long du parcours n'en font
// qu'une : la route rejointe puis quittée par le chemin d'en face — voir
// `CROSSING_MERGE_M` en Python.
const CROSSING_MERGE_M = 25

export function detectCrossings(graph, cand) {
  const used = cand.edgeSet
  const hits = []
  // Le seuil de la porte (voir `door.js`) n'est pas un carrefour : on y
  // rejoint la rue, on ne la traverse pas — pas plus qu'au départ, qu'on ne
  // compte pas non plus.
  const threshold = graph.door?.node ?? -1
  let along = 0
  let lastAlong = 0
  for (let i = 1; i < cand.nodes.length - 1; i += 1) {
    along += graph.edgeLen[cand.edges[i - 1]]
    const node = cand.nodes[i]
    if (node === threshold) continue
    let fastest = 0
    for (let k = graph.adjOffset[node]; k < graph.adjOffset[node + 1]; k += 1) {
      const e = graph.adjEdges[k]
      if (used.has(e)) continue
      fastest = Math.max(fastest, graph.edgeSafety[e].speedKmh)
    }
    if (fastest < 70) continue

    const crossing = graph.crossings.get(node)
    const hit = {
      lon: graph.nodeLon[node],
      lat: graph.nodeLat[node],
      protected: crossing ? crossing.protected : false,
      speedKmh: fastest,
      kind: crossing ? crossing.kind : 'untagged',
    }
    if (hits.length && along - lastAlong <= CROSSING_MERGE_M) {
      // Une seule traversée, protégée si l'un des deux bouts l'est.
      const previous = hits[hits.length - 1]
      const keep = hit.protected && !previous.protected ? hit : previous
      hits[hits.length - 1] = { ...keep, speedKmh: Math.max(previous.speedKmh, fastest) }
    } else {
      hits.push(hit)
    }
    lastAlong = along
  }
  return hits
}

/** Une boucle parcourue plusieurs fois — voir `repeat_loop`. */
export function repeatLoop(graph, start, cand, laps) {
  const edges = []
  for (let i = 0; i < laps; i += 1) edges.push(...cand.edges)
  const repeated = new Candidate(edges, [])
  repeated.nodes = nodeSequence(graph, start, edges)
  measure(graph, start, repeated, { night: cand.stats.unlitM !== null })

  repeated.roundness = cand.roundness
  repeated.backtrack = cand.backtrack
  repeated.knots = cand.knots
  repeated.stats.overlapShare = cand.stats.overlapShare
  repeated.bearing = cand.bearing
  repeated.shape = cand.shape
  repeated.laps = laps
  repeated.slope = cand.slope
  return repeated
}

/** Deux boucles différentes de même longueur, ou trois, enchaînées au départ — `figure_eight`. */
export function figureEight(graph, start, ...lobes) {
  const [first] = lobes
  const edges = lobes.flatMap((lobe) => lobe.edges)
  const eight = new Candidate(edges, nodeSequence(graph, start, edges))
  measure(graph, start, eight, { night: first.stats.unlitM !== null })

  eight.roundness = Math.min(...lobes.map((lobe) => lobe.roundness))
  eight.backtrack = Math.max(...lobes.map((lobe) => lobe.backtrack))
  eight.knots = Math.max(...lobes.map((lobe) => lobe.knots))
  eight.bearing = first.bearing
  eight.shape = first.shape
  eight.laps = lobes.length
  // Écrit en écarts à la première : à pentes égales, exactement la sienne.
  eight.slope = first.slope
  for (const lobe of lobes.slice(1)) eight.slope += ((lobe.slope - first.slope) * lobe.distanceM) / eight.distanceM
  let at = 0
  eight.lapBreaks = lobes.slice(0, -1).map((lobe) => (at += lobe.edges.length))
  return eight
}

/** Part d'arêtes communes, rapportée au plus petit des deux tracés. */
export function similarity(a, b) {
  const sa = a.edgeSet
  const sb = b.edgeSet
  if (!sa.size || !sb.size) return 0
  let common = 0
  const [small, large] = sa.size <= sb.size ? [sa, sb] : [sb, sa]
  for (const e of small) if (large.has(e)) common += 1
  return common / Math.min(sa.size, sb.size)
}
