/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { DEFAULTS } from './FiltersSheet.jsx'
import PaceSheet from './PaceSheet.jsx'
import { setUnits } from './units'

/**
 * « Ton rythme » : l'allure qu'on veut s'atteint d'un geste. De 7:15 à 4:00, il
 * fallait toucher trente-neuf fois le même bouton.
 */
afterEach(() => {
  cleanup()
  localStorage.clear()
})

const ouvrir = (params, props) => {
  const onChange = vi.fn()
  render(<PaceSheet params={{ ...DEFAULTS, ...params }} history={[]} learned={null} onChange={onChange} onClose={() => {}} {...props} />)
  return onChange
}
const toucher = (name) => fireEvent.click(screen.getByRole('button', { name }))
const regle = () => screen.getByRole('slider', { name: 'Ton rythme' })
const lu = () => regle().getAttribute('aria-valuetext')
const glisser = (px) => {
  regle().scrollLeft = px
  fireEvent.scroll(regle())
}

describe('la page de l’allure', () => {
  it('va de 7:15 à 4:00 d’un geste sur la règle, les minutes rondes écrites dessus', () => {
    const onChange = ouvrir({ pace_sec_per_km: 435 })
    expect(lu()).toBe('7:15 min/km')
    expect(screen.getByText('5:00')).toBeInTheDocument()
    // La règle part de 2:30, six pixels toutes les cinq secondes.
    glisser(18 * 6)
    expect(lu()).toBe('4:00 min/km')
    toucher('Valider')
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ pace_sec_per_km: 240, pace_auto: false }))
  })

  it('garde les boutons pour cinq secondes, en retombant sur un compte rond', () => {
    ouvrir({ pace_sec_per_km: 392 })
    toucher('Moins vite')
    expect(lu()).toBe('6:35 min/km')
    toucher('Plus vite')
    expect(lu()).toBe('6:30 min/km')
  })

  it('passe en km/h sans changer l’allure, et en revient', () => {
    // « km/h » montrait la vitesse du vélo : 20 km/h, soit 3:00 au kilomètre.
    const onChange = ouvrir({ pace_sec_per_km: 435, pace_auto: true })
    toucher('km/h')
    expect(lu()).toBe('8,3 km/h')
    toucher('min/km')
    expect(lu()).toBe('7:15 min/km')
    toucher('Valider')
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ pace_sec_per_km: 435, pace_auto: true, speed_kmh: DEFAULTS.speed_kmh }))
  })

  it('réglée en km/h, l’allure suit', () => {
    const onChange = ouvrir({ pace_sec_per_km: 360 })
    toucher('km/h')
    toucher('Plus vite')
    expect(lu()).toBe('10,5 km/h')
    toucher('Valider')
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ speed_kmh: expect.closeTo(10.5), speedUnit: 'speed', pace_sec_per_km: expect.closeTo(342.86, 1), pace_auto: false }))
  })

  it('en miles, va par cinq secondes au mile', () => {
    setUnits('mi')
    ouvrir({ pace_sec_per_km: 300 })
    expect(lu()).toBe('8:03 min/mi')
    toucher('Moins vite')
    expect(lu()).toBe('8:05 min/mi')
  })
})
