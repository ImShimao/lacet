/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { ReportSheet, RouteLine, RunControls, RunStats } from './RunPanel.jsx'
import { setUnits } from './units'

/**
 * Les chiffres de course, lus en courant : les kilomètres en très grand, deux
 * chiffres à droite, et la ligne du parcours — dans la bonne unité.
 */
afterEach(() => {
  cleanup()
  setUnits('km')
})

const stats = (props = {}) =>
  render(
    <RunStats bike={false} state={{ distance: 2500, elapsed: 900 }} moving={360} left={null} remaining={1500} paused={null} laps={1} lap={1} {...props} />,
  )
const values = (container) => [...container.querySelectorAll('.figs b')].map((b) => b.textContent)
const words = (container) => [...container.querySelectorAll('.figs span')].map((b) => b.textContent)
const rest = (container) => container.querySelector('.rest').textContent.replace(/\s+/g, ' ')

describe('les chiffres de course', () => {
  it('disent les kilomètres, le temps et l’allure', () => {
    const { container } = stats()
    expect(values(container)).toEqual(['2,50', '15:00', '6:00'])
    expect(words(container)).toEqual(['kilomètres', 'temps', 'par km'])
  })

  it('à vélo, la vitesse remplace l’allure', () => {
    const { container } = stats({ bike: true })
    expect(values(container)[2]).toBe('10,0')
    expect(words(container)[2]).toBe('km/h')
  })

  it('passent en miles, allure comprise', () => {
    setUnits('mi')
    const { container } = stats()
    expect(words(container)).toEqual(['miles', 'temps', 'par mi'])
    expect(values(container)[0]).toBe('1,55')
  })

  it('ne gardent qu’une décimale au-delà de cent kilomètres', () => {
    const { container } = stats({ state: { distance: 102_450, elapsed: 9000 }, bike: true })
    expect(values(container)[0]).toMatch(/^102,[45]$/)
  })

  it('disent ce qu’il reste et l’heure du retour', () => {
    const { container } = stats({ left: 540 })
    expect(rest(container)).toMatch(/^Encore 1,5 km, 9 minRetour à \d\d:\d\d$/)
  })

  it('montrent les chiffres choisis, sans jamais perdre le chrono', () => {
    const { container } = stats({ left: 540, tiles: { mid: 'avgPace', right: 'time' } })
    expect(words(container)).toEqual(['kilomètres', 'en moyenne', 'heure'])
    expect(values(container)[1]).toBe('6:00')
    // Aucune des deux cases ne le montre : il prend la place de l'heure du retour.
    expect(rest(container)).toMatch(/Temps 15:00$/)
    cleanup()
    // Un seul chiffre choisi : l'autre ne le répète pas.
    expect(words(stats({ tiles: { mid: 'pace', right: 'auto' } }).container)).toEqual(['kilomètres', 'par km', 'temps'])
  })

  it('en course libre, disent à quelle distance est le départ, jamais ce qu’il reste', () => {
    const { container } = stats({ remaining: null, fromStart: 900, startedAt: new Date(2026, 11, 23, 10, 34).getTime(), tiles: { mid: 'auto', right: 'remaining' } })
    expect(rest(container)).toBe('À 0,9 km du départDépart 10:34')
    expect(words(container)[2]).toBe('par km')
  })

  it('disent le tour en cours sur un parcours à tours', () => {
    expect(rest(stats({ laps: 3, lap: 2 }).container)).toMatch(/^Tour 2 sur 3, encore 1,5 km/)
  })

  it('le kilomètre bouclé prend la place de l’allure, sans rien déplacer', () => {
    const { container } = stats({ split: { km: 2, seconds: 408 } })
    expect(container.querySelector('.figs__lit').textContent).toBe('6:48km 2')
    expect(values(container)).toHaveLength(3)
  })
})

describe('la ligne du parcours', () => {
  const route = {
    distance_m: 4000,
    segments: [
      { length_m: 3000, level: 'safe' },
      { length_m: 500, level: 'risk' },
      { length_m: 500, level: 'safe' },
    ],
  }
  it('montre où l’on en est, et la route qui vient', () => {
    const { container } = render(<RouteLine route={route} distance={1000} along={1000} remaining={3000} />)
    expect(container.querySelector('.track__dot').style.left).toBe('25%')
    const watch = container.querySelector('.track__watch')
    expect(watch.className).toMatch(/k-route/)
    expect(parseFloat(watch.style.left)).toBeCloseTo(75)
    expect(parseFloat(watch.style.width)).toBeCloseTo(12.5)
  })
  it('ne garde pas en couleur la route déjà passée', () => {
    const { container } = render(<RouteLine route={route} distance={3600} along={3600} remaining={400} />)
    expect(container.querySelector('.track__watch')).toBeNull()
  })
  it('coupe la ligne en tours, et marque les kilomètres d’une course libre', () => {
    const tours = render(<RouteLine route={{ ...route, laps: 3 }} laps={3} distance={1000} along={1000} remaining={3000} />)
    expect(tours.container.querySelectorAll('.track__gap')).toHaveLength(2)
    cleanup()
    const libre = render(<RouteLine route={null} distance={3400} along={0} remaining={null} />)
    expect(libre.container.querySelectorAll('.track__km')).toHaveLength(3)
  })
})

describe('les commandes', () => {
  const props = { onFinish: () => {}, onProfile: () => {}, onTogglePause: () => {}, here: { current: null }, distance: 0, elapsed: 0 }
  it('« Terminer » n’apparaît qu’en pause ou à l’arrivée', () => {
    const { rerender } = render(<RunControls {...props} paused={null} />)
    expect(screen.queryByText(/Terminer/)).toBeNull()
    rerender(<RunControls {...props} paused="manual" />)
    expect(screen.getByText('Terminer')).toBeInTheDocument()
    rerender(<RunControls {...props} paused={null} onArrived={() => {}} />)
    expect(screen.getByRole('button', { name: 'Terminer la sortie' })).toBeInTheDocument()
  })
  it('au bout, « Terminer la sortie » est seul en avant : ni double, ni « Reprendre » aussi gros', () => {
    const { rerender } = render(<RunControls {...props} paused="end" onArrived={() => {}} />)
    expect(screen.getAllByText(/Terminer/)).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Reprendre' })).not.toHaveClass('runctl__main--go')
    // Le profil ne s'ouvre plus une fois au bout : son bouton ne menait à rien.
    rerender(<RunControls {...props} paused={null} onArrived={() => {}} />)
    expect(screen.queryByText('Dénivelé')).toBeNull()
  })
  it('sans dénivelé connu, le bouton n’y est pas', () => {
    render(<RunControls {...props} paused={null} onProfile={null} />)
    expect(screen.queryByText('Dénivelé')).toBeNull()
    expect(screen.getByRole('button', { name: 'Mettre en pause' })).toBeInTheDocument()
  })
})

describe('le signalement en course', () => {
  it('tient en six panneaux, et dit où l’on est', () => {
    const onReport = vi.fn()
    render(<ReportSheet road="Rue du Lac" onReport={onReport} onClose={() => {}} />)
    expect(screen.getByText('Rue du Lac')).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(7)
    fireEvent.click(screen.getByRole('button', { name: 'Travaux' }))
    expect(onReport).toHaveBeenCalledWith('works')
  })
})
