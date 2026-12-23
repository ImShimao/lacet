/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Idea from './Idea.jsx'
import { bestHour } from './idea'

/** Le panneau de l'idée du jour : la distance, sa raison, l'heure, et de quoi l'écarter. */
const NOW = new Date(2026, 11, 21, 9, 30)
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const night = (at) => at.getHours() >= 17
const day = [1, 3, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0].map((temp, i) => [new Date(2026, 11, 21, 9 + i).getTime() / 1000, temp, 0])
const hard = { km: 5, level: 0, why: { kind: 'hard', ranAt: new Date(2026, 11, 19, 10).toISOString(), m: 15000, days: 2 } }

const open = (props = {}) => {
  const seen = { open: vi.fn(), other: vi.fn(), close: vi.fn() }
  render(<Idea idea={hard} history={[]} hour={bestHour(day, 1800, night, NOW)} onOpen={seen.open} onOther={seen.other} onClose={seen.close} {...props} />)
  return seen
}

describe('l’idée du jour', () => {
  it('dit la distance, la raison et l’heure', () => {
    open()
    expect(screen.getByText('5 km, facile')).toBeTruthy()
    expect(screen.getByText('Samedi, tes 15 km étaient durs.')).toBeTruthy()
    expect(screen.getByText('Pars vers 13 h')).toBeTruthy()
    expect(screen.getByText('au sec, 7°, et de jour')).toBeTruthy()
  })

  it('la boucle trouvée donne sa vraie distance', () => {
    open({ route: { distance_m: 4620 } })
    expect(screen.getByText('4,6 km, facile')).toBeTruthy()
  })

  it('sans météo, ni barres ni heure', () => {
    open({ hour: null })
    expect(screen.queryByText(/Pars/)).toBeNull()
    expect(screen.getByText('Voir la boucle')).toBeTruthy()
  })

  it('se touche, se change et s’enlève', () => {
    const { open: see, other, close } = open()
    fireEvent.click(screen.getByText('Voir la boucle'))
    fireEvent.click(screen.getByText('Une autre idée'))
    fireEvent.click(screen.getByLabelText('Pas aujourd’hui'))
    expect([see, other, close].map((f) => f.mock.calls.length)).toEqual([1, 1, 1])
  })

  it('une seule boucle : pas d’autre idée, mais sa place est gardée', () => {
    open({ onOther: null })
    // Le bouton bleu bougeait sous le doigt quand celui-ci arrivait.
    expect(screen.getByText('Une autre idée').closest('button').disabled).toBe(true)
  })

  it('« 9 h », pas « 09 h »', () => {
    open()
    expect(screen.getByText('9 h')).toBeTruthy()
  })
})
