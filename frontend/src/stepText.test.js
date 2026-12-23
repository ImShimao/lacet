import { afterEach, describe, expect, it } from 'vitest'
import { setLang } from './i18n'
import { stepWords } from './stepText'

/**
 * La phrase d'une consigne, complétée de son repère (`engine/landmarks.js`).
 */
afterEach(() => setLang('fr'))

const gauche = (mark, more = {}) => stepWords({ turn: 'left', text: 'Tourne à gauche', road: null, mark, ...more })

describe('les repères, en mots', () => {
  it('dit la voie qu’on prend', () => {
    expect(gauche({ way: 'path' })).toBe('Tourne à gauche sur le sentier')
    expect(gauche({ way: 'steps' })).toBe('Tourne à gauche par les escaliers')
    expect(gauche({ way: 'cycleway' })).toBe('Tourne à gauche sur la piste cyclable')
  })

  it('dit la rue qu’on longe, avec son article', () => {
    expect(gauche({ way: 'footway', street: 'Rue Pfleck', along: true })).toBe('Tourne à gauche le long de la rue Pfleck')
    expect(gauche({ way: 'footway', street: 'Quai Neuf', along: true })).toBe('Tourne à gauche le long du quai Neuf')
    expect(gauche({ way: 'footway', street: 'Allée des Tilleuls', along: true })).toBe("Tourne à gauche le long de l'allée des Tilleuls")
    expect(gauche({ way: 'footway', street: 'Entrée du parc', along: true })).toBe("Tourne à gauche le long d'Entrée du parc")
    expect(gauche({ street: 'Rue Pfleck' })).toBe('Tourne à gauche dans la rue Pfleck')
  })

  it('dit le feu d’abord', () => {
    expect(gauche({ light: true }, { text: 'Tourne à gauche dans la rue Pfleck', road: 'Rue Pfleck' })).toBe('Au feu, tourne à gauche dans la rue Pfleck')
  })

  it('laisse telle quelle une consigne sans repère', () => {
    expect(gauche(undefined)).toBe('Tourne à gauche')
  })

  it('se traduit', async () => {
    await setLang('en')
    expect(gauche({ way: 'path' })).toBe('Turn left onto the trail')
    expect(gauche({ way: 'footway', street: 'Rue Pfleck', along: true })).toBe('Turn left along Rue Pfleck')
    expect(gauche({ light: true })).toBe('At the traffic light, turn left')
  })
})
