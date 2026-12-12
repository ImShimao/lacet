/** @vitest-environment jsdom */
/**
 * La page d'offre : ce qu'Apple vérifie (prix, renouvellement, restauration,
 * liens légaux) doit y être, et la version web ne vend rien.
 */
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import Paywall from './Paywall.jsx'
import { closePaywall, openPaywall, setPlusState } from './plus'

afterEach(() => {
  act(() => closePaywall())
  cleanup()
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
})
