/**
 * Ce que dit la page « Progression » : elle compare la personne à elle-même, et
 * ne félicite que d'un progrès réel. Chaque essai fixe l'heure qu'il est.
 */
import { describe, expect, it } from 'vitest'
import { bestRuns, effortsOf, faster, monthsOf, weeksOf, yearsOf } from './progress'

const NOW = new Date(2026, 11, 20, 18)
const run = (y, m, d, km, perKm = 360, extra = {}) => ({
  ranAt: new Date(y, m - 1, d, 9).toISOString(),
  sport: 'run',
  actual_distance_m: km * 1000,
  actual_duration_s: km * perKm,
  ...extra,
})

describe('les semaines et l’année', () => {
  it('range douze semaines, du lundi au dimanche, et dit l’habitude sans la semaine en cours', () => {
    const w = weeksOf([run(2026, 12, 14, 5), run(2026, 12, 20, 6), run(2026, 12, 13, 12), run(2026, 9, 1, 40)], 'run', NOW)
    expect(w.bars).toHaveLength(12)
    expect(w.bars.at(-1).m).toBe(11000)
    expect(w.bars.at(-2).m).toBe(12000)
    expect(w.m).toBe(11000)
    // Une seule semaine courue avant celle-ci : rien d'habituel encore.
    expect(w.habit_m).toBeNull()
  })

  it('l’habitude est la semaine du milieu, parmi celles depuis la première sortie', () => {
    const w = weeksOf([run(2026, 11, 24, 10), run(2026, 12, 1, 20), run(2026, 12, 8, 14), run(2026, 12, 15, 3)], 'run', NOW)
    expect(w.habit_m).toBe(14000)
  })

  it('additionne l’année mois par mois, sans mêler le vélo', () => {
    const y = monthsOf([run(2026, 1, 1, 10, 360, { actual_ascent_m: 100 }), run(2026, 12, 2, 5), run(2025, 12, 31, 50), run(2026, 3, 3, 40, 150, { sport: 'bike' })], 'run', 2026)
    expect(y.bars).toHaveLength(12)
    expect(y.bars.map((b) => b.m)).toEqual([10000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5000])
    expect(y).toMatchObject({ m: 15000, count: 2, time_s: 5400, ascent_m: 100 })
  })

  it('compte depuis la première sortie, année par année', () => {
    const y = yearsOf([run(2024, 5, 1, 10), run(2026, 12, 2, 5)], 'run', NOW)
    expect(y.bars.map((b) => b.m)).toEqual([10000, 0, 5000])
    expect(y.m).toBe(15000)
  })

  it('ne dit pas zéro mètre de montée quand rien ne l’a mesurée', () => {
    expect(monthsOf([run(2026, 1, 1, 10)], 'run', 2026).ascent_m).toBeNull()
  })
})

describe('tes efforts', () => {
  it('juge chaque sortie sur le mois qui la précède, jamais sur la suite', () => {
    const before = [1, 3, 5].map((d) => run(2026, 11, d, 6))
    const after = [run(2026, 12, 18, 30), run(2026, 12, 19, 30)]
    const small = run(2026, 11, 10, 3)
    const big = run(2026, 11, 12, 14)
    const all = [...before, small, big, ...after]
    expect(effortsOf([small], all)).toEqual([1, 0, 0, 0])
    expect(effortsOf([big], all)).toEqual([0, 0, 0, 1])
    // Les trois premières n'ont pas d'habitude à laquelle se comparer.
    expect(effortsOf(before, all)).toEqual([0, 0, 0, 0])
  })
})

describe('« Tu cours plus vite »', () => {
  const month = (m, perKm) => [2, 6, 10, 14].map((d) => run(2026, m, d, 6, perKm))

  it('le dit quand l’allure des sorties tranquilles baisse mois après mois', () => {
    const f = faster([...month(10, 432), ...month(11, 426), ...month(12, 420)], NOW)
    expect(f.points.map((p) => p.seconds)).toEqual([2160, 2130, 2100])
    expect(f.gain_s).toBe(60)
    expect(f.trend).toBe('faster')
  })

  it('ne félicite pas pour quelques secondes', () => {
    expect(faster([...month(11, 420), ...month(12, 418)], NOW).trend).toBe('steady')
  })

  it('dit aussi quand on va moins vite', () => {
    expect(faster([...month(11, 400), ...month(12, 420)], NOW).trend).toBe('slower')
  })

  it('se tait avec un seul mois, ou trop peu de sorties dans le mois', () => {
    expect(faster(month(12, 400), NOW)).toBeNull()
    expect(faster([...month(11, 420), run(2026, 12, 3, 6, 300)], NOW)).toBeNull()
  })

  it('se tait quand la dernière mesure est vieille', () => {
    expect(faster([...month(5, 432), ...month(6, 400)], NOW)).toBeNull()
  })

  it('une course courue à fond ne fait pas croire à un progrès', () => {
    const all = [...month(10, 420), ...month(11, 420), ...month(12, 420), run(2026, 12, 18, 15, 300)]
    expect(faster(all, NOW).trend).toBe('steady')
  })
})

describe('tes records', () => {
  it('garde le meilleur temps de chaque distance, avec sa sortie', () => {
    const a = run(2026, 12, 3, 6, 400, { bests: { 1: 390, 5: 2004 } })
    const b = run(2026, 12, 6, 11, 410, { bests: { 1: 381, 5: 2050, 10: 4132 }, actual_ascent_m: 315 })
    const r = bestRuns([a, b])
    expect(r.times.map((x) => [x.km, x.seconds, x.run])).toEqual([[1, 381, b], [5, 2004, a], [10, 4132, b], [21, null, null]])
    expect(r.longest).toBe(b)
    expect(r.highest).toBe(b)
  })

  it('ne montre le marathon qu’à qui l’a couru', () => {
    expect(bestRuns([run(2026, 12, 6, 43, 360, { bests: { 42: 15000 } })]).times.at(-1).km).toBe(42)
  })

  it('n’a pas de temps par distance à vélo, mais la plus longue et la plus haute', () => {
    const v = run(2026, 6, 6, 40, 150, { sport: 'bike', actual_ascent_m: 600 })
    const r = bestRuns([v, run(2026, 6, 7, 5)], 'bike')
    expect(r.times).toEqual([])
    expect(r.longest).toBe(v)
  })
})
