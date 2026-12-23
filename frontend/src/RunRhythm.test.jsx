/** @vitest-environment jsdom */
/**
 * « Au fil des kilomètres » : une barre par kilomètre, au-dessus du trait quand
 * il a été plus rapide que la moyenne. Chaque temps se lit aussi sans le dessin.
 */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import RunRhythm from './RunRhythm.jsx'

afterEach(cleanup)
const entry = { sport: 'run', actual_distance_m: 3400, actual_duration_s: 1035 }
const splits = [{ km: 1, seconds: 300 }, { km: 2, seconds: 330 }, { km: 3, seconds: 285 }]

describe('au fil des kilomètres', () => {
  it('monte pour un kilomètre rapide, descend pour un lent, et nomme le meilleur', () => {
    const { container } = render(<RunRhythm splits={splits} entry={entry} />)
    const bars = [...container.querySelectorAll('.rhythm__bar')]
    expect(bars.map((b) => b.dataset.side)).toEqual(['up', 'down', 'up', 'up'])
    expect(bars[2].textContent).toBe('4:45')
    expect(bars[2].dataset.best).toBe('true')
  })

  it('compte la fin à son allure, et dit chaque temps à un lecteur d’écran', () => {
    render(<RunRhythm splits={splits} entry={entry} />)
    // 400 m en 120 s : 5:00 du kilomètre.
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Kilomètre 1 : 5:00', 'Kilomètre 2 : 5:30', 'Kilomètre 3 : 4:45', 'Fin : 5:00'])
  })

  it('reste à plat quand tous les kilomètres se valent', () => {
    const { container } = render(<RunRhythm splits={[{ km: 1, seconds: 300 }, { km: 2, seconds: 301 }]} entry={{ ...entry, actual_distance_m: 2000 }} />)
    for (const b of container.querySelectorAll('.rhythm__bar i')) expect(parseFloat(b.style.height)).toBeLessThan(20)
  })
})
