import { describe, expect, it } from 'vitest'
import { emptyExtract } from './extract'
import { buildGraph } from './graph'
import { implicitSpeed, isExcluded, speedOf } from './safety'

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
