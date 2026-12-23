import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { edgesAlong, refused, withAnswers } from './blocked'
import { fromCompact } from './extract'
import { buildGraph } from './graph'
import { planLoops } from './service'
import { lineBetween, watchList } from '../stretches'

/**
 * Ce qu'on a vu en courant corrige les boucles suivantes : « pas de trottoir »,
 * « si, il y en a un », « plus par cette rue ». Et rien n'est définitif — un
 * doigt qui glisse, effacé, rend la recherche d'avant au mètre près.
 */
const extract = fromCompact(JSON.parse(gunzipSync(readFileSync(new URL('./__fixtures__/parity/extract-beaune.json.gz', import.meta.url))).toString('utf8')))
const graph = buildGraph(extract, { sport: 'run' })
const deps = { loadGraph: async () => graph, fetchElevations: async () => [], wind: async () => null, now: () => new Date('2026-12-22T11:00:00Z') }
const ask = { lat: 47.0245, lon: 4.8395, distance_km: 6, sport: 'run', limit: 5, doorstep: false }
const plan = async (extra) => (await planLoops({ ...ask, ...extra }, deps)).routes

/** Une arête de rue à voitures assez longue, au trottoir seulement probable. */
const probable = [...Array(graph.edgeCount).keys()].filter((e) => graph.edgeLen[e] > 150 && graph.edgeSafety[e].unsure && graph.edgeSafety[e].separation === 1.5)[0]
const lineOf = (e) => graph.coordsFrom(e, graph.edgeA[e])

describe('ce qu’on a vu sur place', () => {
  it('ne touche que la rue suivie, pas celles qui la croisent', () => {
    const along = edgesAlong(graph, lineOf(probable))
    expect(along.has(probable)).toBe(true)
    expect(along.size).toBeLessThan(4)
  })

  it('un trottoir vu rend la rue sûre, son absence la rend exposée ; la carte, elle, ne bouge pas', () => {
    const before = graph.edgeSafety[probable]
    const yes = withAnswers(graph, [{ line: lineOf(probable), walk: true }])
    expect(yes.edgeSafety[probable]).toMatchObject({ separation: 2, risk: 0, unsure: false, level: 'safe' })
    const no = withAnswers(graph, [{ line: lineOf(probable), walk: false }])
    expect(no.edgeSafety[probable].separation).toBe(0)
    expect(no.edgeSafety[probable].risk).toBeGreaterThan(before.risk)
    expect(graph.edgeSafety[probable]).toBe(before)
  })

  it('la dernière réponse l’emporte, et le vélo n’est pas concerné par le trottoir', () => {
    const line = lineOf(probable)
    expect(withAnswers(graph, [{ line, walk: true }, { line, walk: false }]).edgeSafety[probable].separation).toBe(2)
    expect(withAnswers(graph, [{ line, walk: true }], 'bike')).toBe(graph)
  })

  it('une rue à éviter est refusée, une rue au trottoir confirmé ne l’est pas', () => {
    const line = lineOf(probable)
    expect(refused(graph, { blocked: [], zones: [], streets: [{ line, avoid: true }] }).has(probable)).toBe(true)
    expect(refused(graph, { blocked: [], zones: [], streets: [{ line, avoid: false, walk: true }] })).toBeNull()
  })

  it('une rue évitée disparaît des boucles ; effacée, la recherche redonne les mêmes', async () => {
    const before = await plan()
    const [route] = before
    // Un bout de rue du milieu de la première boucle, loin du départ.
    const line = lineBetween(route.geometry, route.distance_m / 2, route.distance_m / 2 + 200)
    const wrong = edgesAlong(graph, line)
    expect(wrong.size).toBeGreaterThan(0)
    const during = await plan({ streets: [{ line, avoid: true }] })
    for (const r of during) {
      const taken = edgesAlong(graph, r.geometry)
      expect([...wrong].filter((e) => taken.has(e))).toEqual([])
    }
    const after = await plan({ streets: [] })
    expect(after.map((r) => r.geometry)).toEqual(before.map((r) => r.geometry))
  }, 30_000)

  it('un trottoir confirmé retire le passage de la liste à surveiller', async () => {
    const routes = await plan({ min_grade: 'C' })
    const found = routes.map((r) => [r, watchList(r).passages[0]]).find(([, p]) => p)
    if (!found) return
    const [route, p] = found
    const line = lineBetween(route.geometry, p.from_m, p.from_m + p.length_m)
    const graphNow = withAnswers(graph, [{ line, walk: true }])
    for (const e of edgesAlong(graph, line)) expect(graphNow.edgeSafety[e].unsure).toBe(false)
  }, 30_000)

  it('une réponse abîmée est ignorée, elle n’empêche pas de courir', async () => {
    expect((await plan({ streets: [{ line: null }, { line: [[4.8, null]] }] })).length).toBeGreaterThan(0)
  }, 30_000)
})
