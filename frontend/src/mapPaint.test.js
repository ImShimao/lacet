import { describe, expect, it } from 'vitest'
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { paintMap, paintNight, shadeRelief } from './mapPaint'
import { MAP_STYLES, offlineStyleFor, styleByKey } from './mapStyles'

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

describe('« Nuit »', () => {
  const place = (id) => ({ id, type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', layout: { 'text-field': ['get', 'name'], 'text-size': 10, 'text-transform': 'uppercase' }, paint: { 'text-color': '#666' } })
  const DARK = {
    ...LIBERTY,
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#0c0c0c' } },
      fill('landuse_residential'),
      { ...fill('landcover_wood'), paint: { 'fill-color': '#202020', 'fill-pattern': 'wood-pattern' } },
      line('waterway'),
      { ...line('aeroway-runway'), paint: { 'line-color': '#000' } },
      line('highway_path'),
      line('highway_minor'),
      { ...place('highway_name_other'), layout: { ...place('x').layout, 'symbol-placement': 'line' } },
      place('road_oneway'),
      place('place_town'),
    ],
  }

  it('reste un style que MapLibre accepte', () => {
    expect(validateStyleMin(paintNight(DARK)).map((e) => e.message)).toEqual([])
  })

  it('éclaircit le fond, montre les bois en aplat et écrit les noms sans capitales', () => {
    const layer = (id) => paintNight(DARK).layers.find((l) => l.id === id)
    expect(layer('background').paint['background-color']).toBe('#151b20')
    expect(layer('landcover_wood').paint).not.toHaveProperty('fill-pattern')
    for (const id of ['highway_name_other', 'place_town']) {
      expect(layer(id).layout['text-transform']).toBe('none')
      expect(layer(id).layout['text-size']).toBeGreaterThanOrEqual(13)
    }
    expect(layer('road_oneway')).toBeUndefined()
    // Les pistes d'avion restaient d'un noir pur : deux balafres sur la carte.
    expect(layer('aeroway-runway').paint['line-color']).toBe('#2a343d')
  })

  it('pose le relief sous les rues, et ne modifie pas le style reçu', () => {
    const before = JSON.stringify(DARK)
    const ids = paintNight(DARK).layers.map((l) => l.id)
    expect(ids.indexOf('relief')).toBeGreaterThan(ids.indexOf('landcover_wood'))
    expect(ids.indexOf('relief')).toBeLessThan(ids.indexOf('highway_path'))
    expect(JSON.stringify(DARK)).toBe(before)
  })
})

describe('« Satellite » et « Nature »', () => {
  const drawn = (key) => styleByKey(key).transform(LIBERTY)
  const ids = (key) => drawn(key).layers.map((l) => l.id)

  for (const key of ['satellite', 'mapbox-outdoors']) {
    it(`« ${key} » est toujours proposé, et MapLibre l’accepte`, () => {
      expect(styleByKey(key).key).toBe(key)
      expect(validateStyleMin(drawn(key)).map((e) => e.message)).toEqual([])
    })
  }

  it('aucun fond ne demande plus rien à Mapbox, ni de clé', () => {
    expect(MAP_STYLES).toHaveLength(8)
    for (const { style, transform } of MAP_STYLES) expect(JSON.stringify([style, transform(LIBERTY)])).not.toMatch(/mapbox|token/i)
  })

  it('les photos couvrent les rues dessinées, jamais leurs noms', () => {
    const all = ids('satellite')
    expect(all.indexOf('photos')).toBeGreaterThan(all.indexOf('road_minor'))
    expect(all.indexOf('photos')).toBeLessThan(all.indexOf('highway-name-minor'))
  })

  it('les photos viennent toutes de la BD ORTHO, sous Licence Ouverte', () => {
    // La couche générale de l'IGN y mêle, vues de loin, des images du monde entier dont
    // sa fiche ne dit ni l'auteur ni la licence.
    const photos = Object.values(drawn('satellite').sources).filter((source) => source.type === 'raster').flatMap((source) => source.tiles)
    expect(photos.map((url) => new URL(url.split('photo-ign://')[1]).searchParams.get('LAYER'))).toEqual(['HR.ORTHOIMAGERY.ORTHOPHOTOS'])
  })

  it('les courbes de niveau et les sentiers de l’IGN passent sous les rues, au-dessus de l’ombrage', () => {
    const all = ids('mapbox-outdoors')
    for (const id of ['contours', 'trails']) {
      expect(all.indexOf(id)).toBeGreaterThan(all.indexOf('relief'))
      expect(all.indexOf(id)).toBeLessThan(all.findIndex((l) => l.startsWith('road_')))
    }
  })

  it('en ville, les trottoirs s’effacent : seuls les sentiers gardent leur brun', () => {
    // Du même brun, ils couvraient les rues du centre de Strasbourg.
    const [match, , walks, pale, trail] = drawn('mapbox-outdoors').layers.find((l) => l.id === 'road_path_pedestrian').paint['line-color']
    expect(match).toBe('match')
    expect(walks).toContain('footway')
    expect(walks).not.toContain('path')
    expect(pale).not.toBe(trail)
  })

  it('hors ligne, « Satellite » garde « Forêt », dont il a besoin pour se dessiner sans photo', () => {
    expect(offlineStyleFor('satellite').key).toBe('topo')
    expect(offlineStyleFor('satellite').style).toBe(styleByKey('satellite').style)
    expect(offlineStyleFor('mapbox-outdoors').key).toBe('mapbox-outdoors')
  })
})
