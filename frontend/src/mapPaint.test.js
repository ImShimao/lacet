import { describe, expect, it } from 'vitest'
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { paintMap, shadeRelief } from './mapPaint'

/** Les fonds repeints : un style que MapLibre refuserait laisse une carte vide. */

const line = (id) => ({ id, type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', paint: { 'line-color': '#f00', 'line-width': 2 } })
const fill = (id) => ({ id, type: 'fill', source: 'openmaptiles', 'source-layer': 'landuse', paint: { 'fill-color': '#f00', 'fill-outline-color': '#0f0' } })
const LIBERTY = {
  version: 8,
  sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#fff' } },
    fill('park'),
    fill('landuse_residential'),
    { ...fill('building'), minzoom: 13, maxzoom: 14 },
    line('road_path_pedestrian'),
    line('road_minor'),
    { id: 'poi_transit', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi' },
    { id: 'highway-name-minor', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', minzoom: 15, layout: { 'text-field': ['get', 'name'] } },
  ],
}

describe('les fonds repeints', () => {
  for (const name of ['fiord', 'streets', 'forest', 'paper']) {
    it(`« ${name} » reste un style que MapLibre accepte, sans arrêts de bus ni parc régional`, () => {
      const style = shadeRelief(paintMap(LIBERTY, name))
      expect(validateStyleMin(style).map((e) => e.message)).toEqual([])
      const ids = style.layers.map((l) => l.id)
      expect(ids).not.toContain('poi_transit')
      expect(ids).not.toContain('park')
      // Le relief passe sous toutes les rues : au-dessus, il les griserait.
      expect(ids.indexOf('relief')).toBeLessThan(ids.findIndex((id) => id.startsWith('road_')))
      expect(JSON.stringify(style.layers)).not.toContain('#f00')
    })
  }

  it('ne modifie pas le style reçu', () => {
    const before = JSON.stringify(LIBERTY)
    paintMap(LIBERTY, 'forest')
    expect(JSON.stringify(LIBERTY)).toBe(before)
  })
})
