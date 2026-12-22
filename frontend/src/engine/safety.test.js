import { describe, expect, it } from 'vitest'
import { emptyExtract } from './extract'
import { buildGraph } from './graph'
import { RouteStats, evaluateEdge, gradeRoute, implicitSpeed, isExcluded, runGate, speedOf } from './safety'

/**
 * Les chemins qu'OpenStreetMap connaît mais que le terrain a perdus.
 *
 * Première plainte contre les apps de boucles : un sentier sur la carte, des
 * ronces sur le terrain. Les disparus sortent du graphe dans tous les modes ;
 * les mal tracés, hors mode Sentier seulement. Le même calcul en Python est
 * dans `exclusion.py`, avec sa mesure.
 */

const LAT = 47.9
const LON = 7.2
const DX = 1 / (111_320 * Math.cos((LAT * Math.PI) / 180))
const at = (x) => [LON + x * DX, LAT]

const way = (id, tags, ids) => ({
  id,
  tags,
  nodes: ids,
  flat: Float64Array.from(ids.flatMap((n) => at(n * 100))),
})

describe('chemins disparus ou impraticables', () => {
  it('un chemin abandonné ou invisible, même en mode Sentier', () => {
    for (const tags of [
      { highway: 'track', abandoned: 'yes' },
      { highway: 'track', 'disused:highway': 'track' },
      { highway: 'path', trail_visibility: 'no' },
      { highway: 'path', trail_visibility: 'horrible' },
    ]) {
      expect(isExcluded(tags, { allowTrail: true })).not.toBeNull()
    }
  })

  it('pas l’ancienne piste devenue sentier', () => {
    expect(isExcluded({ highway: 'path', 'disused:highway': 'track' })).toBeNull()
  })

  it('un chemin mal tracé, sauf en mode Sentier', () => {
    for (const tags of [
      { highway: 'path', trail_visibility: 'bad' },
      { highway: 'path', informal: 'yes' },
      { highway: 'track', smoothness: 'impassable' },
    ]) {
      expect(isExcluded(tags)).not.toBeNull()
      expect(isExcluded(tags, { allowTrail: true })).toBeNull()
    }
  })

  it('à vélo, aucune roue ne passe là où le dit `smoothness=impassable`', () => {
    expect(isExcluded({ highway: 'track', smoothness: 'impassable' }, { allowTrail: true, sport: 'bike' })).not.toBeNull()
  })

  it('le graphe perd le sentier informel hors mode Sentier', () => {
    const extract = {
      ...emptyExtract(),
      ways: [way(1, { highway: 'residential' }, [1, 2]), way(2, { highway: 'path', informal: 'yes' }, [2, 3])],
    }
    expect(buildGraph(extract).edgeCount).toBe(1)
    expect(buildGraph(extract, { allowTrail: true }).edgeCount).toBe(2)
  })
})

/**
 * Les limites implicites des pays voisins — `test_limites_implicites_des_voisins`
 * dans `test_risk.py`. Une route allemande `DE:rural` roule à 100 : lue comme une
 * départementale française, elle paraissait plus sûre qu'elle n'est.
 */
describe('les vitesses implicites de la zone de lancement', () => {
  it.each([
    ['DE:rural', 100],
    ['DE:urban', 50],
    ['AT:rural', 100],
    ['CH:rural', 80],
    ['IT:rural', 90],
    ['ES:rural', 90],
    ['PT:rural', 90],
    ['BE-VLG:rural', 70],
    ['BE-WAL:rural', 90],
    ['NL:rural', 80],
    ['DE:zone30', 30],
    ['IT:zone:30', 30],
    ['DE:living_street', 20],
  ])('%s vaut %i km/h', (code, kmh) => {
    expect(speedOf({ highway: 'tertiary', maxspeed: code })).toBe(kmh)
  })

  it('un code inconnu garde la vitesse de la classe', () => {
    expect(speedOf({ highway: 'secondary', maxspeed: 'US:rural' })).toBe(80)
    expect(speedOf({ highway: 'secondary', maxspeed: 'DE:quelque_chose' })).toBe(80)
    // Pas de piège sur les noms hérités des objets JavaScript.
    expect(implicitSpeed('constructor:rural')).toBeNull()
    expect(implicitSpeed('de:constructor')).toBeNull()
  })
})

/** Ce que la mesure dans onze pays a trouvé — mêmes cas que `test_risk.py`. */
describe('hors de France', () => {
  it('ni via ferrata, ni voie de bus, même en mode Sentier', () => {
    for (const highway of ['via_ferrata', 'ladder', 'busway']) expect(isExcluded({ highway }, { allowTrail: true })).not.toBeNull()
  })

  it('pas la chaussée quand le chemin d’à côté est obligatoire', () => {
    expect(isExcluded({ highway: 'tertiary', foot: 'use_sidepath' })).not.toBeNull()
    expect(isExcluded({ highway: 'tertiary', bicycle: 'use_sidepath' }, { sport: 'bike' })).not.toBeNull()
    expect(isExcluded({ highway: 'tertiary', bicycle: 'use_sidepath' })).toBeNull()
    expect(isExcluded({ highway: 'cycleway', foot: 'use_sidepath' })).toBeNull()
  })

  it('le panneau tranche avant la densité des rues', () => {
    expect(evaluateEdge({ highway: 'secondary', 'source:maxspeed': 'DE:rural' }, { inBuiltup: true }).level).toBe('risk')
    // En ville par son panneau : à 50, et le trottoir reste à confirmer.
    expect(evaluateEdge({ highway: 'secondary', 'zone:traffic': 'DE:urban' }, { inBuiltup: false }).level).toBe('caution')
  })

  it('un trottoir nié côté par côté n’est pas probable', () => {
    expect(evaluateEdge({ highway: 'residential', 'sidewalk:both': 'no' }, { inBuiltup: true }).separation).toBe(0)
    expect(evaluateEdge({ highway: 'residential', 'sidewalk:left': 'no' }, { inBuiltup: true }).inferred).toBe(true)
  })
})

/**
 * La route longée sans trottoir confirmé — mêmes cas que `TestRoutePassante` et
 * `TestNotesAcceptees`.
 *
 * Une sortie de quinze kilomètres notée A en longeait près de quatre : les rues
 * à 50 sans trottoir connu ne comptaient nulle part dans la note.
 */
describe('la route passante', () => {
  const at = (tags, inBuiltup, sport = 'run') => evaluateEdge(tags, { inBuiltup, sport })

  it.each([
    [{ highway: 'residential' }, true, false],
    [{ highway: 'unclassified' }, true, false],
    [{ highway: 'tertiary' }, true, true],
    [{ highway: 'secondary_link' }, true, true],
    [{ highway: 'unclassified' }, false, true],
    [{ highway: 'residential' }, false, true],
    [{ highway: 'service' }, false, false],
    [{ highway: 'tertiary', maxspeed: '30' }, true, false],
    [{ highway: 'tertiary', maxspeed: '30' }, false, false],
    [{ highway: 'tertiary', sidewalk: 'both' }, true, false],
    [{ highway: 'residential', sidewalk: 'no' }, true, true],
    [{ highway: 'secondary', shoulder: 'yes' }, false, true],
    [{ highway: 'footway' }, false, false],
    [{ highway: 'track' }, false, false],
    [{ highway: 'cycleway' }, false, false],
  ])('%o, en ville %s : à confirmer %s', (tags, inBuiltup, unsure) => {
    expect(at(tags, inBuiltup).unsure).toBe(unsure)
  })

  it('à vélo, on roule sur la chaussée : le trottoir ne dit rien', () => {
    expect(at({ highway: 'tertiary' }, true, 'bike').unsure).toBe(false)
  })

  it('n’est pas peinte en vert', () => {
    expect(at({ highway: 'tertiary' }, true).level).toBe('caution')
    expect(at({ highway: 'residential' }, true).level).toBe('safe')
    expect(at({ highway: 'secondary' }, false).level).toBe('risk')
  })

  const stats = (extra = {}) =>
    new RouteStats({
      distanceM: 10_000, exposedM: 0, longestExposedM: 0, unprotectedCrossings: 0, protectedCrossings: 0,
      tunnelUnlitM: 0, closureM: 0, overlapShare: 0, protectedM: 10_000, inferredM: 0, ...extra,
    })

  it.each([
    [500, 300, 'A'],
    [501, 300, 'B'],
    [500, 301, 'B'],
    [1500, 800, 'B'],
    [1501, 800, 'C'],
    [1500, 801, 'C'],
  ])('%i m en tout, %i m d’affilée : %s', (unsureM, longestUnsureM, grade) => {
    expect(gradeRoute(stats({ unsureM, longestUnsureM }))[0]).toBe(grade)
  })

  it('se dit, avec ses mètres', () => {
    const [, notes] = gradeRoute(stats({ unsureM: 3900, longestUnsureM: 1600 }))
    expect(notes).toContain("3900 m au bord de routes passantes, trottoir non confirmé, dont 1600 m d'affilée.")
    expect(notes.join(' ')).not.toContain('Aucune portion')
  })

  it('« A », « A et B », « Toutes » : ce que chaque réglage laisse passer', () => {
    const b = stats({ unsureM: 1000, longestUnsureM: 500 })
    const c = stats({ unsureM: 3000, longestUnsureM: 500 })
    const refused = (s, mode) => runGate(s, mode).failures.map((f) => f.code)
    expect(refused(stats(), 'strict')).toEqual([])
    expect(refused(b, 'strict')).toEqual(['grade'])
    expect(refused(b, 'safe')).toEqual([])
    expect(refused(c, 'safe')).toEqual(['grade'])
    expect(refused(c, 'standard')).toEqual([])
    // Un motif précis suffit : « note C » n'apprendrait rien de plus.
    expect(refused(stats({ exposedM: 900, longestExposedM: 100 }), 'safe')).toEqual(['exposed_share'])
  })
})
