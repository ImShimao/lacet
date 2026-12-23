/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Compare from './Compare'

/**
 * Toutes les boucles côte à côte. Une seule valeur en avant par ligne, et
 * aucune quand elles se valent : dix secondes d'écart ne font pas un gagnant.
 */
const route = (id, grade, extra = {}) => ({
  id,
  distance_m: 10_000,
  duration_s: 3900,
  ascent_m: 40,
  geometry: [[7.2, 47.9], [7.21, 47.91], [7.2, 47.9]],
  segments: [{ length_m: 8000, separation: 2, speed_kmh: 30, level: 'safe' }, { length_m: 2000, separation: 1.5, speed_kmh: 50, level: 'safe' }],
  safety: { grade, protected_share: 0.8 },
  ...extra,
})
const routes = [route('r1', 'A'), route('r2', 'B', { ascent_m: 103 }), route('r3', 'C', { distance_m: 10_900, ascent_m: 12 })]
const params = { sport: 'run', mode: 'distance', distance_km: 10 }

afterEach(cleanup)

describe('Compare', () => {
  it('met en avant la meilleure valeur de chaque ligne, une seule', () => {
    render(<Compare routes={routes} selected={routes[0]} params={params} onSelect={() => {}} />)
    const montee = within(screen.getByRole('row', { name: /^Montée/ }))
    expect(montee.getByText('+12 m').className).toContain('compare__best')
    expect(montee.getByText('+103 m').className).not.toContain('compare__best')
    const distance = within(screen.getByRole('row', { name: /^Distance/ }))
    expect(distance.getByText('10,9').className).not.toContain('compare__best')
  })

  it('ne désigne personne quand elles se valent', () => {
    const { container } = render(<Compare routes={[routes[0], route('r4', 'A')]} selected={routes[0]} params={params} onSelect={() => {}} />)
    expect(container.querySelector('.compare__best')).toBeNull()
  })

  it('choisit la boucle dont on touche la colonne', () => {
    const onSelect = vi.fn()
    render(<Compare routes={routes} selected={routes[0]} params={params} onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', { name: /Boucle 3, 10,9 km, note C/ }))
    expect(onSelect).toHaveBeenCalledWith(routes[2])
  })
})
