import { describe, expect, it } from 'vitest'
import { buildGraph } from './graph'
import { cycleFeatures } from './cycles'

/**
 * Les aménagements cyclables que la carte tire des rues du moteur : les bandes
 * peintes, absentes des tuiles du fond, doivent y être, et rien d'autre.
 */

const at = (x) => [7.2 + x * 0.001, 47.9]
const way = (id, x0, x1, tags) => ({
  id,
  tags: { name: `Voie ${id}`, ...tags },
  nodes: [x0 + 1, x1 + 1],
  flat: Float64Array.from([...at(x0), ...at(x1)]),
})

describe('ce que la carte dessine d’une voie', () => {
  // Un trait par aménagement : son genre (1 bande, 2 piste, 3 passage partagé) et
  // son côté (1 à droite de la rue, -1 à gauche, 0 en plein milieu).
  const drawn = (tags) => {
    const graph = buildGraph({ ways: [way(1, 0, 1, tags)], landuse: [], crossings: [] })
    return cycleFeatures([graph], [7.1, 47.8, 7.3, 48]).map((f) => f.properties)
  }
  const LANE = 1
  const TRACK = 2
  const SHARED = 3

  it('distingue piste, bande et rien', () => {
    expect(drawn({ highway: 'cycleway' })).toEqual([{ kind: TRACK, side: 0 }])
    expect(drawn({ highway: 'path', bicycle: 'designated' })).toEqual([{ kind: TRACK, side: 0 }])
    expect(drawn({ highway: 'footway', bicycle: 'designated' })).toEqual([{ kind: TRACK, side: 0 }])
    expect(drawn({ highway: 'residential', cycleway: 'no' })).toEqual([])
    expect(drawn({ highway: 'footway' })).toEqual([])
  })

  it('pose bandes et pistes au bord de la rue, du bon côté', () => {
    // Dessinées au milieu de la chaussée, elles se prenaient pour des pistes à part.
    expect(drawn({ highway: 'secondary', 'cycleway:right': 'track' })).toEqual([{ kind: TRACK, side: 1 }])
    expect(drawn({ highway: 'residential', 'cycleway:left': 'lane', 'cycleway:right': 'no' })).toEqual([{ kind: LANE, side: -1 }])
    expect(drawn({ highway: 'residential', 'cycleway:both': 'lane' })).toEqual([{ kind: LANE, side: 1 }, { kind: LANE, side: -1 }])
    expect(drawn({ highway: 'primary', cycleway: 'share_busway' })).toEqual([{ kind: LANE, side: 1 }, { kind: LANE, side: -1 }])
    expect(drawn({ highway: 'primary', 'cycleway:right': 'track', 'cycleway:left': 'lane' })).toEqual([{ kind: TRACK, side: 1 }, { kind: LANE, side: -1 }])
    // En sens unique, la bande suit les voitures, à droite ; celle du contresens est à gauche.
    expect(drawn({ highway: 'residential', oneway: 'yes', cycleway: 'lane' })).toEqual([{ kind: LANE, side: 1 }])
    expect(drawn({ highway: 'residential', oneway: 'yes', cycleway: 'opposite_lane' })).toEqual([{ kind: LANE, side: -1 }])
  })

  it('un chemin seulement ouvert aux vélos n’est pas une piste, une rue piétonne non plus', () => {
    // Le centre de Guebwiller se couvrait de bouts de « pistes » : ses trottoirs,
    // sa zone piétonne et les chemins agricoles d'à côté, `bicycle=yes`. Et ceux
    // de Nantes et de Strasbourg, quarante kilomètres de rues piétonnes.
    expect(drawn({ highway: 'footway', bicycle: 'yes', surface: 'asphalt' })).toEqual([])
    expect(drawn({ highway: 'track', bicycle: 'yes', surface: 'unpaved' })).toEqual([])
    expect(drawn({ highway: 'pedestrian', bicycle: 'yes', surface: 'paving_stones' })).toEqual([])
    expect(drawn({ highway: 'pedestrian', bicycle: 'designated' })).toEqual([])
  })

  it('montre en passage partagé ce que les vélos partagent avec d’autres', () => {
    expect(drawn({ highway: 'path', bicycle: 'yes', surface: 'asphalt' })).toEqual([{ kind: SHARED, side: 0 }])
    expect(drawn({ highway: 'service', bicycle: 'designated' })).toEqual([{ kind: SHARED, side: 0 }])
    // Une vélorue : les voitures y passent aussi.
    expect(drawn({ highway: 'residential', bicycle_road: 'yes' })).toEqual([{ kind: SHARED, side: 0 }])
  })
})

describe('cycleFeatures', () => {
  const graph = buildGraph({
    ways: [
      way(1, 0, 1, { highway: 'cycleway' }),
      way(2, 1, 2, { highway: 'tertiary', 'cycleway:right': 'lane' }),
      way(3, 2, 3, { highway: 'residential' }),
    ],
    landuse: [],
    crossings: [],
  })
  const box = [7.1, 47.8, 7.3, 48]

  it('rend la piste et la bande, pas la rue ordinaire', () => {
    const features = cycleFeatures([graph], box)
    expect(features.map((f) => f.properties.kind).sort()).toEqual([1, 2])
    // Dans le sens où OpenStreetMap trace la rue : la droite et la gauche en dépendent.
    expect(features.map((f) => f.geometry.coordinates)).toEqual([[at(0), at(1)], [at(1), at(2)]])
  })

  it('ne rend une voie qu’une fois, même présente dans deux graphes', () => {
    expect(cycleFeatures([graph, graph], box)).toHaveLength(2)
  })

  it('laisse ce qui est hors du cadre', () => {
    expect(cycleFeatures([graph], [8, 47.8, 8.1, 48])).toEqual([])
  })
})
