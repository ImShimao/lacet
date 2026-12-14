/** @vitest-environment jsdom */
/**
 * La page d'offre : ce qu'Apple vérifie (prix, renouvellement, restauration,
 * liens légaux) doit y être, et la version web ne vend rien.
 */
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Paywall from './Paywall.jsx'
import { closePaywall, openPaywall, setPlusState, yearlySaving } from './plus'

afterEach(() => {
  act(() => closePaywall())
  cleanup()
})

// Deux formules comme l'App Store les rend ; sans elles, la page n'a rien à vendre.
const vente = vi.hoisted(() => ({ offres: [], buy: null }))
vi.mock('./plus', async (original) => {
  vente.buy = vi.fn().mockResolvedValue(true)
  return { ...(await original()), packages: async () => vente.offres, buy: vente.buy }
})
const FORMULES = [
  { id: 'a', period: 'ANNUAL', price: '19,99 €', amount: 19.99, trial: { count: 14, unit: 'DAY' } },
  { id: 'm', period: 'MONTHLY', price: '2,99 €', amount: 2.99, trial: null },
]

describe('les formules', () => {
  afterEach(() => {
    vente.offres = []
  })

  it('achète celle qu’on a choisie, et dit ce qui sera débité', async () => {
    vente.offres = FORMULES
    setPlusState({ channel: 'store' })
    render(<Paywall />)
    await act(async () => openPaywall())
    expect(screen.getByRole('radio', { name: /Annuel/ }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText(/14 jours gratuits, puis\s+19,99 € par an/)).toBeTruthy()
    await act(async () => screen.getByRole('radio', { name: /Mensuel/ }).click())
    expect(screen.queryByText(/gratuits, puis/)).toBeNull()
    await act(async () => screen.getByText('S’abonner').click())
    expect(vente.buy).toHaveBeenCalledWith(FORMULES[1])
  })

  it('n’annonce une économie qu’avec les deux prix, sans la gonfler', () => {
    expect(yearlySaving(FORMULES)).toBe(44)
    expect(yearlySaving(FORMULES.slice(0, 1))).toBe(0)
    expect(yearlySaving([])).toBe(0)
  })
})

describe('la page d’offre', () => {
  it('reste fermée tant qu’aucune fonction ne la demande', () => {
    render(<Paywall />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('sur le web : dit où acheter, sans bouton d’achat ni de restauration', () => {
    setPlusState({ channel: 'web' })
    render(<Paywall />)
    act(() => openPaywall('journey'))
    expect(screen.getByRole('dialog', { name: 'Lacet+' })).toBeTruthy()
    expect(screen.getByText('Aller d’un point à un autre')).toBeTruthy()
    expect(screen.getByText('Lacet+ s’achète dans l’app iPhone.')).toBeTruthy()
    expect(screen.queryByText('Restaurer mes achats')).toBeNull()
    expect(screen.getByText('Conditions d’utilisation')).toBeTruthy()
    expect(screen.getByText('Confidentialité')).toBeTruthy()
    expect(screen.getByText(/se renouvelle automatiquement/)).toBeTruthy()
  })

  it('dans l’app sans clé RevenueCat : pas d’offre, mais la restauration', async () => {
    setPlusState({ channel: 'store' })
    render(<Paywall />)
    await act(async () => openPaywall())
    expect(await screen.findByText('Les offres ne sont pas disponibles pour l’instant.')).toBeTruthy()
    expect(screen.getByText('Restaurer mes achats')).toBeTruthy()
    expect(screen.queryByText(/Version bêta/)).toBeNull()
  })

  it('en bêta, donc chez le relecteur d’Apple : l’offre s’ouvre, et dit que rien n’est débité', async () => {
    setPlusState({ channel: 'beta' })
    render(<Paywall />)
    await act(async () => openPaywall())
    expect(screen.getByText(/Version bêta/)).toBeTruthy()
    expect(screen.getByText('Restaurer mes achats')).toBeTruthy()
  })

  it('se ferme à la croix, et en touchant à côté de la feuille', () => {
    setPlusState({ channel: 'web' })
    render(<Paywall />)
    act(() => openPaywall())
    act(() => screen.getByRole('button', { name: 'Fermer' }).click())
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => openPaywall())
    act(() => screen.getByRole('heading', { name: 'Lacet+' }).click())
    act(() => screen.getByRole('dialog').click())
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
