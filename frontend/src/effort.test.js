import { describe, expect, it } from 'vitest'
import { closeClimb, energy, learnedPace, runFactor } from './effort'

/**
 * Ce que coûte une sortie : sa montée, ses calories, et l'allure qu'on y tient
 * à plat. Des chiffres qu'on croit sur parole : ils ne doivent ni inventer une
 * allure sur deux sorties, ni prendre la météo pour une côte.
 */

const pas = 50 / (111_320 * Math.cos((47.9 * Math.PI) / 180))
const droite = (n) => Array.from({ length: n }, (_, i) => [7.2 + i * pas, 47.9])
const MAINTENANT = new Date('2026-12-23T12:00:00Z')
const sortie = (jours, extra = {}) => ({
  ranAt: new Date(MAINTENANT - jours * 86_400_000).toISOString(),
  sport: 'run',
  actual_distance_m: 10_000,
  actual_duration_s: 3500,
  ...extra,
})

describe('la montée et la descente d’une boucle', () => {
  const boucle = [[7.2, 47.9], [7.21, 47.9], [7.2, 47.9001]]

  it('se rejoignent au retour : l’écart, c’est la météo', () => {
    expect(closeClimb(72, 64, boucle)).toEqual([68, 68])
  })

  it('restent telles quelles quand on finit ailleurs, ou trop loin du compte', () => {
    expect(closeClimb(72, 64, [[7.2, 47.9], [7.25, 47.9]])).toEqual([72, 64])
    expect(closeClimb(120, 40, boucle)).toEqual([120, 40])
    expect(closeClimb(72, null, boucle)).toEqual([72, null])
  })
})

describe('ce que coûte la pente d’une sortie', () => {
  it('se lit sur les altitudes du baromètre, pas sur celles du GPS', () => {
    const cote = { track: droite(41), track_alt: droite(41).map((_, i) => 200 + 2.5 * i), actual_ascent_source: 'baro' }
    expect(runFactor(cote)).toBeCloseTo(1.2225, 2)
    expect(runFactor({ ...cote, actual_ascent_source: 'gps' })).toBe(1)
    expect(runFactor({ ...cote, climb_factor: 1.08 })).toBe(1.08)
    expect(runFactor({ ...cote, sport: 'bike' })).toBe(1)
  })

  it('entre dans les calories à pied', () => {
    expect(energy(10_000, 80, 'run')).toBeCloseTo(760)
    expect(energy(10_000, 80, 'run', 1.1)).toBeCloseTo(836)
    expect(energy(10_000, 80, 'bike', 1.1)).toBeCloseTo(240)
  })
})

describe('l’allure apprise', () => {
  it('attend trois sorties à pied', () => {
    expect(learnedPace([sortie(1), sortie(3)], MAINTENANT)).toBeNull()
    expect(learnedPace([sortie(1), sortie(3), sortie(5, { sport: 'bike' })], MAINTENANT)).toBeNull()
    expect(learnedPace([sortie(1), sortie(3), sortie(5)], MAINTENANT)).toBe(350)
  })

  it('est celle du milieu, au plat, à cinq secondes près', () => {
    const lente = sortie(2, { actual_duration_s: 5000 })
    expect(learnedPace([lente, sortie(3), sortie(5)], MAINTENANT)).toBe(350)
    const cotes = [1, 2, 3].map((j) => sortie(j, { actual_duration_s: 3850, climb_factor: 1.1 }))
    expect(learnedPace(cotes, MAINTENANT)).toBe(350)
  })

  it('prend le mois, et remonte à trois mois s’il est vide', () => {
    const vieilles = [40, 50, 60].map((j) => sortie(j, { actual_duration_s: 4000 }))
    expect(learnedPace(vieilles, MAINTENANT)).toBe(400)
    expect(learnedPace([...vieilles, sortie(1), sortie(2), sortie(3)], MAINTENANT)).toBe(350)
    expect(learnedPace([100, 120, 130].map((j) => sortie(j)), MAINTENANT)).toBeNull()
  })

  it('laisse de côté le tour du pâté de maisons', () => {
    expect(learnedPace([sortie(1), sortie(2), sortie(3, { actual_distance_m: 800 })], MAINTENANT)).toBeNull()
  })
})
