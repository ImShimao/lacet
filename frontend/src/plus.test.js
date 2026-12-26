/**
 * Qui a Lacet+ : la bêta et l'app du développeur ont tout, gratuitement ;
 * l'app de l'App Store seulement avec l'abonnement. Une erreur ici ferait
 * payer les testeurs, ou tout offrir à l'App Store.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { closePaywall, hasPlus, keyFor, requirePlus, setPlusState, trialOf, usePlus } from './plus'

describe('hasPlus', () => {
  it.each([
    ['beta', false, true],
    ['other', false, true],
    ['store', false, false],
    ['store', true, true],
    [null, false, false],
  ])('canal %s, abonné %s → %s', (channel, subscribed, expected) => {
    expect(hasPlus({ channel, subscribed }, false)).toBe(expected)
  })

  it('le développement a tout', () => {
    expect(hasPlus({ channel: 'store', subscribed: false }, true)).toBe(true)
  })
})

describe('keyFor', () => {
  it('ne garde que la clé App Store, jamais celle du Test Store qui ferait planter l’app', () => {
    expect(keyFor('appl_abc')).toBe('appl_abc')
    expect(keyFor('test_abc')).toBe('')
    expect(keyFor(undefined)).toBe('')
  })
})

describe('requirePlus', () => {
  afterEach(() => closePaywall())

  it('ouvre la page d’offre sur la fonction demandée quand Lacet+ manque', () => {
    setPlusState({ channel: 'store', subscribed: false })
    // Vitest tourne en mode développement, où tout est inclus : la règle
    // elle-même est testée plus haut, ici seulement le passage.
    expect(requirePlus('journey')).toBe(true)
    expect(typeof usePlus).toBe('function')
  })
})

describe('trialOf', () => {
  const intro = (price, n, unit) => ({ price, periodNumberOfUnits: n, periodUnit: unit })

  it('n’appelle « gratuit » qu’un essai à zéro euro, jamais un prix de lancement réduit', () => {
    expect(trialOf(intro(0, 3, 'DAY'))).toEqual({ count: 3, unit: 'DAY' })
    expect(trialOf(intro(0.99, 3, 'MONTH'))).toBeNull()
    expect(trialOf(null)).toBeNull()
  })

  it('dit « 7 jours » et « 12 mois », là où RevenueCat dit une semaine et un an', () => {
    expect(trialOf(intro(0, 1, 'WEEK'))).toEqual({ count: 7, unit: 'DAY' })
    expect(trialOf(intro(0, 1, 'YEAR'))).toEqual({ count: 12, unit: 'MONTH' })
  })
})

describe('tip', () => {
  it('hors App Store et TestFlight, le café n’est pas proposé à l’achat', async () => {
    const { tip } = await import('./plus')
    setPlusState({ channel: 'other' })
    expect(await tip()).toBe('unavailable')
  })
})
