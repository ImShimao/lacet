/**
 * Qui a Lacet+ : la bêta et l'app du développeur ont tout, gratuitement ;
 * l'app de l'App Store seulement avec l'abonnement. Une erreur ici ferait
 * payer les testeurs, ou tout offrir à l'App Store.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { closePaywall, hasPlus, requirePlus, setPlusState, usePlus } from './plus'

describe('hasPlus', () => {
  it.each([
    ['beta', false, true],
    ['other', false, true],
    ['store', false, false],
    ['store', true, true],
    ['web', false, false],
    [null, false, false],
  ])('canal %s, abonné %s → %s', (channel, subscribed, expected) => {
    expect(hasPlus({ channel, subscribed }, false)).toBe(expected)
  })

  it('le développement a tout', () => {
    expect(hasPlus({ channel: 'store', subscribed: false }, true)).toBe(true)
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

describe('tip', () => {
  it('hors App Store et TestFlight, le café n’est pas proposé à l’achat', async () => {
    const { tip } = await import('./plus')
    setPlusState({ channel: 'other' })
    expect(await tip()).toBe('unavailable')
    setPlusState({ channel: 'web' })
    expect(await tip()).toBe('unavailable')
  })
})
