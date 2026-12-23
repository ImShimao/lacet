import { describe, expect, it } from 'vitest'
import { bestHour, ideaOf, ideaRoutes } from './idea'

/** L'idée du jour, sur des semaines inventées : habitude, effort, repos, reprise, pluie. */
const NOW = new Date(2026, 11, 21, 9, 30)
const run = (daysAgo, km) => ({ ranAt: new Date(NOW - daysAgo * 86_400_000).toISOString(), sport: 'run', actual_distance_m: km * 1000, actual_duration_s: km * 390 })
const month = [run(6, 8), run(9, 7), run(12, 8), run(15, 9), run(18, 7.5)]

describe('la distance', () => {
  it('se tait sans trois sorties dans le mois', () => {
    expect(ideaOf([], NOW)).toBeNull()
    expect(ideaOf([run(3, 8), run(5, 8), run(40, 8)], NOW)).toBeNull()
  })

  it('courte et facile après une sortie dure', () => {
    const idea = ideaOf([run(2, 9.5), ...month], NOW)
    expect(idea).toMatchObject({ level: 0, why: { kind: 'hard', m: 9500, days: 2 } })
    expect(idea.km).toBe(5)
  })

  it('le lendemain d’une sortie très dure : repos, aucune idée', () => {
    expect(ideaOf([run(1, 15), ...month], NOW)).toBeNull()
    expect(ideaOf([run(2, 15), ...month], NOW)?.level).toBe(0)
  })

  it('reprise après dix jours d’arrêt : on repart court', () => {
    expect(ideaOf([run(12, 8), run(14, 8), run(16, 8)], NOW)).toMatchObject({ km: 5, level: 0, why: { kind: 'back', days: 12 } })
  })

  it('quatre jours de repos : un peu plus, jamais au-delà de la plus longue du mois', () => {
    expect(ideaOf([run(5, 8), run(9, 8), run(12, 10)], NOW)).toMatchObject({ km: 9, why: { kind: 'fresh', days: 5 } })
    expect(ideaOf([run(5, 8), run(9, 8), run(12, 8)], NOW).km).toBe(8)
  })

  it('sinon, comme d’habitude', () => {
    expect(ideaOf([run(1, 6), ...month], NOW)).toMatchObject({ km: 8, level: 1, why: { kind: 'usual' } })
  })

  it('pas un jour où l’on a déjà couru, ni le soir', () => {
    expect(ideaOf([run(0.05, 5), ...month], NOW)).toBeNull()
    expect(ideaOf(month, new Date(2026, 11, 21, 20, 5))).toBeNull()
  })

  it('le vélo ne compte pas', () => {
    expect(ideaOf(month.map((r) => ({ ...r, sport: 'bike' })), NOW)).toBeNull()
  })
})

describe('les boucles', () => {
  it('celle qui demande plus que prévu passe derrière', () => {
    const steep = { id: 'raide', distance_m: 5000, elevation_profile: Array.from({ length: 51 }, (_, i) => ({ dist_m: i * 100, ele_m: i % 20 < 10 ? (i % 20) * 15 : (20 - (i % 20)) * 15 })) }
    const flat = { id: 'plate', distance_m: 5000 }
    expect(ideaRoutes([steep, flat], month, 0).map((r) => r.id)).toEqual(['plate', 'raide'])
  })

  it('la mieux notée d’abord, même un peu plus dure', () => {
    const loops = ['C', 'B', 'A'].map((grade) => ({ id: grade, distance_m: 5000, safety: { grade } }))
    expect(ideaRoutes(loops, month, 0).map((r) => r.id)).toEqual(['A', 'B', 'C'])
  })
})

describe('l’heure', () => {
  const night = (at) => at.getHours() < 8 || at.getHours() >= 17
  const day = (temps, rains = {}) => temps.map((temp, i) => [new Date(2026, 11, 21, 9 + i).getTime() / 1000, temp, rains[9 + i] ?? 0])
  const winter = [1, 3, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0]

  it('l’hiver, la plus douce', () => {
    const { hours, best, rain, night: dark } = bestHour(day(winter), 1800, night, NOW)
    expect(new Date(hours[best].at).getHours()).toBe(13)
    expect([rain, dark]).toEqual([false, false])
  })

  it('la pluie passe avant le froid', () => {
    const { hours, best } = bestHour(day(winter, { 12: 1, 13: 2, 14: 1 }), 1800, night, NOW)
    expect(new Date(hours[best].at).getHours()).toBe(11)
  })

  it('l’été, la fraîche', () => {
    const { hours, best } = bestHour(day([19, 22, 25, 27, 29, 30, 31, 31, 30, 28, 26, 24]), 1800, () => false, NOW)
    expect(new Date(hours[best].at).getHours()).toBe(9)
  })

  it('une sortie de deux heures part plus tôt, pour finir avant la nuit', () => {
    const late = day([5, 5, 5, 5, 5, 5, 6, 9, 3, 2, 1, 0])
    const at = (seconds) => {
      const { hours, best, night: dark } = bestHour(late, seconds, night, NOW)
      return [new Date(hours[best].at).getHours(), dark]
    }
    expect(at(1800)).toEqual([16, false])
    expect(at(7000)).toEqual([15, false])
  })

  it('de la pluie partout : il le dit', () => {
    expect(bestHour(day(winter, Object.fromEntries(winter.map((_, i) => [9 + i, 1]))), 1800, night, NOW).rain).toBe(true)
  })

  it('sans prévision, ou la journée finie : rien', () => {
    expect(bestHour(undefined, 1800, night, NOW)).toBeNull()
    expect(bestHour(day(winter), 1800, night, new Date(2026, 11, 21, 20, 30))).toBeNull()
  })
})
