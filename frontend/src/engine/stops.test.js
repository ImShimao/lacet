import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fromCompact } from './extract'
import { haversineM } from './geo'
import { buildGraph } from './graph'
import { SETTINGS, leastThrough, planLoops } from './service'
import { bestOrders } from './stops'

/**
 * Deux ou trois étapes dans une même boucle : un parc, puis chez un ami.
 *
 * L'app n'acceptait qu'un point de passage. Avec plusieurs, elle choisit
 * l'ordre, tient la distance demandée, et dit tout de suite la distance
 * minimale quand on en demande trop peu.
 */
describe("l'ordre des étapes", () => {
  it('commence par le plus court, et ne compte qu’une fois un ordre et son inverse', () => {
    // Trois étapes en ligne : 1 à 100 m du départ, 2 à 200 m, 3 à 300 m.
    const line = [0, 100, 200, 300]
    const between = line.map((a) => line.map((b) => Math.abs(a - b)))
    const orders = bestOrders(between)
    expect(orders).toHaveLength(3)
    expect(orders[0]).toEqual({ order: [1, 2, 3], m: 600 })
  })

  it('écarte une étape où l’on ne peut pas aller', () => {
    expect(bestOrders([[0, 100, Infinity], [100, 0, Infinity], [Infinity, Infinity, 0]])).toEqual([])
  })
})

describe('une boucle par plusieurs étapes', () => {
  const dir = new URL('./__fixtures__/parity/', import.meta.url)
  const extract = fromCompact(JSON.parse(gunzipSync(readFileSync(new URL('extract-beaune.json.gz', dir))).toString('utf8')))
  const graph = buildGraph(extract, { sport: 'run' })
  const deps = {
    loadGraph: async () => graph,
    fetchElevations: async () => [],
    wind: async () => null,
    settings: { ...SETTINGS, widenBudgetMs: Infinity, holdBudgetMs: 0 },
  }
  const stops = [
    { lat: 47.0305, lon: 4.8395 },
    { lat: 47.0245, lon: 4.8475 },
    { lat: 47.0205, lon: 4.8345 },
  ]
  const ask = { lat: 47.0245, lon: 4.8395, distance_km: 6, sport: 'run', limit: 5, time_of_day: 'day' }
  const near = (route, stop) => Math.min(...route.geometry.map((p) => haversineM(p, [stop.lon, stop.lat])))

  it.each([2, 3])('passe par les %i et tient la distance', async (n) => {
    const { routes } = await planLoops({ ...ask, stops: stops.slice(0, n) }, deps)
    expect(routes.length).toBeGreaterThan(0)
    for (const route of routes) {
      for (const stop of stops.slice(0, n)) expect(near(route, stop)).toBeLessThan(120)
      expect(route.distance_m).toBeGreaterThanOrEqual(5400)
      expect(route.distance_m).toBeLessThanOrEqual(6600)
      expect(route.laps).toBe(1)
    }
  }, 60_000)

  it('une seule étape reste le point de passage d’avant', async () => {
    const shape = ({ routes }) => routes.map((r) => r.distance_m)
    const one = await planLoops({ ...ask, stops: stops.slice(0, 1) }, deps)
    expect(shape(one)).toEqual(shape(await planLoops({ ...ask, via: stops[0] }, deps)))
  }, 60_000)

  it('dit la distance minimale quand on en demande trop peu', async () => {
    const least = await leastThrough({ ...ask, stops }, deps)
    expect(least).toBeGreaterThan(2000)
    expect(least).toBeLessThan(6000)
    await expect(planLoops({ ...ask, distance_km: 1.5, stops }, deps)).rejects.toThrow(/au moins \d,\d km/)
  }, 60_000)

  it('refuse plus de trois étapes', async () => {
    await expect(planLoops({ ...ask, stops: [...stops, ...stops] }, deps)).rejects.toThrow(/stops/)
  })
})
