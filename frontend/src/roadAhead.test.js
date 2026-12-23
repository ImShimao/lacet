import { describe, expect, it } from 'vitest'
import { roadAhead } from './roadAhead'

/**
 * L'alerte avant une route passante : une par passage, assez tôt pour tourner
 * avant, et plus rien une fois dessus. Trop d'alertes, et on ne les écoute plus.
 */
const street = (length_m, watched, road = 'Rue') => ({ length_m, road, level: watched ? 'caution' : 'safe', separation: watched ? 1.5 : 2, speed_kmh: 50 })
const route = { segments: [street(1000, false), street(800, true, 'Route de Thônes'), street(500, false), street(150, true), street(2000, false)] }

describe('la route passante devant soi', () => {
  it('se dit trois cents mètres avant, avec sa longueur', () => {
    expect(roadAhead(route, 690)).toBeNull()
    expect(roadAhead(route, 705)).toMatchObject({ metres: 295, length_m: 800, from_m: 1000, name: 'Route de Thônes' })
  })

  it('s’efface une fois qu’on y court, et laisse venir la suivante', () => {
    expect(roadAhead(route, 1010)).toMatchObject({ metres: 0, from_m: 1000 })
    expect(roadAhead(route, 1040)).toBeNull()
    expect(roadAhead(route, 2050)).toMatchObject({ from_m: 2300, length_m: 150 })
  })

  it('à vélo, ne parle que des routes sans bande ni trottoir connus : on y roule tout le temps', () => {
    expect(roadAhead({ ...route }, 900, 'bike')).toBeNull()
    const risky = { segments: [street(1000, false), { ...street(800, true), level: 'risk', separation: 0 }] }
    expect(roadAhead(risky, 900, 'bike')).toMatchObject({ length_m: 800 })
  })

  it('ne dit rien d’un parcours sans rues reconnues', () => {
    expect(roadAhead({ segments: [] }, 100)).toBeNull()
    expect(roadAhead(null, 100)).toBeNull()
  })
})
