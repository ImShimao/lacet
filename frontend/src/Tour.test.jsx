/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Tour, { placeBubble } from './Tour.jsx'

/**
 * La visite guidée : une bulle par élément présent à l'écran, sautant ceux qui
 * manquent, une seule fois ; et une bulle qui ne sort jamais de l'écran.
 */

describe('la visite guidée', () => {
  afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('montre les éléments présents, puis ne revient plus', async () => {
    vi.useFakeTimers()
    // Seuls la recherche et le bouton de recherche sont à l'écran.
    document.body.innerHTML = '<div class="search"></div><div class="panel"><button class="btn--big"></button></div>'
    const onDone = vi.fn()
    render(<Tour onDone={onDone} />)
    await act(async () => vi.advanceTimersByTime(2000))

    expect(screen.getByRole('heading', { name: 'Le départ' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Étape 1 sur 2' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }))
    expect(screen.getByRole('heading', { name: 'Trouver ma boucle' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: "C'est parti" }))
    expect(onDone).toHaveBeenCalled()
    expect(localStorage.getItem('lacet.visite')).toBe('oui')

    cleanup()
    render(<Tour />)
    await act(async () => vi.advanceTimersByTime(2000))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('revient d’un cran, et s’arrête à Échap', async () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<div class="search"></div><div class="sportpill"></div><div class="panel"><button class="btn--big"></button></div>'
    render(<Tour />)
    await act(async () => vi.advanceTimersByTime(2000))
    // À la première bulle, rien derrière : pas de « Retour ».
    expect(screen.queryByRole('button', { name: 'Retour' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }))
    expect(screen.getByRole('heading', { name: 'Les filtres' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }))
    expect(screen.getByRole('heading', { name: 'Le départ' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByRole('heading', { name: 'Les filtres' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem('lacet.visite')).toBe('oui')
  })

  it('avance d’une bulle quand on touche le voile, et finit à la dernière', async () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<div class="search"></div><div class="panel"><button class="btn--big"></button></div>'
    render(<Tour />)
    await act(async () => vi.advanceTimersByTime(2000))
    fireEvent.click(document.querySelector('.tour'))
    expect(screen.getByRole('heading', { name: 'Trouver ma boucle' })).toBeTruthy()
    // Un toucher dans la bulle n'avance pas.
    fireEvent.click(screen.getByRole('heading', { name: 'Trouver ma boucle' }))
    expect(screen.getByRole('heading', { name: 'Trouver ma boucle' })).toBeTruthy()
    fireEvent.click(document.querySelector('.tour'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('se mesure dans le cadre de l’app, pas dans la fenêtre', async () => {
    vi.useFakeTimers()
    // Sur grand écran, l'app est un cadre de 390 px centré à 200 px du bord.
    document.body.innerHTML = '<div id="root"><div class="search"></div></div>'
    const box = (left, top, width, height) => () => ({ left, top, width, height, right: left + width, bottom: top + height })
    document.getElementById('root').getBoundingClientRect = box(200, 10, 390, 844)
    document.querySelector('.search').getBoundingClientRect = box(212, 22, 310, 44)
    render(<Tour />)
    await act(async () => vi.advanceTimersByTime(2000))
    const hole = document.querySelector('.tour__hole')
    expect(hole.style.left).toBe('6px')
    expect(hole.style.top).toBe('6px')
    // La bulle tient dans les 390 px du cadre.
    const bubble = document.querySelector('.tour__bubble')
    expect(parseFloat(bubble.style.left) + parseFloat(bubble.style.width)).toBeLessThanOrEqual(374)
  })

  it('pose la bulle dessous, ou dessus près du bas, sans sortir de l’écran', () => {
    const view = { w: 390, h: 844 }
    const top = placeBubble({ left: 12, top: 12, bottom: 56, width: 310, height: 44 }, view)
    expect(top).toMatchObject({ below: true, left: 16, width: 320 })
    const low = placeBubble({ left: 360, top: 700, bottom: 744, width: 20, height: 44 }, view)
    expect(low.below).toBe(false)
    expect(low.left + low.width).toBeLessThanOrEqual(374)
    // La flèche vise encore l'élément, collé au bord droit.
    expect(low.left + low.arrow).toBeGreaterThan(340)
  })
})
