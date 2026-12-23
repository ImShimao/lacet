import { describe, expect, it } from 'vitest'
import { buildGraph } from './graph'
import { withLandmarks } from './landmarks'

/**
 * Le mot de plus après « tourne à gauche ».
 *
 * Près d'un virage sur deux mène sur une voie sans nom. Ces essais vérifient
 * qu'on y dit ce qu'on a sous les yeux — le sentier, l'escalier, la rue qu'on
 * longe, le feu —, et qu'on se tait plutôt que de désigner autre chose.
 */

const [LON, LAT] = [7.2, 47.9]
const kx = 111_320 * Math.cos((LAT * Math.PI) / 180)
const xy = (x, y) => [LON + x / kx, LAT + y / 110_540]

/** Un carrefour au bout de cent mètres de rue, d'où part la voie décrite. */
function carrefour({ tags, beyond = null, others = [], crossings = [] }) {
  const ids = new Map()
  const id = (x, y) => {
    const key = `${x},${y}`
    if (!ids.has(key)) ids.set(key, ids.size + 1)
    return ids.get(key)
  }
  const way = (n, line, t) => ({ id: n, nodes: line.map(([x, y]) => id(x, y)), flat: line.flatMap(([x, y]) => xy(x, y)), tags: t })
  const ways = [
    way(1, [[0, 0], [0, 100]], { highway: 'residential', name: 'Rue Haute' }),
    way(2, [[0, 100], [0, 200]], { highway: 'residential', name: 'Rue Haute' }),
    way(3, [[0, 100], [50, 100]], tags),
    ...(beyond ? [way(4, [[50, 100], [200, 100]], beyond)] : []),
    ...others.map(([line, t], i) => way(10 + i, line, t)),
  ]
  const extract = { ways, landuse: [], crossings: crossings.map(([x, y]) => ({ id: id(x, y), lon: xy(x, y)[0], lat: xy(x, y)[1], tags: { crossing: 'traffic_signals' } })), barriers: [], green: [], marked: [] }
  const graph = buildGraph(extract, { sport: 'run', allowTrail: true })
  const start = graph.nearestNode(...xy(0, 0), 5)
  const edges = []
  let node = start
  for (const target of [[0, 100], [50, 100], ...(beyond ? [[200, 100]] : [])]) {
    const goal = graph.nearestNode(...xy(...target), 5)
    while (node !== goal) {
      const around = [...graph.adjEdges.slice(graph.adjOffset[node], graph.adjOffset[node + 1])]
      const far = (n) => Math.hypot(graph.nodeLon[n] - graph.nodeLon[goal], graph.nodeLat[n] - graph.nodeLat[goal])
      const e = around.sort((a, b) => far(graph.other(a, node)) - far(graph.other(b, node)))[0]
      edges.push(e)
      node = graph.other(e, node)
    }
  }
  const turn = { dist_m: 100, turn: 'right', text: 'Tourne à droite', road: tags.name ?? null }
  return withLandmarks(graph, start, edges, [{ dist_m: 0, turn: 'start', text: 'Départ.' }, turn, { dist_m: 400, turn: 'finish', text: 'Fin.' }])
}

describe('les repères des consignes', () => {
  it('nomme la voie quand elle n’a pas de nom', () => {
    expect(carrefour({ tags: { highway: 'track' } })[1].mark).toEqual({ way: 'track' })
    expect(carrefour({ tags: { highway: 'steps' } })[1].mark).toEqual({ way: 'steps' })
  })

  it('dit la rue que longe un trottoir, pas celle qu’il croise', () => {
    const longe = carrefour({ tags: { highway: 'footway' }, others: [[[[-20, 110], [80, 110]], { highway: 'residential', name: 'Rue Basse' }]] })
    expect(longe[1].mark).toEqual({ way: 'footway', street: 'Rue Basse', along: true })
    const croise = carrefour({ tags: { highway: 'footway' }, others: [[[[25, 60], [25, 140]], { highway: 'residential', name: 'Rue Basse' }]] })
    expect(croise[1].mark).toEqual({ way: 'footway' })
  })

  it('prend le nom qui apparaît quelques mètres plus loin', () => {
    const plus = carrefour({ tags: { highway: 'residential' }, beyond: { highway: 'residential', name: 'Rue Basse' } })
    expect(plus[1].mark).toEqual({ street: 'Rue Basse' })
  })

  it('« au feu » seulement quand c’est le seul', () => {
    const tags = { highway: 'residential', name: 'Rue Basse' }
    expect(carrefour({ tags, crossings: [[0, 100]] })[1].mark).toEqual({ light: true })
    expect(carrefour({ tags, crossings: [[0, 100], [0, 0]] })[1].mark).toBeUndefined()
  })

  it('ne touche ni au départ, ni à l’arrivée, ni à une rue qui a son nom', () => {
    const steps = carrefour({ tags: { highway: 'residential', name: 'Rue Basse' } })
    expect(steps.every((s) => !('mark' in s))).toBe(true)
  })
})
