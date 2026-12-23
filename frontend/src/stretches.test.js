import { describe, expect, it } from 'vitest'
import { streetKind, streetLine, streetTotals, watchList } from './stretches'

/**
 * Les rues d'une boucle rangées en quatre sortes, et les bouts de route
 * regroupés en passages à surveiller. Ce qui compte : un trottoir seulement
 * probable au bord d'une grande rue n'est jamais rangé avec les rues calmes, et
 * un carrefour de trente mètres ne coupe pas en deux la route qu'on longe.
 */
const seg = (length_m, separation, speed_kmh, level = 'safe', road = '') => ({ length_m, separation, speed_kmh, level, road })
const calme = (m) => seg(m, 1.5, 50)
const passante = (m, road = 'Route de Colmar') => seg(m, 1.5, 50, 'caution', road)
const nue = (m, road = 'D 430') => seg(m, 0, 80, 'risk', road)
// Vers l'est, sur l'équateur : un degré fait 111 195 m.
const droite = (segments) => {
  const m = segments.reduce((a, s) => a + s.length_m, 0)
  return { distance_m: m, segments, geometry: [[0, 0], [m / 111_195, 0]] }
}

describe('la sorte de rue', () => {
  it('distingue sans voitures, rue calme, route passante et route sans trottoir', () => {
    expect(streetKind(seg(1, 2, 90))).toBe('sure')
    expect(streetKind(calme(1))).toBe('calme')
    expect(streetKind(seg(1, 0, 30))).toBe('calme')
    expect(streetKind(passante(1))).toBe('axe')
    expect(streetKind(seg(1, 1, 50, 'caution'))).toBe('route')
    expect(streetKind(nue(1))).toBe('route')
  })

  it('ne compte pas sur le trottoir à vélo', () => {
    expect(streetKind(seg(1, 0, 50), 'bike')).toBe('calme')
    expect(streetKind(seg(1, 0, 70, 'caution'), 'bike')).toBe('axe')
    expect(streetKind(nue(1), 'bike')).toBe('route')
    expect(streetKind(seg(1, 1, 30), 'bike')).toBe('calme')
  })
})

describe('les totaux', () => {
  it('additionnent les mètres de chaque sorte', () => {
    expect(streetTotals(droite([seg(600, 2, 30), calme(300), passante(80), nue(20)]))).toEqual({ sure: 600, calme: 300, axe: 80, route: 20 })
  })

  it('d’un ancien favori, qui ne garde que le niveau, reprennent la part hors chaussée', () => {
    const vieux = { distance_m: 1000, safety: { protected_share: 0.6 }, segments: [{ length_m: 900, level: 'safe' }, { length_m: 100, level: 'caution' }] }
    expect(streetTotals(vieux)).toEqual({ sure: 600, calme: 300, axe: 100, route: 0 })
  })

  it('se taisent sans rues reconnues', () => {
    expect(streetTotals({ distance_m: 1000, segments: [] })).toBeNull()
    expect(streetTotals({ distance_m: 1000, segments: [{ length_m: 1000, level: 'unknown' }] })).toBeNull()
  })
})

describe('les passages à surveiller', () => {
  it('se suivent dans l’ordre du parcours, avec leur nom, leur borne et leur milieu', () => {
    const { passages, total_m, rest_m } = watchList(droite([calme(1000), passante(400, 'Rue du Markstein'), calme(1000), nue(600)]))
    expect(passages.map(({ kind, name, from_m, length_m }) => [kind, name, from_m, length_m])).toEqual([
      ['axe', 'Rue du Markstein', 1000, 400],
      ['route', 'D 430', 2400, 600],
    ])
    expect(passages[0].mid[0] * 111_195).toBeCloseTo(1200, 0)
    expect([total_m, rest_m]).toEqual([1000, 0])
  })

  it('ne sont pas coupés par un carrefour, et gardent le nom et la sorte du plus long bout', () => {
    const { passages } = watchList(droite([passante(100, 'Rue courte'), calme(40), nue(300, 'D 5')]))
    expect(passages).toHaveLength(1)
    expect(passages[0]).toMatchObject({ kind: 'route', name: 'D 5', from_m: 0, length_m: 440 })
  })

  it('laissent les traversées de quelques mètres dans le reste', () => {
    const { passages, total_m, rest_m } = watchList(droite([passante(20), calme(500), passante(300), calme(500), nue(30)]))
    expect(passages).toHaveLength(1)
    expect([total_m, rest_m]).toEqual([350, 50])
  })

  it('ne dépassent pas huit : les plus longs, toujours dans l’ordre', () => {
    const bouts = Array.from({ length: 10 }, (_, i) => [passante(150 + i * 10), calme(500)]).flat()
    const { passages, rest_m } = watchList(droite(bouts))
    expect(passages).toHaveLength(8)
    expect(passages[0].length_m).toBe(170)
    expect(rest_m).toBe(310)
  })
})

describe('la rue où l’on est', () => {
  const m = (line) => Math.round((line[1][0] - line[0][0]) * 111_195)
  const route = droite([calme(500), passante(100, 'D 430'), passante(150, 'D 430'), calme(500)])

  it('va d’un bout à l’autre de la rue du même nom', () => {
    expect(m(streetLine(route, 620))).toBe(250)
  })

  it('d’une longue rue, ne garde que les alentours', () => {
    expect(m(streetLine(droite([passante(5000)]), 2500))).toBe(600)
  })

  it('sans rues reconnues, ne dit rien', () => {
    expect(streetLine({ geometry: [[0, 0], [1, 0]], segments: [] }, 10)).toBeNull()
    expect(streetLine(null, 10)).toBeNull()
  })
})
