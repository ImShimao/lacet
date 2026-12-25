/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SafetyPanel, { Dodged, SafetyRow } from './SafetyPanel.jsx'

/**
 * Sur quoi repose la note. Une boucle notée A a fait courir quinze kilomètres
 * dont près de quatre au bord des voitures : l'écran doit dire combien, où, et
 * ne jamais ranger un trottoir seulement probable avec un trottoir connu.
 */

afterEach(cleanup)

const safety = { grade: 'A', protected_share: 0.6, exposed_m: 0, longest_exposed_m: 0, unprotected_crossings: 0, protected_crossings: 0, unlit_m: null, notes: [] }
const seg = (length_m, separation, level = 'safe', road = '') => ({ length_m, separation, level, road, speed_kmh: 50 })
const boucle = (segments, extra = {}) => ({
  distance_m: segments.reduce((m, s) => m + s.length_m, 0),
  geometry: Array.from({ length: 101 }, (_, i) => [7.2 + i * 0.001341, 47.9]),
  segments,
  safety: { ...safety, ...extra },
})
const route = boucle([seg(6000, 2), seg(3000, 1.5), seg(800, 1.5, 'caution', 'Rue du Markstein'), seg(200, 0, 'risk', 'D 430')], { grade: 'C' })

describe('le détail de la note', () => {
  it('compte à part chaque sorte de rue', () => {
    render(<SafetyPanel route={route} />)
    expect(screen.getByText('Longs passages en bord de route')).toBeTruthy()
    expect(screen.getByText('1,0 km sur 10,0 sans trottoir confirmé')).toBeTruthy()
    const lignes = screen.getAllByRole('listitem').slice(0, 4).map((li) => li.textContent)
    expect(lignes).toEqual([
      'Sans voituresnoté sur la carte6,0 km',
      'Rues calmestrottoir probable3,0 km',
      'Routes passantestrottoir à confirmer800 m',
      'Autres routesaucun trottoir connu200 m',
    ])
  })

  // « 10 m sur 5,7 » se lisait dix mètres sur cinq mètres et demi.
  it('écrit les deux unités quand elles diffèrent', () => {
    render(<SafetyPanel route={boucle([seg(5690, 2), seg(10, 1.5, 'caution', 'Rue du Markstein')])} />)
    expect(screen.getByText('10 m sur 5,7 km sans trottoir confirmé')).toBeTruthy()
  })

  it('liste les passages, et montre celui qu’on touche', () => {
    const onShow = vi.fn()
    render(<SafetyPanel route={route} onShow={onShow} />)
    fireEvent.click(screen.getByRole('button', { name: /Rue du Markstein/ }))
    // Les deux bouts se touchent : un seul passage, au nom du plus long.
    expect(screen.getByText('au km 9,0 · 1,0 km')).toBeTruthy()
    expect(onShow.mock.calls[0][0][0]).toBeCloseTo(7.3274, 3)
  })

  it('ne parle pas de trottoir à vélo', () => {
    render(<SafetyPanel route={route} sport="bike" />)
    expect(screen.queryByText(/trottoir/)).toBeNull()
  })

  it('ne met pas sur le dos des routes une note baissée par les traversées', () => {
    render(<SafetyPanel route={boucle([seg(5000, 2)], { grade: 'B', unprotected_crossings: 4 })} />)
    expect(screen.getByText('Des traversées sans passage piéton')).toBeTruthy()
  })

  it('dit qu’un parcours n’a pas de note, au lieu de laisser un vide', () => {
    render(<SafetyPanel route={{ ...route, safety: null, segments: [], imported: true }} />)
    expect(screen.getByText('Pas de note')).toBeTruthy()
    expect(screen.getByText(/ne suit aucune rue connue/)).toBeTruthy()
  })
})

describe('la ligne de la note, sous les vignettes', () => {
  it('tient en une phrase et ouvre la fiche', () => {
    const onOpen = vi.fn()
    render(<SafetyRow route={boucle([seg(7400, 2), seg(2310, 1.5), seg(290, 1.5, 'caution')])} onOpen={onOpen} />)
    fireEvent.click(screen.getByRole('button', { name: /À l’écart du trafic/ }))
    expect(screen.getByText('74 % sans voitures · 290 m à surveiller')).toBeTruthy()
    expect(onOpen).toHaveBeenCalled()
  })

  it('chaque passage a son bouton « Contourner », sauf celui qui n’a pas mieux', () => {
    const dodge = vi.fn()
    const { container, rerender } = render(<SafetyPanel route={route} detour={{ dodge, busy: null, stuck: [], before: null }} />)
    const buttons = screen.getAllByRole('button', { name: 'Contourner' })
    fireEvent.click(buttons[0])
    const { from_m } = dodge.mock.calls[0][0]
    rerender(<SafetyPanel route={route} detour={{ dodge, busy: null, stuck: [from_m], before: null }} />)
    expect(screen.queryAllByRole('button', { name: 'Contourner' })).toHaveLength(buttons.length - 1)
    expect(container.textContent).toContain('Pas de chemin plus calme')
  })

  it('après un détour, montre l’avant et l’après, et rend la boucle d’avant', () => {
    const undo = vi.fn()
    const { container } = render(<Dodged before={{ distance_m: 5200, safety: { grade: 'C' } }} route={{ distance_m: 5400, safety: { grade: 'B' } }} onUndo={undo} />)
    expect(container.textContent).toMatch(/C.*5,2.*B.*5,4/)
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre la boucle d’avant' }))
    expect(undo).toHaveBeenCalled()
  })
})
