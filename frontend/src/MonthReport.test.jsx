/** @vitest-environment jsdom */
/**
 * Le bilan d'un mois : un calendrier où chaque jour couru montre sa boucle, et
 * les totaux dessous. On passe d'un mois à l'autre, jamais dans le vide.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MonthReport from './MonthReport.jsx'

afterEach(cleanup)
const line = [[7.2, 47.9], [7.21, 47.9], [7.21, 47.91], [7.2, 47.9]]
const run = (day, m, extra = {}) => ({ ranAt: new Date(2026, 8, day, 12).toISOString(), name: `Sortie ${day}`, actual_distance_m: m, actual_duration_s: m / 3, actual_ascent_m: 50, track: line, ...extra })
const history = [run(20, 8000), run(20, 3000, { name: 'La petite' }), run(3, 5000, { track: null }), { ...run(1, 4000), ranAt: new Date(2026, 6, 4, 12).toISOString() }]
const montrer = (props) => render(<MonthReport history={history} month="2026-09" now={new Date(2026, 8, 25)} onOpenRun={vi.fn()} onClose={vi.fn()} {...props} />)

describe('le bilan du mois', () => {
  it('ouvre la sortie du jour touché, la plus longue s’il y en a deux', () => {
    const onOpenRun = vi.fn()
    montrer({ onOpenRun })
    fireEvent.click(screen.getByRole('button', { name: /^20 septembre : Sortie 20/ }))
    expect(onOpenRun).toHaveBeenCalledWith(history[0])
    // Sans trace, le jour garde son chiffre, et s'ouvre quand même.
    expect(screen.getByRole('button', { name: /^3 septembre/ }).textContent).toBe('3')
  })

  it('dit les totaux', () => {
    const { container } = montrer()
    expect(container.textContent).toContain('16,0kilomètres')
    expect(container.textContent).toContain('3sorties')
    expect(container.textContent).toContain('+150 m')
  })

  it('va du premier mois couru au mois en cours, pas plus loin', () => {
    montrer()
    expect(screen.getByRole('button', { name: 'Mois suivant' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Mois précédent' }))
    expect(screen.getByRole('heading', { name: 'Août' })).toBeTruthy()
    expect(screen.getByText('Aucune sortie ce mois-ci.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mois précédent' }))
    expect(screen.getByRole('button', { name: 'Mois précédent' }).disabled).toBe(true)
  })
})
