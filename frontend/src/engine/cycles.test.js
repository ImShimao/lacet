import { describe, expect, it } from 'vitest'
import { buildGraph } from './graph'
import { cycleFeatures } from './cycles'
import { cycleKind } from './safety'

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

describe('cycleKind', () => {
  it('distingue piste, bande et rien', () => {
    expect(cycleKind({ highway: 'cycleway' })).toBe(2)
    expect(cycleKind({ highway: 'path', bicycle: 'designated' })).toBe(2)
    expect(cycleKind({ highway: 'secondary', 'cycleway:right': 'track' })).toBe(2)
    expect(cycleKind({ highway: 'residential', 'cycleway:both': 'lane' })).toBe(1)
    expect(cycleKind({ highway: 'primary', cycleway: 'share_busway' })).toBe(1)
    expect(cycleKind({ highway: 'residential', bicycle_road: 'yes' })).toBe(1)
    expect(cycleKind({ highway: 'residential', cycleway: 'no' })).toBe(0)
    expect(cycleKind({ highway: 'footway' })).toBe(0)
  })

  it('un chemin seulement ouvert aux vélos n’est pas une piste', () => {
    // Le centre de Guebwiller se couvrait de bouts de « pistes » : ses trottoirs,
    // sa zone piétonne et les chemins agricoles d'à côté, `bicycle=yes`.
    expect(cycleKind({ highway: 'footway', bicycle: 'yes' })).toBe(0)
    expect(cycleKind({ highway: 'track', bicycle: 'yes', surface: 'unpaved' })).toBe(0)
    expect(cycleKind({ highway: 'pedestrian', bicycle: 'yes' })).toBe(0)
    // Goudronné, c'est un passage partagé : le trait pâle, comme sur le fond.
    expect(cycleKind({ highway: 'path', bicycle: 'yes', surface: 'asphalt' })).toBe(1)
    expect(cycleKind({ highway: 'pedestrian', bicycle: 'designated' })).toBe(2)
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
    expect(features[0].geometry.coordinates).toHaveLength(2)
  })

  it('ne rend une voie qu’une fois, même présente dans deux graphes', () => {
    expect(cycleFeatures([graph, graph], box)).toHaveLength(2)
  })

  it('laisse ce qui est hors du cadre', () => {
    expect(cycleFeatures([graph], [8, 47.8, 8.1, 48])).toEqual([])
  })
})
