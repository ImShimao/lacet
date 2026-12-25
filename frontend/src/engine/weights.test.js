import { describe, expect, it } from 'vitest'
import { emptyExtract } from './extract'
import { buildGraph } from './graph'
import { buildProfile } from './weights'

/**
 * « Voies sans voitures d'abord ».
 *
 * À Guebwiller, le long de la zone commerciale, la piste cyclable perdait
 * contre les voies de service et la pénétrante voisines : la sécurité seule ne
 * départage pas une piste d'une rue à 30, et le moteur prenait la plus courte.
 */

const LAT = 47.9
const LON = 7.2
const DX = 1 / (111_320 * Math.cos((LAT * Math.PI) / 180))
const at = (x) => [LON + x * DX, LAT]

/** Trois voies parallèles de cent mètres, chacune sur ses propres nœuds. */
function graphFor(sport) {
  const ways = [
    { id: 1, tags: { highway: 'residential', maxspeed: '30' } },
    { id: 2, tags: { highway: 'cycleway' } },
    { id: 3, tags: { highway: 'footway', footway: 'sidewalk' } },
    { id: 4, tags: { highway: 'pedestrian' } },
    { id: 5, tags: { highway: 'pedestrian', bicycle: 'yes' } },
    { id: 6, tags: { highway: 'track', surface: 'ground' } },
  ].map((w, k) => ({ ...w, nodes: [10 * k + 1, 10 * k + 2], flat: Float64Array.from([...at(0), ...at(100)]) }))
  const graph = buildGraph({ ...emptyExtract(), ways }, { sport })
  const edgeOf = (id) => [...graph.edgeWayId].indexOf(id)
  return { graph, edgeOf }
}

describe('les voies sans voitures', () => {
  it('passent devant une rue calme quand la préférence est active', () => {
    const { graph, edgeOf } = graphFor('run')
    const off = buildProfile('mixed', 'safe', false, 'run').precompute(graph)
    const on = buildProfile('mixed', 'safe', false, 'run', { carfree: true }).precompute(graph)
    expect(off[edgeOf(2)]).toBeCloseTo(off[edgeOf(1)])
    expect(on[edgeOf(2)]).toBeLessThan(on[edgeOf(1)] * 0.7)
  })

  it('ne comptent pas le trottoir qui longe la rue', () => {
    const { graph, edgeOf } = graphFor('run')
    const on = buildProfile('mixed', 'safe', false, 'run', { carfree: true }).precompute(graph)
    expect(on[edgeOf(3)]).toBeCloseTo(on[edgeOf(1)])
  })

  it('à vélo, ni la zone piétonne, où l’on roule au pas', () => {
    const { graph, edgeOf } = graphFor('bike')
    const off = buildProfile('mixed', 'safe', false, 'bike').precompute(graph)
    const on = buildProfile('mixed', 'safe', false, 'bike', { carfree: true }).precompute(graph)
    expect(on[edgeOf(4)]).toBeCloseTo(off[edgeOf(4)])
    expect(on[edgeOf(2)]).toBeLessThan(off[edgeOf(2)])
  })

  it('ne rendent pas la terre plus attirante que le terrain choisi', () => {
    // Un chemin de terre sans voitures n'est pas une piste pour un vélo de
    // route : à Meursault, le bonus envoyait 31 % d'une boucle « Route » dans
    // les vignes.
    const { graph, edgeOf } = graphFor('bike')
    const off = buildProfile('road', 'standard', false, 'bike').precompute(graph)
    const on = buildProfile('road', 'standard', false, 'bike', { carfree: true }).precompute(graph)
    expect(on[edgeOf(6)]).toBeCloseTo(off[edgeOf(6)])
    expect(on[edgeOf(2)]).toBeLessThan(off[edgeOf(2)])
    // En « Mixte », le même chemin garde son bonus à pied.
    const { graph: g, edgeOf: of } = graphFor('run')
    const mixed = buildProfile('mixed', 'standard', false, 'run', { carfree: true }).precompute(g)
    const plain = buildProfile('mixed', 'standard', false, 'run').precompute(g)
    expect(mixed[of(6)]).toBeLessThan(plain[of(6)])
  })

  it('à vélo, une zone piétonne fermée aux vélos coûte comme un trottoir', () => {
    // Sans voitures, elle a la séparation d'une piste : c'est ce qui la
    // faisait échapper à la pénalité des voies piétonnes.
    const { graph, edgeOf } = graphFor('bike')
    const w = buildProfile('mixed', 'safe', false, 'bike').precompute(graph)
    expect(w[edgeOf(4)]).toBeCloseTo(4 * w[edgeOf(5)])
  })

  it('gardent l’heuristique d’A* admissible', () => {
    const on = buildProfile('mixed', 'safe', false, 'run', { carfree: true })
    const off = buildProfile('mixed', 'safe', false, 'run')
    expect(on.minFactor).toBeCloseTo(off.minFactor * 0.6)
  })
})

/**
 * « Éviter › Feux tricolores ».
 *
 * Le feu est un nœud posé sur la chaussée. On n'y attend que si on la traverse :
 * un multiplicateur sur les arêtes du nœud chassait surtout les boucles des
 * avenues, et ne coûtait presque rien sur le passage piéton de 4 m qui y mène.
 */
describe('les feux', () => {
  // Une rue est-ouest de cent mètres, coupée en son milieu par un passage piéton
  // nord-sud de dix mètres.
  const point = (x, y) => [LON + x * DX, LAT + y / 111_320]
  function crossroads(kind, sport = 'run') {
    const way = (id, tags, nodes, pts) => ({ id, tags, nodes, flat: Float64Array.from(pts.flatMap(([x, y]) => point(x, y))) })
    const ways = [
      way(1, { highway: 'residential', maxspeed: '30' }, [1, 2, 3], [[0, 0], [50, 0], [100, 0]]),
      way(2, { highway: 'footway', footway: 'crossing' }, [4, 2, 5], [[50, -5], [50, 0], [50, 5]]),
    ]
    const [lon, lat] = point(50, 0)
    const crossings = [{ id: 2, lon, lat, tags: { highway: 'crossing', crossing: kind } }]
    const graph = buildGraph({ ...emptyExtract(), ways, crossings }, { sport })
    const edgesOf = (id) => [...graph.edgeWayId].flatMap((w, e) => (w === id ? [e] : []))
    return { graph, road: edgesOf(1), crossing: edgesOf(2) }
  }
  const weights = (graph, avoid, sport = 'run') => buildProfile('mixed', 'safe', false, sport, { avoid }).precompute(graph)

  it('coûtent à qui traverse, la moitié du coût par arête du passage', () => {
    const { graph, crossing } = crossroads('traffic_signals')
    const sans = weights(graph, [])
    const avec = weights(graph, ['lights'])
    expect(crossing).toHaveLength(2)
    for (const e of crossing) expect(avec[e] - sans[e]).toBeCloseTo(300, 6)
  })

  it('ne coûtent rien à qui longe la chaussée', () => {
    const { graph, road } = crossroads('traffic_signals')
    const sans = weights(graph, [])
    const avec = weights(graph, ['lights'])
    for (const e of road) expect(avec[e]).toBeCloseTo(sans[e])
  })

  // Le vélo roule sur la chaussée : le feu l'arrête aussi quand il la longe. Le coût
  // n'allait qu'à la traversée, et la case ne changeait rien : 15,9 feux par boucle
  // sans elle, 14,5 avec (30 boucles, le 24 décembre 2026).
  it('à vélo, coûtent aussi à qui reste sur la chaussée', () => {
    const { graph, road } = crossroads('traffic_signals', 'bike')
    const sans = weights(graph, [], 'bike')
    const avec = weights(graph, ['lights'], 'bike')
    for (const e of road) expect(avec[e] - sans[e]).toBeCloseTo(300, 6)
  })

  it('laissent en paix un passage sans feux', () => {
    const { graph, crossing } = crossroads('zebra')
    const sans = weights(graph, [])
    const avec = weights(graph, ['lights'])
    for (const e of crossing) expect(avec[e]).toBeCloseTo(sans[e])
  })
})

describe('la route passante au trottoir non confirmé', () => {
  const ways = [
    { id: 1, tags: { highway: 'residential', maxspeed: '40', sidewalk: 'both' } },
    { id: 2, tags: { highway: 'tertiary', maxspeed: '40' } },
  ].map((w, k) => ({ ...w, nodes: [10 * k + 1, 10 * k + 2], flat: Float64Array.from([...at(0), ...at(100)]) }))
  const cost = (sport) => {
    const graph = buildGraph({ ...emptyExtract(), ways }, { sport })
    const out = buildProfile('mixed', 'safe', false, sport, { nature: false }).precompute(graph)
    return (id) => out[[...graph.edgeWayId].indexOf(id)]
  }

  it('coûte trois fois sa longueur : l’app fait un détour plutôt que de la longer', () => {
    const at = cost('run')
    expect(at(2)).toBeCloseTo(3 * at(1), 9)
  })

  it('pas à vélo, où l’on roule sur la chaussée', () => {
    const at = cost('bike')
    expect(at(2)).toBeCloseTo(at(1), 9)
  })
})
