/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import ShareSheet from './ShareSheet.jsx'
import { figuresOf, templatesFor } from './shareCard'

vi.mock('./contact', () => ({ shareText: vi.fn() }))
vi.mock('./shareMap', () => ({ mapBehind: vi.fn().mockRejectedValue(new Error('pas de carte dans jsdom')) }))

/**
 * La page de partage : les modèles offerts selon ce que la sortie a gardé, avec
 * carte, sans carte ou sur une photo, et le texte qui part quand l'image ne se
 * fait pas.
 */

const ancienne = { ranAt: '2026-10-02T08:00:00Z', name: 'Boucle nord', sport: 'run', actual_distance_m: 8000, actual_duration_s: 2880 }
const complete = {
  ...ancienne,
  actual_ascent_m: 48,
  track: [[7.21, 47.91], [7.22, 47.92], [7.23, 47.91]],
  splits: [{ km: 1, seconds: 360 }, { km: 2, seconds: 350 }],
}

describe('templatesFor', () => {
  it('n’offre ni la trace ni les kilomètres à une sortie qui ne les a plus', () => {
    expect(templatesFor(ancienne).map((t) => t.key)).toEqual(['plain', 'photo', 'figures', 'band'])
  })

  it('offre tout à une sortie complète, la carte en premier', () => {
    expect(templatesFor(complete).map((t) => t.key)).toEqual(['card', 'plain', 'photo', 'trace', 'figures', 'band', 'splits'])
  })

  it('dit le dénivelé seulement s’il a été mesuré', () => {
    expect(figuresOf(ancienne).map(([, l]) => l)).toEqual(['Distance', 'Allure', 'Temps'])
    expect(figuresOf(complete)[3]).toEqual(['48 m', 'Dénivelé +'])
  })
})

describe('ShareSheet', () => {
  // jsdom ne dessine pas : sans canevas, les images restent vides, comme sur un
  // système qui refuserait le dessin.
  beforeAll(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  afterEach(cleanup)

  it('ouvre sur l’image complète et change d’explication avec le modèle', () => {
    render(<ShareSheet entry={complete} onClose={() => {}} />)
    expect(screen.getByRole('radio', { name: 'Sans carte' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: 'Trace' }))
    expect(screen.getByText(/colle-la sur une photo de ta story/)).toBeTruthy()
  })

  it('partage le texte quand l’image ne se fait pas', async () => {
    const { shareText } = await import('./contact')
    render(<ShareSheet entry={complete} onClose={() => {}} />)
    const send = screen.getByRole('button', { name: 'Partager' })
    await waitFor(() => expect(send.disabled).toBe(false))
    fireEvent.click(send)
    await waitFor(() => expect(shareText).toHaveBeenCalled())
    expect(shareText.mock.calls[0][0]).toBe('Boucle nord — 8,00 km · 6:00 /km · 48:00 · 48 m — avec Lacet')
  })

  it('demande la carte à poser derrière la trace, sans les deux cents mètres de la porte', async () => {
    // De la 1.1.78 à la 1.1.86, un import oublié l'empêchait, et l'image partait sans carte :
    // le `catch` prévu pour une panne de réseau avalait l'erreur.
    const { mapBehind } = await import('./shareMap')
    const track = Array.from({ length: 30 }, (_, i) => [7.2 + i * 0.001, 47.9])
    render(<ShareSheet entry={{ ...complete, track }} mapStyle="dark" onClose={() => {}} />)
    await waitFor(() => expect(mapBehind).toHaveBeenCalled())
    const [line, style] = mapBehind.mock.calls[0]
    expect(style).toBe('dark')
    expect(line).toEqual(track.slice(3, -3))
  })

  it('se ferme d’Échap', () => {
    const onClose = vi.fn()
    render(<ShareSheet entry={ancienne} onClose={onClose} />)
    fireEvent.keyDown(document.activeElement, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})

describe('avec carte, sans carte, ou sur une photo', () => {
  const longue = { ...complete, track: Array.from({ length: 30 }, (_, i) => [7.2 + i * 0.001, 47.9]) }
  const send = () => screen.getByRole('button', { name: 'Partager' })
  const pick = (name) => fireEvent.click(screen.getByRole('radio', { name }))
  const choose = () => fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [new File(['x'], 'moi.jpg', { type: 'image/jpeg' })] } })
  let mapBehind

  beforeEach(async () => {
    ;({ mapBehind } = await import('./shareMap'))
    // Un canevas qui accepte tout, et rend à chaque fois une image différente.
    globalThis.Path2D ??= class {}
    const answers = { measureText: { width: 100 }, createLinearGradient: { addColorStop() {} } }
    HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (_, name) => () => answers[name], set: () => true })
    let n = 0
    HTMLCanvasElement.prototype.toDataURL = () => `data:image/png;base64,${(n += 1)}`
    URL.createObjectURL = () => 'blob:photo'
    URL.revokeObjectURL = () => {}
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('offre les deux, chacune avec son image', async () => {
    mapBehind.mockResolvedValueOnce({ image: { width: 1080, height: 1350 }, points: [[0, 0], [9, 9]], dark: true })
    render(<ShareSheet entry={longue} mapStyle="dark" onClose={() => {}} />)
    const avec = (await screen.findByAltText('Aperçu : Carte')).src
    pick('Sans carte')
    expect(screen.getByAltText('Aperçu : Sans carte').src).not.toBe(avec)
  })

  it('n’envoie rien à la place d’une carte qui se prépare, et laisse partager sans elle', async () => {
    mapBehind.mockReturnValueOnce(new Promise(() => {}))
    render(<ShareSheet entry={longue} mapStyle="dark" onClose={() => {}} />)
    expect(screen.getByRole('radio', { name: 'Carte' }).getAttribute('aria-checked')).toBe('true')
    expect(send().disabled).toBe(true)
    pick('Sans carte')
    await waitFor(() => expect(send().disabled).toBe(false))
  })

  it('retire « Carte » quand elle ne vient pas, et le dit', async () => {
    render(<ShareSheet entry={longue} mapStyle="dark" onClose={() => {}} />)
    await waitFor(() => expect(screen.queryByRole('radio', { name: 'Carte' })).toBeNull())
    expect(screen.getByRole('radio', { name: 'Sans carte' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText(/La carte n’a pas pu se charger/)).toBeTruthy()
  })

  it('demande une photo, la montre, et laisse en changer', async () => {
    vi.stubGlobal('Image', class { set src(_) { queueMicrotask(() => this.onload()) } })
    const opened = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
    render(<ShareSheet entry={longue} onClose={() => {}} />)
    pick('Photo')
    expect(opened).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Ajouter une photo' })).toBeTruthy()
    expect(send().disabled).toBe(true)
    choose()
    expect(await screen.findByAltText('Aperçu : Photo')).toBeTruthy()
    expect(send().disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Changer de photo' }))
    expect(opened).toHaveBeenCalledTimes(2)
    opened.mockRestore()
  })

  it('dit qu’une photo ne s’ouvre pas', async () => {
    vi.stubGlobal('Image', class { set src(_) { queueMicrotask(() => this.onerror()) } })
    render(<ShareSheet entry={longue} onClose={() => {}} />)
    pick('Photo')
    choose()
    expect(await screen.findByText('Cette photo ne s’ouvre pas. Essaies-en une autre.')).toBeTruthy()
    expect(send().disabled).toBe(true)
  })
})
