import mlcontour from 'maplibre-contour'
import { describe, expect, it } from 'vitest'
import { CONTOUR_TILES, SHADE_TILES } from './contours'

/** Les adresses du relief de « Nature », écrites à la main : une seule faute, et la carte n'a plus de courbes. */

describe('le relief de « Nature »', () => {
  it('ses adresses sont celles que maplibre-contour sait lire', () => {
    const dem = new mlcontour.DemSource({ url: 'https://exemple.test/{z}/{x}/{y}.webp', worker: false })
    expect(SHADE_TILES).toBe(dem.sharedDemProtocolUrl)
    expect(CONTOUR_TILES).toBe(dem.contourProtocolUrl({ thresholds: { 11: [100, 500], 12: [40, 200], 13: [20, 100] } }))
  })
})
