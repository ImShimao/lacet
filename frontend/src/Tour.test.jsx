/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Tour, { forgetTour, placeBubble } from './Tour.jsx'

/**
 * Les astuces : une seule à la fois, quand elle sert, dans l'ordre où l'app se
 * découvre ; jamais deux fois la même ; et une bulle qui ne sort pas de l'écran.
 */

const HOME = '<div class="ruler"></div><div class="looks"></div><div class="from"></div><div class="stage__tools"></div>'
const RESULTS = '<div class="cards"></div><button class="saferow"></button>'
const poser = (html) => {
  document.querySelector('#ecran')?.remove()
  document.body.insertAdjacentHTML('beforeend', `<div id="ecran">${html}</div>`)
}
const attendre = () => act(async () => vi.advanceTimersByTime(3000))
const astuce = () => screen.queryByRole('dialog')?.textContent ?? null
const toucher = () => fireEvent.click(document.querySelector('.tour'))

describe('les astuces', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('n’en montrent qu’une, qui part au toucher', async () => {
    poser(HOME)
    render(<Tour screen="home" />)
    await attendre()
    expect(astuce()).toBe('Glisse pour choisir ta distance')
    toucher()
    await attendre()
    expect(astuce()).toBeNull()
  })

  it('attendent l’écran qu’elles expliquent, dans l’ordre', async () => {
    const vues = []
    const { rerender } = render(<Tour screen={null} />)
    for (const [ecran, html] of [['home', HOME], ['results', RESULTS], ['home', HOME], ['results', RESULTS], ['home', HOME]]) {
      rerender(<Tour screen={null} />)
      poser(html)
      rerender(<Tour screen={ecran} />)
      await attendre()
      vues.push(astuce())
      toucher()
    }
    expect(vues).toEqual([
      'Glisse pour choisir ta distance',
      'Touche une boucle pour la voir sur la carte',
      'Route ou chemin, plat ou côtes : choisis ici',
      'Touche la note pour savoir d’où elle vient',
      'Touche ici pour partir d’ailleurs',
    ])
  })

  it('ne reviennent pas, sauf si on les redemande', async () => {
    poser(HOME)
    const { unmount } = render(<Tour screen="home" />)
    await attendre()
    toucher()
    unmount()
    render(<Tour screen="home" />)
    await attendre()
    // Celle d'après attend les premières boucles.
    expect(astuce()).toBeNull()
    cleanup()
    forgetTour()
    render(<Tour screen="home" />)
    await attendre()
    expect(astuce()).toBe('Glisse pour choisir ta distance')
  })

  it('laissent tranquille qui a déjà fait l’ancienne visite', async () => {
    localStorage.setItem('lacet.visite', 'oui')
    poser(HOME)
    render(<Tour screen="home" />)
    await attendre()
    expect(astuce()).toBeNull()
  })

  it('partent à Échap, et quand l’écran change', async () => {
    poser(HOME)
    const { rerender } = render(<Tour screen="home" />)
    await attendre()
    rerender(<Tour screen={null} />)
    expect(astuce()).toBeNull()
    rerender(<Tour screen="home" />)
    await attendre()
    // Pas encore lue : elle est revenue.
    expect(astuce()).toBe('Glisse pour choisir ta distance')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(astuce()).toBeNull()
  })

  it('se mesurent dans le cadre de l’app, pas dans la fenêtre', async () => {
    // Sur grand écran, l'app est un cadre de 390 px centré à 200 px du bord.
    document.body.innerHTML = '<div id="root"><div class="ruler"></div></div>'
    const box = (left, top, width, height) => () => ({ left, top, width, height, right: left + width, bottom: top + height })
    document.getElementById('root').getBoundingClientRect = box(200, 10, 390, 844)
    document.querySelector('.ruler').getBoundingClientRect = box(212, 22, 310, 44)
    render(<Tour screen="home" />)
    await attendre()
    const hole = document.querySelector('.tour__hole')
    expect(hole.style.left).toBe('6px')
    expect(hole.style.top).toBe('6px')
    const bubble = document.querySelector('.tour__bubble')
    expect(parseFloat(bubble.style.left) + parseFloat(bubble.style.width)).toBeLessThanOrEqual(374)
  })

  it('posent la bulle dessous, ou dessus près du bas, sans sortir de l’écran', () => {
    const view = { w: 390, h: 844 }
    const top = placeBubble({ left: 12, top: 12, bottom: 56, width: 310, height: 44 }, view)
    expect(top).toMatchObject({ below: true, left: 16, width: 320 })
    const low = placeBubble({ left: 360, top: 770, bottom: 814, width: 20, height: 44 }, view)
    expect(low.below).toBe(false)
    expect(low.left + low.width).toBeLessThanOrEqual(374)
    // La flèche vise encore l'élément, collé au bord droit.
    expect(low.left + low.arrow).toBeGreaterThan(340)
  })
})
