// Une séance — vite, doucement, vite — sur un chemin choisi pour elle.
//
// Posée sur une boucle ordinaire, une séance tombe dans les virages, les montées
// et les carrefours : 67 parties rapides au calme sur 256, mesuré sur huit villes
// et cinq séances. On fait donc l'inverse : on cherche d'abord un bout de chemin
// sans voitures, plat, sans rue à traverser, à une dizaine de minutes ; on y place
// les parties rapides, et les demi-tours pendant les douces. L'aller sert à
// s'échauffer, le retour prend d'autres rues.
//
// Propre à l'app, comme le trajet de A à B : le moteur Python ne fait que des
// boucles.

import { withAnswers } from './blocked'
import { nearestSpot } from './door'
import { dijkstra, nodeSequence, reconstruct } from './dijkstra'
import { ELEVATION_STEP_M, ascentDescent, fetchMany, isNight, shapeRelief } from './environment'
import { bearingDeg, haversineM, resample } from './geo'
import { Candidate, measure } from './loops'
import { gradeRoute } from './safety'
import { PlanningError, departFrom, graphRequest, matchedRoute, normalizeRequest } from './service'
import { buildProfile } from './weights'
import { WARM_S, WORKOUT_ZONE_KM, layOut, partLengths, workoutPaces, workoutSeconds } from './workoutParts'

const INF = Infinity
const MIN_REACH_M = 1500
const STRETCH_MAX_M = 1600
// Une partie plus longue que tous les chemins calmes du coin — quatre kilomètres — se
// court en y allant et venant, sur le plus long qu'on trouve.
const BOUNCE_FROM_M = 500
const BOUNCE_MAX_M = 4000
// L'aller échauffe : au-delà, à Buhl, il montait de 200 mètres pour trouver un long plat.
const WARM_CLIMB_M = 80
// Le coureur du jour va un peu plus vite que prévu : une marge pour ne pas finir
// une partie rapide au bout du chemin.
const ROOM = 1.05
// La pente qu'on ne sent pas, et la fin d'un coude.
const FLAT_GRADE = 0.025
const BEND_DEG = 55
// Une côte pour les montées : ni faux plat, ni mur.
const HILL_GRADE = [0.04, 0.12]
const HILL_BEST = 0.065
const HILL_BEFORE_M = 400
// Combien de chemins sont essayés en entier, et combien sont proposés.
const TRIES = 40
const KEPT = 3
// Moins de trois parties rapides sur quatre à plat : ce n'est pas le bon chemin.
const QUIET_SHARE = 0.75
const PROFILE_STEP_M = 25
const REUSED = 6
const BESIDE_M = 120
const MAJOR = /^(motorway|trunk|primary|secondary|tertiary)(_link)?$/

const gap = (a, b) => Math.abs(((a - b + 540) % 360) - 180)
const lengthOf = (graph, edges) => edges.reduce((sum, e) => sum + graph.edgeLen[e], 0)

/** Un chemin, une piste, une allée de parc : sans voitures. Jamais la rue piétonne du centre. */
const carfree = (s) => s.carFree && s.highway !== 'pedestrian' && s.highway !== 'steps' && s.level === 'safe'
/** Une rue où passent des voitures ; une allée privée ou un parking n'en est pas une. */
const isStreet = (s) => !s.carFree && !['steps', 'service', 'footway'].includes(s.highway)

/** Tout droit depuis `node` par `first`, tant que `goes(arête, nœud, suivant)` l'accepte et qu'aucun carrefour (`stops`) n'arrête. */
function follow(graph, node, first, max, goes, stops) {
  let n = node
  let e = first
  let length = 0
  const edges = []
  const seen = new Set([node])
  while (length < max) {
    const to = graph.other(e, n)
    if (seen.has(to) || !goes(e, n, to)) break
    const coords = graph.coordsFrom(e, n)
    edges.push(e)
    length += graph.edgeLen[e]
    seen.add(to)
    n = to
    if (graph.crossings.has(n)) break
    const heading = bearingDeg(coords[Math.max(0, coords.length - 3)], coords[coords.length - 1])
    let best = null
    let stop = false
    for (let k = graph.adjOffset[n]; k < graph.adjOffset[n + 1]; k += 1) {
      const f = graph.adjEdges[k]
      if (f === e) continue
      if (stops(graph.edgeSafety[f])) stop = true
      const next = graph.coordsFrom(f, n)
      const bend = gap(heading, bearingDeg(next[0], next[Math.min(2, next.length - 1)]))
      if (bend < BEND_DEG && goes(f, n, graph.other(f, n)) && (!best || bend < best.bend)) best = { f, bend }
    }
    if (!best || stop) break
    e = best.f
  }
  return { edges, length, end: n }
}

/** L'aller et le retour restent faciles : les côtes et les marches se paient. */
function easyWeights(graph, weights, z, closed) {
  const out = Float64Array.from(weights)
  for (let e = 0; e < out.length; e += 1) {
    if (z) {
      const grade = Math.abs(z[graph.edgeB[e]] - z[graph.edgeA[e]]) / Math.max(12, graph.edgeLen[e])
      out[e] *= 1 + Math.min(12, (grade / 0.03) ** 2)
    }
    if (graph.edgeSafety[e].highway === 'steps') out[e] *= 40
  }
  for (const e of closed ?? []) out[e] = INF
  return out
}

/** Ce qu'on monte en suivant ces nœuds, sans compter les ondulations. */
const climbOf = (z, nodes) => (z ? ascentDescent(nodes.map((n) => z[n]), 3)[0] : 0)

/** Cette partie est-elle plate ? `profile` : une altitude tous les vingt-cinq mètres. */
function isFlat(profile, [a, b]) {
  const [from, to] = [Math.min(a, b), Math.max(a, b)]
  let moved = 0
  for (let k = Math.ceil(from / PROFILE_STEP_M); k < Math.floor(to / PROFILE_STEP_M); k += 1) {
    if (profile[k + 1] !== undefined) moved += Math.abs(profile[k + 1] - profile[k])
  }
  return moved <= FLAT_GRADE * (to - from) + 1
}

/** Le meilleur départ d'une montée de `length` mètres le long de ce profil, ou `null`. */
function bestClimb(profile, length) {
  const span = Math.max(1, Math.round(length / PROFILE_STEP_M))
  let best = null
  for (let k = 0; k + span < profile.length; k += 1) {
    const grade = (profile[k + span] - profile[k]) / (span * PROFILE_STEP_M)
    if (grade < HILL_GRADE[0] || grade > HILL_GRADE[1]) continue
    // Elle monte tout du long : une bosse suivie d'un creux n'est pas une côte.
    let steady = true
    for (let j = k; j < k + span; j += 1) if (profile[j + 1] < profile[j] - 0.3) steady = false
    if (steady && (!best || Math.abs(grade - HILL_BEST) < Math.abs(best.grade - HILL_BEST))) best = { from: k * PROFILE_STEP_M, grade }
  }
  return best
}

/** Le nom du morceau : le sien, ou celui de la rue la plus proche (`beside`). */
function nameOf(graph, edges, coords) {
  const lengths = new Map()
  for (const e of edges) if (graph.edgeName[e]) lengths.set(graph.edgeName[e], (lengths.get(graph.edgeName[e]) ?? 0) + graph.edgeLen[e])
  const [own] = [...lengths].sort((a, b) => b[1] - a[1])
  if (own && own[1] > lengthOf(graph, edges) / 3) return { name: own[0], beside: false }
  const middle = coords[Math.floor(coords.length / 2)]
  const spot = nearestSpot(graph, middle[0], middle[1], (e) => Boolean(graph.edgeName[e]))
  if (spot && haversineM(middle, spot.point) <= BESIDE_M) return { name: graph.edgeName[spot.edge], beside: true }
  return { name: 'Chemin sans nom', beside: false }
}

function coordsAlong(graph, node, edges) {
  const out = []
  let n = node
  for (const e of edges) {
    const coords = graph.coordsFrom(e, n)
    for (const c of out.length ? coords.slice(1) : coords) out.push(c)
    n = graph.other(e, n)
  }
  return out
}

/** Les bouts de chemin qui conviennent, les mieux placés d'abord. */
function stretches(graph, { hill, start, tree, z, closed, need, work, warm, bounce }) {
  const shut = (e) => closed?.has(e) || graph.edgeTunnel[e]
  const goes = hill
    ? (e, n, to) => {
        const s = graph.edgeSafety[e]
        return !shut(e) && s.level === 'safe' && s.highway !== 'steps' && z[to] - z[n] > -0.5
      }
    : (e, n, to) => !shut(e) && carfree(graph.edgeSafety[e]) && (!z || Math.abs(z[to] - z[n]) <= FLAT_GRADE * graph.edgeLen[e] + 1.5)
  const stops = hill ? (s) => MAJOR.test(s.highway) : isStreet
  const max = hill ? need + HILL_BEFORE_M : bounce ? BOUNCE_MAX_M : STRETCH_MAX_M
  const found = []
  for (const node of tree.reached) {
    const d = tree.dist[node]
    for (let k = graph.adjOffset[node]; k < graph.adjOffset[node + 1]; k += 1) {
      const first = graph.adjEdges[k]
      if (!goes(first, node, graph.other(first, node))) continue
      const path = follow(graph, node, first, max, goes, stops)
      if (path.length < need) continue
      const rise = z ? z[path.end] - z[node] : 0
      if (hill && rise < HILL_GRADE[0] * need * 0.8) continue
      const turns = hill ? 0 : Math.max(0, Math.ceil(work / path.length) - 1)
      const above = z ? Math.max(0, Math.abs(z[node] - z[start]) - 8) / 25 : 0
      const cars = hill && !path.edges.every((e) => carfree(graph.edgeSafety[e])) ? 0.6 : 0
      found.push({ ...path, node, d, rank: Math.abs(d - warm) / warm + 0.12 * turns + above + cars })
    }
  }
  return found.sort((a, b) => a.rank - b.rank).slice(0, TRIES)
}

/**
 * @param input  la demande d'une boucle, plus `workout: { kind, parts, warm_s }` — voir
 *   `workoutParts.js` ; `warm_s` : l'échauffement demandé, sinon celui de la séance
 * @param deps  comme pour `planJourney`
 * @returns `{ routes, rejected: [], meta }`. Le tracé d'une séance passe une fois
 *   sur le bon morceau ; `distance_m` et `duration_s` comptent les allers-retours,
 *   et `workout` dit où ils sont.
 */
export async function planWorkout(input, { loadGraph, fetchElevations = fetchMany, now = () => new Date(), onProgress = () => {} }) {
  const started = performance.now()
  const { workout, ...rest } = input
  const { kind, parts } = workout
  const hill = kind === 'hill'
  const req = normalizeRequest({ ...rest, distance_km: WORKOUT_ZONE_KM, duration_min: null, surface: 'mixed', tolerance: 0.1 })
  onProgress('data', 0)
  const area = withAnswers(await loadGraph(graphRequest({ ...rest, distance_km: WORKOUT_ZONE_KM, duration_min: null, surface: 'mixed', tolerance: 0.1 })), req.streets, req.sport)
  if (!area.edgeCount) throw new PlanningError("Aucune voie praticable n'a été trouvée autour de ce point. Essaie un départ plus proche d'une zone habitée.")
  onProgress('routing', 0)

  const { graph, start, blocked, zone: closed } = departFrom(area, req)
  const night = req.time_of_day === 'auto' ? isNight(req.lat, req.lon, now()) : req.time_of_day === 'night'
  const read = (routes) => fetchElevations(routes).catch(() => [])
  const [ground] = await read([Array.from({ length: graph.nodeCount }, (_, n) => graph.node(n))])
  const z = ground?.values ?? null
  if (hill && !z) throw new PlanningError("Le relief n'a pas répondu : sans lui, pas de côte. Réessaie avec du réseau.")

  const paces = workoutPaces(kind, req.seconds_per_km)
  const lengths = partLengths(parts, paces)
  const wide = lengths.map((m, i) => (parts[i].fast && !hill ? m * ROOM : m))
  const need = Math.max(...wide.filter((_, i) => parts[i].fast))
  const work = lengths.reduce((a, b) => a + b, 0)
  const warm = ((workout.warm_s ?? WARM_S[kind] ?? WARM_S.default) / paces.easy) * 1000
  const weights = easyWeights(
    graph,
    buildProfile('mixed', 'safe', night, 'run', { avoid: req.avoid, blocked, carfree: req.carfree, nature: req.nature, side: req.side }).precompute(graph),
    z,
    closed,
  )
  const tree = dijkstra(graph, start, weights, { maxDist: Math.max(MIN_REACH_M, warm * 1.7), slack: 1 })
  const shut = new Set([...(blocked ?? []), ...(closed ?? [])])
  let found = await tryStretches(false)
  if (!found.length && !hill && need > BOUNCE_FROM_M) found = await tryStretches(true)

  /** Chaque bout de chemin essayé en entier : l'aller, la séance dessus, le retour. */
  async function tryStretches(bounce) {
    const tries = stretches(graph, { hill, start, tree, z, closed: shut, need: bounce ? BOUNCE_FROM_M : need, work, warm, bounce })
    const lines = tries.map((t) => coordsAlong(graph, t.node, t.edges))
    const reliefs = z && tries.length ? await read(lines.map((c) => resample(c, PROFILE_STEP_M).map(([, p]) => p))) : []

    const found = []
    tries.forEach((t, i) => {
      const profile = reliefs[i]?.values ? shapeRelief(reliefs[i], PROFILE_STEP_M).values : null
      const out = reconstruct(tree, t.node)
      const climb = hill ? profile && bestClimb(profile, need) : null
      if (!out || (hill && !climb)) return
      const top = hill ? climb.from + need : 0
      for (const far of hill ? [false] : [false, true]) {
        const laid = hill ? { views: parts.filter((p) => p.fast).map(() => [climb.from, top]), turns: parts.slice(1), end: top, rest: top, half: true } : layOut(t.length, wide, { far, bounce })
        if (!laid) continue
        // Du chemin, on ne garde que ce qui sert : revenu par où l'on est entré, le
        // reste ne serait qu'un trait de trop sur la carte.
        const reach = far ? t.length : Math.max(top, ...laid.views.flat(), ...laid.turns.map((x) => x.at ?? 0))
        const edges = []
        let length = 0
        for (const e of t.edges) {
          if (length >= reach - 1) break
          edges.push(e)
          length += graph.edgeLen[e]
        }
        const leave = far ? t.end : t.node
        const rise = climbOf(z, nodeSequence(graph, start, out))
        if (!hill && rise > WARM_CLIMB_M) continue
        const used = new Map([...out, ...t.edges].map((e) => [e, REUSED]))
        const back = reconstruct(dijkstra(graph, leave, weights, { target: start, penalties: used, slack: 1 }), start)
        if (!back) continue
        const all = [...out, ...edges, ...(far ? [] : [...edges].reverse()), ...back]
        const nodes = nodeSequence(graph, start, all)
        const cand = new Candidate(all, nodes)
        measure(graph, start, cand, { night })
        const [grade] = gradeRoute(cand.stats)
        if (grade === 'C' || (grade === 'B' && req.safety === 'strict')) continue
        const quiet = hill || !profile ? laid.views.length : laid.views.filter((v) => isFlat(profile, v)).length
        if (quiet < laid.views.length * QUIET_SHARE) continue
        const turns = laid.turns.length + (laid.half ? 1 : 0)
        const home = lengthOf(graph, back)
        const again = back.reduce((sum, e) => sum + (used.has(e) ? graph.edgeLen[e] : 0), 0)
        const cars = !t.edges.every((e) => carfree(graph.edgeSafety[e]))
        const score =
          Math.abs(t.d - warm) / warm +
          (hill ? Math.abs(climb.grade - HILL_BEST) / 0.04 + (cars ? 0.6 : 0) : 0.1 * turns + 0.2 * Math.max(0, turns - 3) + laid.rest / 500) +
          (quiet < laid.views.length ? 10 : 0) +
          (grade === 'A' ? 0 : 1.5) +
          Math.max(0, home + laid.rest - 2000) / 1000 +
          again / 300 +
          Math.max(0, rise - 10) / 20 +
          Math.max(0, climbOf(z, nodeSequence(graph, leave, back)) - 25) / 40
        found.push({ t, i, far, laid, climb, out: t.d, edges, length, all, nodes, quiet, turns, home, cars, score, bounce })
      }
    })
    return found.sort((a, b) => a.score - b.score)
  }

  const kept = []
  for (const f of found) {
    const mine = new Set(f.edges)
    // Le même chemin, pris par l'autre bout, n'est pas une autre idée.
    const same = kept.some((k) => k.edges.reduce((sum, e) => sum + (mine.has(e) ? graph.edgeLen[e] : 0), 0) > Math.min(f.length, k.length) / 2)
    if (!same) kept.push(f)
    if (kept.length === KEPT) break
  }
  if (!kept.length) {
    throw new PlanningError(
      hill
        ? "Pas de côte qui convienne à moins de trois kilomètres. Essaie des montées plus courtes, ou un autre départ."
        : "Pas de chemin plat et sans voitures assez long près d'ici. Essaie des parties plus courtes, ou un autre départ.",
    )
  }

  onProgress('elevation', 0)
  const whole = z ? await read(kept.map((f) => resample(coordsAlong(graph, start, f.all), ELEVATION_STEP_M).map(([, p]) => p))) : []
  const seconds = workoutSeconds(parts, paces)
  const routes = kept.map((f, k) => {
    let elev = null
    if (whole[k]?.values?.length) {
      const { values, threshold } = shapeRelief(whole[k], ELEVATION_STEP_M)
      elev = [values, null, threshold, ELEVATION_STEP_M]
    }
    const { name, beside } = nameOf(graph, f.edges, coordsAlong(graph, f.t.node, f.edges))
    const { imported, matched, ...route } = matchedRoute(graph, start, { edges: f.all, nodes: f.nodes }, { req, name, elev, night })
    const easy = f.out + f.laid.rest + f.home
    const total = Math.round(easy + work)
    // Au pas de l'aller et du retour, avec ce que leurs pentes ajoutent.
    const perMetre = (route.duration_s / route.distance_m) * (paces.easy / req.seconds_per_km)
    const from = f.out + (f.climb?.from ?? 0)
    // Le tracé ne passe qu'une fois sur la côte ; la séance la remonte à chaque fois.
    const again = f.climb && route.ascent_m != null ? Math.round((f.laid.views.length - 1) * need * f.climb.grade) : 0
    return {
      ...route,
      id: `seance-${kind}-${total}-${k}`,
      distance_m: total,
      duration_s: Math.round(easy * perMetre + seconds),
      ...(again && { ascent_m: route.ascent_m + again, descent_m: route.descent_m + again }),
      workout: {
        kind,
        parts,
        paces,
        count: f.laid.views.length,
        quiet: f.quiet,
        turns: f.turns,
        carfree: !f.cars,
        flat: hill || !z ? null : f.quiet === f.laid.views.length,
        clear: !hill,
        grade: f.climb ? Math.round(f.climb.grade * 1000) / 1000 : null,
        beside,
        ...(f.bounce && { bounce: true }),
        far: f.far,
        from_m: Math.round(from * 10) / 10,
        to_m: Math.round((f.climb ? from + need : f.out + f.length) * 10) / 10,
        // Le bout du chemin sur le tracé, et la longueur du tracé lui-même.
        end_m: Math.round((f.out + f.length) * 10) / 10,
        path_m: route.distance_m,
        warm_s: Math.round((f.out + (f.climb?.from ?? 0)) * perMetre),
        home_s: Math.round((f.laid.rest + f.home) * perMetre),
      },
    }
  })

  return {
    routes,
    rejected: [],
    meta: { workout: true, night, graph_nodes: graph.nodeCount, elapsed_s: Math.round((performance.now() - started) / 10) / 100, engine: 'local' },
  }
}
