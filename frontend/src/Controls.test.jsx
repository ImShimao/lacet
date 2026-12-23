/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Ruler } from './Controls.jsx'

/**
 * La règle graduée, sous un doigt. Sur un téléphone lent, l'écran se redessine
 * après coup : la règle revenait à la valeur d'avant, et le geste perdait un
 * tiers de sa course.
 */
afterEach(cleanup)

const cfg = { min: 0, max: 100, step: 1, major: 10 }

describe('la règle', () => {
  it('ne revient pas en arrière pendant que le doigt la fait défiler', () => {
    const onSet = vi.fn()
    const { rerender } = render(<Ruler value={10} cfg={cfg} label="Essai" text="" onSet={onSet} />)
    const regle = screen.getByRole('slider')
    regle.scrollLeft = 20 * 12
    fireEvent.scroll(regle)
    expect(onSet).toHaveBeenLastCalledWith(20)
    // Le doigt a déjà avancé de cinq crans quand l'écran affiche 20.
    regle.scrollLeft = 25 * 12
    rerender(<Ruler value={20} cfg={cfg} label="Essai" text="" onSet={onSet} />)
    expect(regle.scrollLeft).toBe(25 * 12)
  })

  it('suit une valeur changée d’ailleurs, même revenue à celle du doigt', () => {
    const { rerender } = render(<Ruler value={10} cfg={cfg} label="Essai" text="" onSet={() => {}} />)
    const regle = screen.getByRole('slider')
    regle.scrollLeft = 20 * 12
    fireEvent.scroll(regle)
    for (const value of [20, 40, 20]) rerender(<Ruler value={value} cfg={cfg} label="Essai" text="" onSet={() => {}} />)
    expect(regle.scrollLeft).toBe(20 * 12)
  })
})
