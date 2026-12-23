import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fromCompact } from './extract'
import { buildGraph } from './graph'
import { Candidate } from './loops'
import { SETTINGS, planLoops, pleasure, tryWishes } from './service'
import { buildProfile } from './weights'

/**
 * Ce qu'on demande — une montée, un terrain — et ce que l'app en tient.
 *
 * Le générateur s'arrêtait à huit boucles de la bonne longueur, sans regarder
 * si elles montaient assez : sur 7 villes et 24 demandes chacune, la première
 * boucle tenait la demande 82 fois sur 168. Ici le relief est inventé au-dessus
 * de Beaune : une pente régulière vers l'ouest, ou rien du tout.
 */
const dir = new URL('./__fixtures__/parity/', import.meta.url)
const extract = fromCompact(JSON.parse(gunzipSync(readFileSync(new URL('extract-beaune.json.gz', dir))).toString('utf8')))
const graph = buildGraph(extract, { sport: 'run' })
const relief = (height) => async (routes) => routes.map((coords) => ({ values: coords.map(height), coarse: false }))
// 4 m tous les cent mètres vers l'ouest, plat à l'est du départ.
const hill = ([lon]) => Math.max(0, (4.8395 - lon) * 76_000 * 0.04)
const deps = (height, settings = {}) => ({
  loadGraph: async () => graph,
  fetchElevations: relief(height),
  wind: async () => null,
  settings: { ...SETTINGS, widenBudgetMs: Infinity, ...settings },
})
const ask = { lat: 47.0245, lon: 4.8395, sport: 'run', distance_km: 5, limit: 5, time_of_day: 'day' }

describe('les tirages réglés sur ce qui a manqué', () => {
  it('trouvent plus de boucles qui tiennent la montée demandée', async () => {
    const held = async (holdBudgetMs) => {
      const { routes } = await planLoops({ ...ask, climb_m: 20 }, deps(hill, { holdBudgetMs }))
      return routes.filter((r) => Math.abs(r.ascent_m - 20) <= 10).length
    }
    expect(await held(Infinity)).toBeGreaterThan(await held(0))
  }, 60_000)

  it('rendent le bitume ou les chemins plus chers, sans toucher au profil de départ', () => {
    const profile = buildProfile('mixed', 'safe', false)
    const cost = (p, surface) => p.factors.get(surface)
    expect(cost(profile.tuned({ lean: 1 }), 'paved') / cost(profile, 'paved')).toBeCloseTo(1.6)
    expect(cost(profile.tuned({ lean: 1 }), 'trail')).toBe(cost(profile, 'trail'))
    expect(cost(profile.tuned({ lean: -1 }), 'trail') / cost(profile, 'trail')).toBeCloseTo(1.6)
    expect(cost(profile.tuned({ lean: -1 }), 'paved')).toBe(cost(profile, 'paved'))
    expect(cost(profile.tuned({}), 'paved')).toBe(cost(profile, 'paved'))
  })
})

/** « Peu probable ici, +50 m au mieux » — dit avant de chercher. */
describe("l'essai rapide", () => {
  it('compte les boucles qui tiennent la demande', async () => {
    const { count, closest } = await tryWishes({ ...ask, elevation: 'flat' }, deps(() => 100))
    expect(count).toBeGreaterThan(0)
    expect(closest.climb_m).toBe(0)
  }, 60_000)

  it('dit ce qui s’en approche le plus, et ce qui marche à côté', async () => {
    const { count, closest, nearby } = await tryWishes({ ...ask, elevation: 'hilly', surface: 'road' }, deps(() => 100))
    expect(count).toBe(0)
    expect(closest.climb_m).toBe(0)
    // Un seul réglage change à la fois, et seulement s'il donne des boucles.
    const flat = nearby.find((n) => n.elevation === 'flat')
    expect(flat.surface).toBe('road')
    expect(flat.count).toBeGreaterThan(0)
    expect(nearby.every((n) => n.count > 0)).toBe(true)
    expect(nearby.some((n) => n.elevation === 'hilly')).toBe(false)
  }, 60_000)

  it('ne dit rien quand le relief ne répond pas', async () => {
    const result = await tryWishes({ ...ask, elevation: 'hilly' }, { ...deps(hill), fetchElevations: async () => [] })
    expect(result).toBe(null)
  }, 60_000)
})

/** À note égale, la plus agréable d'abord : du vert, un sentier balisé, peu de changements de rue. */
describe("l'agrément", () => {
  const streets = {
    edgeLen: [500, 500, 500, 500],
    edgeGreen: [1, 1, 0, 0],
    edgeMarked: [1, 1, 0, 0],
    edgeName: ['Allée du Bois', 'Allée du Bois', 'Rue Haute', 'Rue Basse'],
  }

  it('préfère le vert et les longues lignes droites aux rues qui changent', () => {
    expect(pleasure(new Candidate([0, 1], []), streets)).toBeCloseTo(0.95)
    expect(pleasure(new Candidate([2, 3], []), streets)).toBeCloseTo(0.15)
  })

  it('ne rattrape jamais une note', () => {
    // Un cran vaut 0,9 ; deux boucles gardées partagent au plus 55 % de leurs rues.
    const variety = 0.45 * 0.55 + 0.3
    expect(variety + 0.1 + SETTINGS.pleasureWeight).toBeLessThan(0.9)
  })
})
