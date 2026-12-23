// Où mène un virage, quand la rue n'a pas de nom.
//
// Près d'un virage sur deux — 44 % sur 1 650, dans huit villes — se disait
// « tourne à gauche », sans un mot de plus : la carte ne donne pas de nom à un
// trottoir, à un sentier, à des escaliers. Elle sait pourtant ce que c'est, et
// quelle rue passe à côté. On le note ici, à part de la phrase : `stepText.js`
// la complète à l'affichage et à la voix, dans la langue du moment.
//
// Propre à l'app, comme le départ devant la porte : le moteur Python n'a personne
// à guider, et la parité coupe ce réglage (`landmarks`).

import { bearingDeg } from './geo'

// Ce qui longe une rue sans porter son nom.
const BESIDE = new Set(['footway', 'cycleway', 'path'])
const WAYS = new Set(['footway', 'cycleway', 'path', 'track', 'steps', 'pedestrian', 'service'])
// La rue d'à côté : à moins de dix-huit mètres, et dans la même direction.
const BESIDE_M = 18
const BESIDE_DEG = 25
// Un nom qui apparaît dans les soixante mètres est celui de la rue qu'on prend.
const NAMED_WITHIN_M = 60
// « Au feu » : à trente mètres du virage, et le seul depuis cent trente — sinon
// on tournerait au premier venu.
const LIGHT_M = 30
const LIGHT_ALONE_M = 130

const axisGap = (a, b) => {
  const d = Math.abs(a - b) % 180
  return Math.min(d, 180 - d)
}

/** Distance d'un point au segment `a`–`b`, en mètres. */
function toSegment(graph, p, a, b) {
  const x = (c) => (c[0] - p[0]) * graph.kx
  const y = (c) => (c[1] - p[1]) * graph.ky
  const [vx, vy] = [x(b) - x(a), y(b) - y(a)]
  const l = vx * vx + vy * vy
  const f = l ? Math.max(0, Math.min(1, -(x(a) * vx + y(a) * vy) / l)) : 0
  return Math.hypot(x(a) + f * vx, y(a) + f * vy)
}

/** Le nom de la rue qui longe ce morceau de voie, ou `null`. */
function streetBeside(graph, coords) {
  const p = coords[Math.floor(coords.length / 2)]
  const before = coords[Math.max(0, Math.floor(coords.length / 2) - 1)]
  const middle = [(p[0] + before[0]) / 2, (p[1] + before[1]) / 2]
  const heading = bearingDeg(coords[0], coords[coords.length - 1])
  let best = BESIDE_M
  let name = null
  const [cx, cy] = graph.cell(middle[0], middle[1])
  const seen = new Set()
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (const node of graph.grid.get((cx + dx + 32768) * 65536 + (cy + dy + 32768)) ?? []) {
        for (let k = graph.adjOffset[node]; k < graph.adjOffset[node + 1]; k += 1) {
          const e = graph.adjEdges[k]
          if (seen.has(e) || !graph.edgeName[e]) continue
          seen.add(e)
          const line = graph.coordsFrom(e, graph.edgeA[e])
          for (let i = 1; i < line.length; i += 1) {
            const d = toSegment(graph, middle, line[i - 1], line[i])
            if (d < best && axisGap(bearingDeg(line[i - 1], line[i]), heading) <= BESIDE_DEG) {
              best = d
              name = graph.edgeName[e]
            }
          }
        }
      }
    }
  }
  return name
}

/** Les feux du parcours, en mètres depuis le départ. */
function lightsAlong(graph, start, edges) {
  const out = []
  let at = 0
  let node = start
  for (const e of [null, ...edges]) {
    if (e !== null) {
      at += graph.edgeLen[e]
      node = graph.other(e, node)
    }
    // Les deux feux d'un même carrefour n'en font qu'un.
    if (graph.crossings.get(node)?.kind === 'traffic_signals' && !(at - out.at(-1) < LIGHT_M)) out.push(at)
  }
  return out
}

/**
 * Les consignes, avec un repère (`mark`) là où il y en a un à donner :
 * `street` et `along` — la rue qu'on longe —, `street` seul — la rue où l'on
 * arrive —, `way` — le type de voie —, `light` — le virage est au feu.
 */
export function withLandmarks(graph, start, edges, steps) {
  // Le graphe dérivé d'un départ devant la porte n'a pas encore son index.
  if (graph.origin === null) graph.buildIndex()
  const lights = lightsAlong(graph, start, edges)
  const pieces = []
  let from = 0
  let node = start
  for (const e of edges) {
    pieces.push({ e, from, node })
    from += graph.edgeLen[e]
    node = graph.other(e, node)
  }
  return steps.map((step, i) => {
    if (['start', 'finish', 'lap', 'uturn'].includes(step.turn)) return step
    const mark = {}
    const near = lights.filter((m) => m > step.dist_m - LIGHT_ALONE_M && m < step.dist_m + LIGHT_M)
    if (step.turn !== 'straight' && near.length === 1 && step.dist_m - near[0] < LIGHT_M && !step.text.startsWith('Au rond-point')) mark.light = true
    if (!step.road) {
      // Un virage en deux temps mène là où finit le second.
      const at = step.dist_m + (step.text.includes(' puis ') ? 25 : 0)
      const end = Math.min(steps[i + 1]?.dist_m ?? Infinity, at + NAMED_WITHIN_M)
      const after = pieces.filter((p) => p.from >= at - 1.5 && p.from < Math.max(at + 1, end))
      const first = after.length ? after[0] : pieces.findLast((p) => p.from <= at)
      if (first) {
        const way = graph.edgeSafety[first.e].highway
        const main = after[Math.floor(after.length / 2)] ?? first
        const beside = BESIDE.has(way) ? streetBeside(graph, graph.coordsFrom(main.e, main.node)) : null
        const later = after.map((p) => graph.edgeName[p.e]).find(Boolean)
        if (WAYS.has(way)) mark.way = way
        if (beside) Object.assign(mark, { street: beside, along: true })
        else if (later && way !== 'steps') mark.street = later
      }
    }
    return Object.keys(mark).length ? { ...step, mark } : step
  })
}
