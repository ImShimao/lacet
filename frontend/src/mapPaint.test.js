import { describe, expect, it } from 'vitest'
import { featureFilter, validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { paintMap, paintNight, shadeRelief } from './mapPaint'
import { MAP_STYLES, offlineStyleFor, styleByKey } from './mapStyles'
import { PHOTO_SERVICES } from './photoServices'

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

  it('les photos couvrent les rues dessinées, jamais leurs noms : celles des pays par-dessus la vue de loin', () => {
    const all = ids('satellite')
    const order = ['road_minor', 'far', 'photos', 'highway-name-minor'].map((id) => all.indexOf(id))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(order[0]).toBeGreaterThanOrEqual(0)
  })

  it('en survol, la photo la plus légère arrive la première, sous la plus nette', () => {
    const { sources, layers } = drawn('satellite')
    const order = ['far', 'photos-under', 'photos'].map((id) => layers.findIndex((l) => l.id === id))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(order).not.toContain(-1)
    // Seize fois moins d'images pour le même écran, demandées au même chargeur.
    expect((sources['photos-under'].tileSize / sources.photos.tileSize) ** 2).toBe(16)
    expect(sources['photos-under'].tiles).toEqual(sources.photos.tiles)
    // Le survol vole au zoom 14,8 : le dessous y est, et la vue de loin n'y est plus.
    expect(Math.log2(512 / sources['photos-under'].tileSize) + 14.8).toBeGreaterThan(sources['photos-under'].minzoom)
  })

  it('la vue de loin ne s’arrête qu’une fois les photos des pays affichées', () => {
    const [far, photos] = ['far', 'photos'].map((id) => drawn('satellite').layers.find((l) => l.id === id))
    expect(photos.minzoom).toBeLessThan(far.maxzoom)
    // De près, là où un pays n'a pas de photo nette, la carte dessinée se lit mieux qu'une tache floue.
    expect(far.maxzoom).toBe(14)
  })

  it('le « i » de la carte cite chaque pays dont elle peut montrer la photo', () => {
    const { attribution } = drawn('satellite').sources.photos
    for (const { credit } of PHOTO_SERVICES) expect(attribution.split(' · ').filter((name) => name.replace('© ', '') === credit)).toHaveLength(1)
  })

  it('les courbes de niveau ne s’arrêtent plus à la frontière : le téléphone les trace, d’après le relief', () => {
    const { layers, sources } = drawn('mapbox-outdoors')
    // Il ne reste à l'IGN que ce qu'il est seul à savoir : ses sentiers et le nom des bois.
    expect(layers.filter((l) => l.source === 'ign').map((l) => l.id)).toEqual(['trails', 'woods'])
    for (const id of ['relief', 'contours', 'altitudes']) {
      const [tiles] = sources[layers.find((l) => l.id === id).source].tiles
      expect(tiles).toMatch(/^dem-(shared|contour):/)
    }
  })

  it('aucune courbe au ras de la mer, et une sur cinq porte son altitude', () => {
    const [lines, names] = ['contours', 'altitudes'].map((id) => {
      const { filter } = featureFilter(drawn('mapbox-outdoors').layers.find((l) => l.id === id).filter)
      return (properties) => filter({ zoom: 14 }, { type: 2, properties })
    })
    expect([-20, 0, 20, 100].map((ele) => lines({ ele, level: 0 }))).toEqual([false, false, true, true])
    expect(names({ ele: 100, level: 1 })).toBe(true)
    expect(names({ ele: 120, level: 0 })).toBe(false)
    expect(names({ ele: 0, level: 1 })).toBe(false)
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
