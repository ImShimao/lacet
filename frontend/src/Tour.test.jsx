/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Tour, { forgetTour, placeBubble, toured } from './Tour.jsx'

/**
 * Les conseils : tous d'affilée au premier lancement, y compris ceux des boucles,
 * avant qu'on en ait cherché une. Un toucher passe au suivant, « Passer » les ferme
 * tous, et ils ne reviennent que si on les redemande.
 */

const HOME = '<main class="stage"><div class="stage__tools"></div></main><button class="from"></button><div class="side panel--home"><div class="ruler"></div><div class="looks"></div><button class="btn--big"></button></div>'
const ALL = [
  'Glisse pour choisir ta distance',
  'Route ou chemin, plat ou côtes : choisis ici',
  'Touche ici pour partir d’ailleurs',
  'Laisse ton doigt sur la carte pour partir de là, y passer ou l’éviter',
  'Lance la recherche, puis touche une boucle pour la voir',
  'Touche sa note pour savoir d’où elle vient',
]
const poser = (html) => {
  document.querySelector('#ecran')?.remove()
  document.body.insertAdjacentHTML('beforeend', `<div id="ecran">${html}</div>`)
}
const attendre = () => act(async () => vi.advanceTimersByTime(3000))
const conseil = () => document.querySelector('.tour__say')?.textContent ?? null
const toucher = () => fireEvent.click(document.querySelector('.tour'))
/** Les conseils lus un à un, jusqu'au dernier. */
const lire = () => {
  const lus = []
  for (; conseil() && lus.length < 20; toucher()) lus.push(conseil())
  return lus
}

describe('les conseils', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    globalThis.CSS ??= { escape: String }
    globalThis.matchMedia ??= () => ({ matches: false })
    Element.prototype.scrollTo ??= () => {}
  })
  afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('se lisent tous d’affilée, puis se retirent', async () => {
    const onDone = vi.fn()
    poser(HOME)
    render(<Tour ready onDone={onDone} />)
    expect(toured()).toBe(false)
    await attendre()
    expect(lire()).toEqual(ALL)
    expect(onDone).toHaveBeenCalledOnce()
    expect(toured()).toBe(true)
  })

  it('montrent à quoi ressemblent les boucles, qui ne sont pas encore cherchées', async () => {
    poser(HOME)
    render(<Tour ready />)
    await attendre()
    for (let i = 0; i < 4; i++) toucher()
    expect(document.querySelectorAll('.tour__pic .rcard')).toHaveLength(3)
    // La première, choisie : la bande ne la coupe pas.
    expect(document.querySelector('.tour__pic .rcard').getAttribute('aria-pressed')).toBe('true')
    toucher()
    expect(document.querySelector('.tour__pic .saferow')).toBeTruthy()
    // Une image, pas des boutons : ni le doigt ni VoiceOver n'y entrent.
    expect(document.querySelector('.tour__pic').hasAttribute('inert')).toBe(true)
  })

  it('sautent ce que l’écran ne montre pas', async () => {
    poser(HOME.replace('<div class="looks"></div>', ''))
    render(<Tour ready />)
    await attendre()
    expect(document.querySelectorAll('.tour__dots i')).toHaveLength(5)
    expect(lire()).toEqual(ALL.filter((text) => !text.startsWith('Route')))
  })

  it('« Passer » et Échap les ferment tous', async () => {
    for (const fermer of [() => fireEvent.click(screen.getByRole('button', { name: 'Passer' })), () => fireEvent.keyDown(window, { key: 'Escape' })]) {
      const onDone = vi.fn()
      poser(HOME)
      render(<Tour ready onDone={onDone} />)
      await attendre()
      fermer()
      expect(conseil()).toBeNull()
      expect(onDone).toHaveBeenCalledOnce()
      expect(toured()).toBe(true)
      cleanup()
      forgetTour()
    }
  })

  it('s’effacent si l’écran change, et reprennent où ils en étaient', async () => {
    poser(HOME)
    const { rerender } = render(<Tour ready />)
    await attendre()
    toucher()
    rerender(<Tour ready={false} />)
    expect(conseil()).toBeNull()
    rerender(<Tour ready />)
    await attendre()
    expect(conseil()).toBe(ALL[1])
  })

  it('reviennent au lancement suivant tant qu’ils n’ont pas été lus, et quand on les redemande', async () => {
    poser(HOME)
    const { unmount } = render(<Tour ready />)
    await attendre()
    toucher()
    unmount()
    expect(toured()).toBe(false)
    render(<Tour ready />)
    await attendre()
    expect(lire()).toEqual(ALL)
    forgetTour()
    expect(toured()).toBe(false)
  })

  it('reviennent en entier à qui n’en avait vu qu’une partie, un par un', () => {
    // Jusqu'au 25 décembre 2026, on gardait le nombre de conseils lus.
    localStorage.setItem('lacet.visite', '3')
    expect(toured()).toBe(false)
    localStorage.setItem('lacet.visite', 'oui')
    expect(toured()).toBe(true)
  })

  it('se mesurent dans le cadre de l’app, pas dans la fenêtre', async () => {
    // Sur grand écran, l'app est un cadre de 390 px centré à 200 px du bord.
    document.body.innerHTML = '<div id="root"><div class="ruler"></div></div>'
    const box = (left, top, width, height) => () => ({ left, top, width, height, right: left + width, bottom: top + height })
    document.getElementById('root').getBoundingClientRect = box(200, 10, 390, 844)
    document.querySelector('.ruler').getBoundingClientRect = box(212, 22, 310, 44)
    render(<Tour ready />)
    await attendre()
    const hole = document.querySelector('.tour__hole')
    expect(hole.style.left).toBe('6px')
    expect(hole.style.top).toBe('6px')
    const bubble = document.querySelector('.tour__bubble')
    expect(parseFloat(bubble.style.left) + parseFloat(bubble.style.width)).toBeLessThanOrEqual(374)
  })

  it('éclairent la carte elle-même, entre la barre du haut, le panneau et les boutons', async () => {
    // Le halo entourait la colonne de boutons, à droite : on y laissait le doigt.
    poser(HOME)
    const box = (left, top, width, height) => () => ({ left, top, width, height, right: left + width, bottom: top + height })
    document.querySelector('.stage').getBoundingClientRect = box(0, 0, 393, 852)
    document.querySelector('.from').getBoundingClientRect = box(12, 71, 369, 58)
    document.querySelector('.side').getBoundingClientRect = box(0, 312, 393, 540)
    document.querySelector('.stage__tools').getBoundingClientRect = box(333, 141, 48, 144)
    render(<Tour ready />)
    await attendre()
    for (let i = 0; i < 3; i++) toucher()
    expect(conseil()).toBe(ALL[3])
    const { left, top, width, height } = document.querySelector('.tour__hole').style
    expect(parseFloat(left) + parseFloat(width)).toBeLessThan(333)
    expect(parseFloat(left) + parseFloat(width) / 2).toBeCloseTo(333 / 2)
    expect(parseFloat(top)).toBeGreaterThan(129)
    expect(parseFloat(top) + parseFloat(height)).toBeLessThan(312)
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
