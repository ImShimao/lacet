/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { DEFAULTS, expectedKm, expectedMinutes } from './FiltersSheet.jsx'
import NumberSheet, { lengthPatch } from './NumberSheet.jsx'

/**
 * Le clavier de la longueur : ce qu'on tape est ce qu'on demande. Une virgule
 * perdue ou deux nombres inversés donneraient une tout autre boucle.
 */
afterEach(cleanup)

const ouvrir = (params) => {
  const onChange = vi.fn()
  render(<NumberSheet params={{ ...DEFAULTS, ...params }} onChange={onChange} onClose={() => {}} />)
  return onChange
}
const taper = (...touches) => touches.forEach((x) => fireEvent.click(screen.getByRole('button', { name: x })))

describe('lengthPatch', () => {
  it('lit une distance, à peu près ou pile', () => {
    expect(lengthPatch({ texts: ['8,4', ''], how: 'loose', sport: 'run' })).toEqual({ mode: 'distance', distance_km: 8.4, range_km: null, precise: false })
    expect(lengthPatch({ texts: ['21,1', ''], how: 'exact', sport: 'run' })).toMatchObject({ distance_km: 21.0975, precise: true })
  })
  it('remet les deux bouts dans l’ordre', () => {
    expect(lengthPatch({ texts: ['12', '10'], how: 'range', sport: 'run' })).toEqual({ mode: 'distance', distance_km: 11, range_km: [10, 12], precise: false })
  })
  it('refuse ce qui ne fait pas une longueur, et borne le reste', () => {
    expect(lengthPatch({ texts: ['', ''], how: 'loose', sport: 'run' })).toBeNull()
    expect(lengthPatch({ texts: ['10', '10'], how: 'range', sport: 'run' })).toBeNull()
    expect(lengthPatch({ texts: ['300', ''], how: 'loose', sport: 'run' }).distance_km).toBe(60)
  })
})

describe('le clavier', () => {
  it('remplace la valeur écrite, puis ajoute', () => {
    const onChange = ouvrir({ distance_km: 10 })
    taper('8', ',', '4', 'Valider')
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ distance_km: 8.4 }))
  })
  it('écrit une durée comme une montre, par la droite', () => {
    const onChange = ouvrir({ mode: 'duration', duration_min: 60 })
    taper('1', '4', '5', 'Valider')
    expect(onChange).toHaveBeenCalledWith({ mode: 'duration', duration_min: 105 })
  })
})

describe('ce qu’une demande donne', () => {
  const p = { ...DEFAULTS, distance_km: 10, pace_sec_per_km: 360 }
  it('la montée prend du temps', () => {
    expect(expectedMinutes({ ...p, elevation: 'flat' })).toBeLessThan(expectedMinutes({ ...p, elevation: 'hilly' }))
    expect(expectedMinutes({ ...p, elevation: 'flat' })).toBeCloseTo(61.2, 0)
  })
  it('une durée rend la distance qui la remplit', () => {
    const duree = { ...p, mode: 'duration', duration_min: 60 }
    expect(expectedMinutes(duree)).toBeCloseTo(60, 6)
    expect(expectedKm(duree)).toBeLessThan(10)
  })
})
