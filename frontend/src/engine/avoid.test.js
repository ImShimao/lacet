import { describe, expect, it } from 'vitest'
import { avoidPassage } from './avoid'
import { nodeSequence } from './dijkstra'
import { buildGraph } from './graph'
import { Candidate, measure, repeatLoop } from './loops'
import { buildProfile } from './weights'

/**
 * « Contourner » depuis la fiche : la boucle garde tout ce qui ne gêne pas, et
 * quitte la route passante par la rue d'à côté.
 *
 * Un damier de rues calmes tous les 100 m ; la rue du bas est une départementale.
 */

const N = 7
const D_LAT = 100 / 111_195
const D_LON = 100 / (111_195 * Math.cos((47.9 * Math.PI) / 180))
const at = (x, y) => [7.2 + x * D_LON, 47.9 + y * D_LAT]
const id = (x, y) => y * N + x + 1
const BUSY = { highway: 'secondary', maxspeed: '80' }

function town(busy) {
  const ways = []
  const street = (cells, name) =>
    ways.push({
      id: ways.length + 1,
      tags: { highway: 'residential', maxspeed: '30', name, ...(busy.includes(name) ? BUSY : {}) },
      nodes: cells.map(([x, y]) => id(x, y)),
      flat: Float64Array.from(cells.flatMap(([x, y]) => at(x, y))),
    })
  for (let y = 0; y < N; y += 1) street(Array.from({ length: N }, (_, x) => [x, y]), `Rue ${y}`)
  for (let x = 0; x < N; x += 1) street(Array.from({ length: N }, (_, y) => [x, y]), `Avenue ${x}`)
  return buildGraph({ ways, landuse: [], crossings: [] })
}

/** Le tour du damier, depuis `(0, 3)` : la rue du bas, « Rue 0 », vient après 300 m. */
function around(graph) {
  const cells = []
  for (let y = 3; y >= 0; y -= 1) cells.push([0, y])
  for (let x = 1; x < N; x += 1) cells.push([x, 0])
  for (let y = 1; y < N; y += 1) cells.push([N - 1, y])
  for (let x = N - 2; x >= 0; x -= 1) cells.push([x, N - 1])
  for (let y = N - 2; y >= 3; y -= 1) cells.push([0, y])
  const nodes = cells.map(([x, y]) => graph.nearestNode(...at(x, y), 5))
  const edges = nodes.slice(1).map((n, i) => {
    for (let e = 0; e < graph.edgeCount; e += 1) {
      if ((graph.edgeA[e] === n && graph.edgeB[e] === nodes[i]) || (graph.edgeB[e] === n && graph.edgeA[e] === nodes[i])) return e
    }
    throw new Error('arête absente')
  })
  const cand = new Candidate(edges, nodeSequence(graph, nodes[0], edges))
  measure(graph, nodes[0], cand, { night: false })
  return { start: nodes[0], cand }
}

const profile = buildProfile('road', 'standard', false)
const ask = (busy, passage, extra = {}) => {
  const graph = town(busy)
  const { start, cand } = around(graph)
  const loop = extra.laps ? repeatLoop(graph, start, cand, extra.laps) : cand
  const found = avoidPassage(graph, profile.precompute(graph), start, loop, { ...passage, profile, ...extra })
  return { graph, start, loop, found }
}
const metresOn = (cand, road) => cand.segments.filter((s) => s.road === road).reduce((m, s) => m + s.lengthM, 0)
const connected = (graph, start, cand) => {
  expect(nodeSequence(graph, start, cand.edges)).toEqual(cand.nodes)
  expect(cand.nodes.at(-1)).toBe(start)
}

describe('contourner un passage avant de partir', () => {
  it('passe par la rue d’à côté, et garde le reste de la boucle', () => {
    const { graph, start, loop, found } = ask(['Rue 0'], { from: 300, to: 900 })
    connected(graph, start, found)
    expect(metresOn(found, 'Rue 0')).toBe(0)
    expect(metresOn(found, 'Rue 1')).toBeCloseTo(600, -1)
    expect(found.distanceM).toBeCloseTo(loop.distanceM - 200, -1)
    expect(metresOn(found, 'Rue 6')).toBeCloseTo(600, -1)
  })

  it('ne propose rien quand toutes les rues d’à côté sont aussi passantes', () => {
    const all = Array.from({ length: N }, (_, y) => `Rue ${y}`)
    expect(ask(all, { from: 300, to: 900 }).found).toBeNull()
  })

  it('ne saute pas l’endroit par où l’on a demandé de passer', () => {
    expect(ask(['Rue 0'], { from: 300, to: 900 }, { keep: [at(3, 0)] }).found).toBeNull()
    expect(ask(['Rue 0'], { from: 300, to: 900 }, { keep: [at(3, 6)] }).found).not.toBeNull()
  })

  it('une boucle à faire deux fois l’évite aux deux tours, même touchée au second', () => {
    for (const from of [300, 2700]) {
      const { graph, start, found } = ask(['Rue 0'], { from, to: from + 600 }, { laps: 2 })
      connected(graph, start, found)
      expect(found.laps).toBe(2)
      expect(metresOn(found, 'Rue 0')).toBe(0)
    }
  })

  it('une boucle en huit garde son passage au départ entre ses deux moitiés', () => {
    const graph = town(['Rue 0'])
    const { start, cand } = around(graph)
    const twice = repeatLoop(graph, start, cand, 2)
    twice.lapBreaks = [cand.edges.length]
    const found = avoidPassage(graph, profile.precompute(graph), start, twice, { from: 300, to: 900, profile })
    connected(graph, start, found)
    expect(found.nodes[found.lapBreaks[0]]).toBe(start)
    // Le second passage, lui, n'a pas été touché.
    expect(metresOn(found, 'Rue 0')).toBeCloseTo(600, -1)
  })
})
