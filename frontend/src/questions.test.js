import { describe, expect, it } from 'vitest'
import { questionsAfter } from './questions'

/**
 * Les questions du retour : seulement sur ce qu'on a vraiment longé, une fois
 * par rue, et trois au plus. Un questionnaire, on ne le remplit pas.
 */
const M = 1 / 111_195
const seg = (length_m, unsure, road = 'Rue calme') => ({ length_m, road, level: unsure ? 'caution' : 'safe', separation: unsure ? 1.5 : 2, speed_kmh: 50 })
const course = (segments, extra = {}) => {
  const total = segments.reduce((a, s) => a + s.length_m, 0)
  return { distance_m: total, segments, geometry: Array.from({ length: Math.round(total / 50) + 1 }, (_, i) => [i * 50 * M, 0]), ...extra }
}
const route = course([seg(1000, false), seg(400, true, 'Route de Colmar'), seg(1000, false), seg(200, true, 'Rue du Stade'), seg(1000, false)])

describe('les questions du retour', () => {
  it('demande s’il y avait un trottoir le long des routes incertaines, la plus longue d’abord', () => {
    const asked = questionsAfter(route, route.geometry)
    expect(asked.map((q) => [q.kind, q.name, Math.round(q.length_m)])).toEqual([['walk', 'Route de Colmar', 400], ['walk', 'Rue du Stade', 200]])
    expect(asked[0].line.length).toBeGreaterThan(1)
  })

  it('ne demande rien d’une rue où l’on n’est pas passé', () => {
    expect(questionsAfter(route, route.geometry.slice(0, 30)).map((q) => q.name)).toEqual(['Route de Colmar'])
    expect(questionsAfter(route, null)).toEqual([])
    expect(questionsAfter(null, route.geometry)).toEqual([])
  })

  it('ne redemande pas ce qu’on a déjà dit', () => {
    const [q] = questionsAfter(route, route.geometry)
    expect(questionsAfter(route, route.geometry, 'run', [{ kind: 'walk', lon: q.mid[0], lat: q.mid[1], line: q.line }]).map((x) => x.name)).toEqual(['Rue du Stade'])
  })

  it('à tours, une rue ne se demande qu’une fois', () => {
    const lap = [seg(600, false), seg(300, true, 'Rue du Lac')]
    // Quatre cent cinquante mètres, et retour : le tour finit où il commence.
    const out = Array.from({ length: 10 }, (_, i) => [i * 50 * M, 0])
    const there = [...out, ...out.slice(0, -1).reverse()]
    const laps = { ...course([...lap, ...lap]), geometry: [...there, ...there] }
    expect(questionsAfter(laps, there)).toHaveLength(1)
  })

  it('après un détour, demande si l’on évite la rue la prochaine fois, avant le reste', () => {
    const avoided = [{ name: 'D 430', line: [[0, 0.01], [0.004, 0.01]] }]
    const asked = questionsAfter({ ...route, dodged: avoided }, route.geometry)
    expect(asked[0]).toMatchObject({ kind: 'avoid', name: 'D 430' })
    expect(asked[0].mid[0]).toBeCloseTo(0.002, 5)
  })

  it('trois au plus, et aucune de trottoir à vélo', () => {
    const many = course(Array.from({ length: 6 }, (_, i) => [seg(300, false), seg(200, true, `Rue ${i}`)]).flat())
    expect(questionsAfter(many, many.geometry)).toHaveLength(3)
    expect(questionsAfter(many, many.geometry, 'bike')).toEqual([])
  })
})
