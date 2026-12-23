/** @vitest-environment jsdom */
/**
 * « Progression » et « Tes records » : une phrase d'abord, les dessins ensuite,
 * et tout ce qu'un dessin montre se lit aussi sans le voir.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import Progress from './Progress.jsx'

afterEach(cleanup)
const NOW = new Date(2026, 11, 20, 18)
const run = (m, d, km, perKm, extra) => ({ ranAt: new Date(2026, m - 1, d, 9).toISOString(), sport: 'run', name: 'Tour du lac', actual_distance_m: km * 1000, actual_duration_s: km * perKm, ...extra })
const month = (m, perKm) => [2, 6, 10, 15].map((d) => run(m, d, 6, perKm))
const history = [...month(10, 432), ...month(11, 426), ...month(12, 420), run(12, 17, 7, 420, { bests: { 1: 381 } })]
const show = (props) => render(<Progress history={history} now={NOW} onClose={() => {}} onOpenRun={() => {}} {...props} />)

describe('Progression', () => {
  it('ouvre sur la semaine, et un toucher montre l’année', () => {
    show({ goalKm: 25 })
    const button = screen.getByRole('button', { name: /cette semaine/ })
    expect(button.textContent).toContain('13,0')
    expect(screen.getByText(/objectif 25 km/)).toBeTruthy()
    fireEvent.click(button)
    expect(screen.getByRole('button', { name: /cette année/ }).textContent).toContain('79')
    expect(screen.getByText('Tes efforts')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /cette année/ }))
    expect(screen.getByRole('button', { name: /km en tout/ })).toBeTruthy()
  })

  it('dit d’abord qu’on court plus vite, puis de combien', () => {
    show()
    expect(screen.getByRole('heading', { name: 'Tu cours plus vite' })).toBeTruthy()
    expect(screen.getByText('1 minute de gagnée sur 5 km, sans forcer')).toBeTruthy()
  })

  it('n’affiche pas de vélo à qui n’en fait pas', () => {
    show()
    expect(screen.queryByRole('radio', { name: 'Vélo' })).toBeNull()
  })

  it('un record ouvre la sortie qui le porte', () => {
    const onOpenRun = vi.fn()
    show({ onOpenRun })
    fireEvent.click(screen.getByRole('button', { name: /Tes records/ }))
    const page = screen.getByRole('dialog', { name: 'Tes records' })
    fireEvent.click(within(page).getByRole('button', { name: /1 km/ }))
    expect(onOpenRun).toHaveBeenCalledWith(history.at(-1))
    expect(within(page).getAllByText('à courir').length).toBe(3)
  })
})
