/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ResultBar from './ResultBar.jsx'

/**
 * La barre au-dessus des résultats. Le retour défait une chose à la fois : la
 * fiche, puis la comparaison, et seulement ensuite la recherche.
 */
afterEach(cleanup)

const afficher = (props) => render(<ResultBar sheet="peek" ask="10 km · Mixte · Vallonné" {...props} />)

describe('la barre des résultats', () => {
  it('rappelle la demande, et ouvre les filtres', () => {
    const onOpenFilters = vi.fn()
    afficher({ onOpenFilters })
    expect(screen.getByText('10 km')).toBeTruthy()
    fireEvent.click(screen.getByText('Mixte · Vallonné'))
    expect(onOpenFilters).toHaveBeenCalled()
  })

  it('revient à l’accueil depuis les résultats, aux résultats depuis la fiche', () => {
    const [onHome, onPeek] = [vi.fn(), vi.fn()]
    afficher({ onHome, onPeek })
    fireEvent.click(screen.getByRole('button', { name: 'Revenir au générateur' }))
    expect(onHome).toHaveBeenCalledOnce()
    cleanup()
    afficher({ onHome, onPeek, sheet: 'full' })
    fireEvent.click(screen.getByRole('button', { name: 'Revenir aux boucles' }))
    expect(onPeek).toHaveBeenCalledOnce()
    expect(onHome).toHaveBeenCalledOnce()
  })

  it('envoie la boucle depuis sa fiche', () => {
    const onShare = vi.fn()
    afficher({ sheet: 'full', onShare })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ce parcours' }))
    expect(onShare).toHaveBeenCalled()
  })
})
