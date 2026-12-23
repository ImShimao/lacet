import { describe, expect, it, vi } from 'vitest'
import { CYCLE_LINKS, addCycleLayer, cycleLinks, frenchLabels, refreshCycleLinks } from './mapStyles'

describe('frenchLabels', () => {
  const FR = ['coalesce', ['get', 'name:fr'], ['get', 'name']]
  const style = {
    version: 8,
    sources: {},
    layers: [
      { id: 'city', type: 'symbol', layout: { 'text-field': '{name_en}', 'text-size': 12 } },
      { id: 'suburb', type: 'symbol', layout: { 'text-field': { stops: [[8, '{name_en}'], [13, '{name}']] } } },
      { id: 'street', type: 'symbol', layout: { 'text-field': '{name}' } },
      { id: 'number', type: 'symbol', layout: { 'text-field': '{housenumber}' } },
      { id: 'peak', type: 'symbol', layout: { 'text-field': '{name}\n{ele} m' } },
      { id: 'fill', type: 'fill', paint: { 'fill-color': '#000' } },
    ],
  }
  const out = frenchLabels(style)
  const field = (id) => out.layers.find((l) => l.id === id).layout?.['text-field']

  it('préfère le nom français, puis le nom local', () => {
    expect(field('city')).toEqual(FR)
    expect(field('street')).toEqual(FR)
    expect(field('suburb')).toEqual(FR)
  })

  it('garde le reste de la mise en page', () => {
    expect(out.layers[0].layout['text-size']).toBe(12)
  })

  it('lit aussi les expressions de nom des styles OpenFreeMap', () => {
    const ofm = ['case', ['has', 'name:nonlatin'], ['concat', ['get', 'name:latin'], '\n', ['get', 'name:nonlatin']], ['coalesce', ['get', 'name_en'], ['get', 'name']]]
    const ref = ['to-string', ['get', 'ref']]
    const out2 = frenchLabels({ version: 8, sources: {}, layers: [
      { id: 'place', type: 'symbol', layout: { 'text-field': ofm } },
      { id: 'shield', type: 'symbol', layout: { 'text-field': ref } },
    ] })
    expect(out2.layers[0].layout['text-field']).toEqual(FR)
    expect(out2.layers[1].layout['text-field']).toEqual(ref)
  })

  it('laisse les libellés qui ne sont pas un simple nom', () => {
    expect(field('number')).toBe('{housenumber}')
    expect(field('peak')).toBe('{name}\n{ele} m')
    expect(out.layers.find((l) => l.id === 'fill')).toBe(style.layers[5])
  })
})


describe('le calque des pistes cyclables', () => {
  // Une carte réduite à ce que le calque touche.
  const fakeMap = () => {
    const sources = {}
    const layers = []
    return {
      layers,
      getSource: (id) => sources[id],
      addSource: (id, s) => (sources[id] = s),
      getLayer: (id) => layers.find((l) => l.id === id),
      getStyle: () => ({ layers: [{ id: 'noms', type: 'symbol' }] }),
      addLayer: (l, before) => layers.push({ ...l, before }),
    }
  }

  it('s’ajoute une seule fois, caché tant qu’on ne l’a pas demandé', () => {
    const m = fakeMap()
    addCycleLayer(m, false)
    addCycleLayer(m, true)
    // Les liserés, puis les traits — une seule fois chacun.
    expect(m.layers.map((l) => l.id)).toEqual([
      'cycleways-casing', 'cycleways-links-casing', 'cycleways-osm-casing', 'cycleways', 'cycleways-links', 'cycleways-osm',
    ])
    for (const layer of m.layers) {
      expect(layer.layout.visibility).toBe('none')
      // Sous les noms de rues du fond.
      expect(layer.before).toBe('noms')
    }
    // Un trait plein : les pointillés passaient pour une piste coupée.
    expect(m.layers[3].paint['line-dasharray']).toBeUndefined()
  })
})

describe('le calque vélo, devant MapLibre', () => {
  // Le faux plan ci-dessus ne lit pas les expressions : une largeur mal bâtie
  // (le zoom ailleurs qu'en tête) passait les tests et cassait la carte.
  it('ne contient que des couches que MapLibre accepte', async () => {
    const { validateStyleMin } = await import('@maplibre/maplibre-gl-style-spec')
    const layers = []
    const m = {
      getLayer: (id) => layers.find((l) => l.id === id),
      getSource: () => undefined,
      addSource: () => {},
      getStyle: () => ({ layers: [] }),
      addLayer: (l) => layers.push(l),
    }
    addCycleLayer(m, true)
    const style = {
      version: 8,
      sources: {
        'cycle-ofm': { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
        'cycleways-links': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
        'cycleways-osm': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      },
      layers,
    }
    expect(validateStyleMin(style).map((e) => e.message)).toEqual([])
  })
})

describe('les raccords entre deux pistes', () => {
  // Capture du 5 décembre : la piste le long de la Thur s'arrête à la D 429 et
  // reprend cinquante mètres plus loin, le temps d'emprunter la route.
  const line = (properties, coordinates) => ({ properties, geometry: { type: 'LineString', coordinates } })
  const piste = { class: 'path', subclass: 'cycleway' }
  const route = { class: 'secondary' }
  // Un degré de longitude vaut ~74,6 km ici : 0,0005° ≈ 37 m.
  const A = [7.2860, 47.844]
  const B = [7.2865, 47.844]
  const C = [7.2870, 47.844]

  it('relie deux pistes par le court bout de route qui les joint', () => {
    const links = cycleLinks([
      line(piste, [[7.285, 47.843], A]),
      line(route, [[7.284, 47.844], A, B, C, [7.29, 47.844]]),
      line(piste, [C, [7.288, 47.846]]),
    ])
    expect(links).toEqual([[A, B, C]])
  })

  // Un autre fond efface toutes les sources : celle des raccords repart vide.
  it('se redessinent sur un autre fond, sans attendre que la carte bouge', () => {
    let source
    const m = {
      getSource: (id) => (id === CYCLE_LINKS ? source : undefined),
      getLayer: () => ({ source: 'openmaptiles' }),
      getLayoutProperty: () => 'visible',
      getZoom: () => 15,
      querySourceFeatures: () => [
        line(piste, [[7.285, 47.843], A]),
        line(route, [[7.284, 47.844], A, B, C, [7.29, 47.844]]),
        line(piste, [C, [7.288, 47.846]]),
      ],
    }
    for (const fond of ['nuit', 'papier']) {
      source = { setData: vi.fn() }
      refreshCycleLinks(m)
      refreshCycleLinks(m)
      expect(source.setData, fond).toHaveBeenCalledTimes(1)
    }
  })

  it('n’invente pas un itinéraire sur une longue route, ni sur une voie rapide', () => {
    const far = [7.2900, 47.844] // ~300 m
    expect(cycleLinks([line(piste, [[7.285, 47.843], A]), line(route, [A, far]), line(piste, [far, [7.29, 47.85]])])).toEqual([])
    expect(cycleLinks([line(piste, [[7.285, 47.843], A]), line({ class: 'trunk' }, [A, C]), line(piste, [C, [7.29, 47.85]])])).toEqual([])
  })

  it('ne raccorde rien à une piste qu’une route ne fait que croiser', () => {
    expect(cycleLinks([line(piste, [[7.2865, 47.843], B, [7.2865, 47.845]]), line(route, [A, B, C])])).toEqual([])
  })

  it('relie deux bouts de pistes en l’air très proches, pas deux bouts éloignés', () => {
    const end1 = [7.2860, 47.8440]
    const end2 = [7.2862, 47.8441] // ~19 m
    expect(cycleLinks([line(piste, [[7.284, 47.843], end1]), line(piste, [end2, [7.288, 47.846]])])).toEqual([[end1, end2]])
    const far = [7.2866, 47.8442] // ~50 m
    expect(cycleLinks([line(piste, [[7.284, 47.843], end1]), line(piste, [far, [7.288, 47.846]])])).toEqual([])
  })

  it('ne relie pas un bout déjà posé sur une autre piste', () => {
    const end1 = [7.2860, 47.8440]
    const end2 = [7.2862, 47.8441]
    // La première piste s'arrête sur une troisième : elle n'est pas en l'air.
    expect(
      cycleLinks([
        line(piste, [[7.284, 47.843], end1]),
        line(piste, [[7.2860, 47.843], [7.2860, 47.845]]),
        line(piste, [end2, [7.288, 47.846]]),
      ]),
    ).toEqual([])
  })

  it('trouve le raccord même quand la route a perdu le point de jonction', () => {
    // Simplifiée par la tuile, la route ne passe plus que par ses deux bouts.
    const links = cycleLinks([
      line(piste, [[7.285, 47.843], A]),
      line(route, [[7.284, 47.844], [7.29, 47.844]]),
      line(piste, [C, [7.288, 47.846]]),
    ])
    expect(links).toHaveLength(1)
    expect(links[0][0][0]).toBeCloseTo(A[0], 6)
    expect(links[0][links[0].length - 1][0]).toBeCloseTo(C[0], 6)
  })
})
