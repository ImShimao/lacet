import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fromCompact } from './extract'
import { haversineM } from './geo'
import { buildGraph } from './graph'
import { planDetour } from './service'
import { DEFAULTS } from '../FiltersSheet.jsx'
import { wayBackRequest } from '../request'

/**
 * « Rentrer », en course libre : aucun parcours, seulement un départ quelque part
 * derrière soi. Le chemin est jugé comme une boucle, et sa note se montre : au plus
 * court, il pouvait ramener le long d'une grande route sans le dire.
 */
const extract = fromCompact(JSON.parse(gunzipSync(readFileSync(new URL('./__fixtures__/parity/extract-beaune.json.gz', import.meta.url))).toString('utf8')))
const graph = buildGraph(extract, { sport: 'run' })
const home = [4.8395, 47.0245]

describe('le retour d’une course libre', () => {
  for (const here of [[4.85, 47.03], [4.83, 47.018], [4.8395, 47.034]]) {
    it(`de ${here} : jusqu’à la porte, avec sa note et ses rues`, async () => {
      const found = await planDetour(
        { request: wayBackRequest(DEFAULTS, home, here), position: here, geometry: [home, here], home, travelledM: 3000 },
        { loadGraph: async () => graph, now: () => new Date('2026-12-22T11:00:00Z') },
      )
      expect(['A', 'B', 'C']).toContain(found.grade)
      expect(haversineM(found.coords.at(-1), home)).toBeLessThan(30)
      expect(found.connectM).toBeGreaterThanOrEqual(haversineM(here, home) - 60)
      expect(found.segments.length).toBeGreaterThan(0)
      expect(found.steps.length).toBeGreaterThan(0)
    })
  }

  it('demande assez de rues pour aller d’un bout à l’autre', () => {
    // Le disque chargé fait six dixièmes de la distance demandée (`extractRadiusM`).
    const far = wayBackRequest(DEFAULTS, home, [4.95, 47.08])
    expect(far.distance_km * 600).toBeGreaterThan(haversineM(home, [4.95, 47.08]))
    expect(far).toMatchObject({ lon: home[0], lat: home[1] })
    expect(wayBackRequest(DEFAULTS, home, [4.84, 47.0245]).distance_km).toBeGreaterThanOrEqual(3)
  })
})
