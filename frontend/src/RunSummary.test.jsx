/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RunSummary from './RunSummary.jsx'

/**
 * L'écran de fin : ce qu'on lit en arrivant, essoufflé. Les temps au kilomètre
 * et la comparaison avec les passages d'avant n'y étaient pas — il fallait
 * rouvrir la sortie depuis l'historique pour savoir si l'on avait battu
 * dimanche dernier.
 */

// Deux kilomètres en ligne droite, un point tous les vingt mètres.
const trace = Array.from({ length: 101 }, (_, i) => [7.2 + (i * 20) / 74_600, 47.9])

const sortie = (extra = {}) => ({
  id: 'x',
  name: 'Boucle des Vignes',
  ranAt: '2026-10-05T17:42:00.000Z',
  distance_m: 2000,
  geometry: trace,
  track: trace,
  actual_distance_m: 2010,
  actual_duration_s: 600,
  actual_ascent_m: 12,
  paused_s: 45,
  splits: [
    { km: 1, seconds: 305 },
    { km: 2, seconds: 290 },
  ],
  sport: 'run',
  ...extra,
})

describe('l’écran de fin', () => {
  afterEach(cleanup)

  it('écrit la distance à la française', () => {
    render(<RunSummary entry={sortie()} onClose={vi.fn()} />)
    expect(screen.getByText('2,01')).toBeTruthy()
  })

  it('montre la descente à côté de la montée, et la vitesse à côté de l’allure', () => {
    const { container } = render(<RunSummary entry={sortie({ actual_descent_m: 14 })} onClose={vi.fn()} />)
    const cases = [...container.querySelectorAll('.summary__stats > div')].map((d) => d.querySelector('span').textContent)
    expect(cases).toEqual(['Temps', 'Allure', 'Vitesse', 'Montée', 'Descente', 'kcal'])
    expect(container.querySelector('.summary__stats').textContent).toContain('12,1')
  })

  it('donne les temps au kilomètre et le temps passé à l’arrêt', () => {
    render(<RunSummary entry={sortie()} onClose={vi.fn()} />)
    expect(screen.getByText(/au plus vite 4:50/)).toBeTruthy()
    expect(screen.getByText(/Chrono arrêté 0:45/)).toBeTruthy()
  })

  it('dit quand on vient de battre son meilleur passage sur ce chemin', () => {
    const avant = sortie({ ranAt: '2026-09-28T08:00:00.000Z', actual_duration_s: 660 })
    const maintenant = sortie()
    render(<RunSummary entry={maintenant} history={[maintenant, avant]} onClose={vi.fn()} />)
    expect(screen.getByText('Ton meilleur passage')).toBeTruthy()
  })

  it('se tait la première fois', () => {
    const maintenant = sortie()
    render(<RunSummary entry={maintenant} history={[maintenant]} onClose={vi.fn()} />)
    expect(screen.queryByText(/passage/)).toBeNull()
  })

  it('fête une boucle bouclée, et laisse repartir si l’arrivée venait trop tôt', () => {
    const onContinue = vi.fn()
    const avant = sortie({ ranAt: '2026-10-01T08:00:00.000Z', actual_distance_m: 1500, actual_duration_s: 600, geometry: [], track: [] })
    const maintenant = sortie({ arrived: true, ranAt: '2026-10-19T08:00:00.000Z', track: [...trace, ...[...trace].reverse()] })
    render(<RunSummary entry={maintenant} history={[maintenant, avant]} onClose={vi.fn()} onContinue={onContinue} />)
    expect(screen.getByText('Boucle bouclée')).toBeTruthy()
    expect(screen.getByText(/Ta plus longue sortie à pied/)).toBeTruthy()
    expect(screen.getByText(/2ᵉ sortie du mois/)).toBeTruthy()
    fireEvent.click(screen.getByText('Pas fini ? Reprendre la sortie'))
    expect(onContinue).toHaveBeenCalledTimes(1)
  })

  it('ne parle pas de boucle quand le parcours finit ailleurs qu’à son départ', () => {
    render(<RunSummary entry={sortie({ arrived: true })} onClose={vi.fn()} />)
    expect(screen.getByText('Arrivé à destination')).toBeTruthy()
    expect(screen.queryByText('Boucle bouclée')).toBeNull()
  })

  it('ne propose pas de reprendre une sortie terminée au bouton', () => {
    render(<RunSummary entry={sortie()} onClose={vi.fn()} onContinue={vi.fn()} />)
    expect(screen.getByText('Sortie enregistrée')).toBeTruthy()
    expect(screen.queryByText(/Reprendre la sortie/)).toBeNull()
  })
})

describe('ce que l’écran de fin ajoute', () => {
  afterEach(cleanup)

  it('montre les derniers mètres après la dernière borne', () => {
    render(<RunSummary entry={sortie({ actual_distance_m: 2400, actual_duration_s: 715 })} onClose={vi.fn()} />)
    // 400 m en 120 s : 5:00 du kilomètre.
    expect(screen.getByText('fin')).toBeTruthy()
    expect(screen.getByTitle('400 m').textContent).toBe('5:00')
  })

  it('dit en une phrase l’écart à la dernière fois sur ce chemin', () => {
    const avant = sortie({ ranAt: '2026-09-28T08:00:00.000Z', actual_duration_s: 560 })
    const maintenant = sortie()
    render(<RunSummary entry={maintenant} history={[maintenant, avant]} onClose={vi.fn()} />)
    expect(screen.getByText(/20 s\/km plus lent que la dernière fois ici/)).toBeTruthy()
  })

  it('note le ressenti, et l’efface d’un second appui', () => {
    const onAnnotate = vi.fn()
    render(<RunSummary entry={sortie()} onClose={vi.fn()} onAnnotate={onAnnotate} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Dur' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Dur' }))
    expect(onAnnotate.mock.calls).toEqual([[{ feeling: 4 }], [{ feeling: null }]])
  })

  it('colorie la trace quand elle a ses heures, et la laisse d’un trait sinon', () => {
    const t = trace.map((_, i) => (i < 50 ? i * 5 : 250 + (i - 50) * 10))
    const { container, rerender } = render(<RunSummary entry={sortie({ track_t: t })} onClose={vi.fn()} />)
    expect(container.querySelectorAll('.sketch__pace').length).toBeGreaterThan(1)
    rerender(<RunSummary entry={sortie()} onClose={vi.fn()} />)
    expect(container.querySelectorAll('.sketch__pace')).toHaveLength(0)
  })
})
