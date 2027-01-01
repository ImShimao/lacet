/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import RouteStrip, { MiniProfile } from './RouteStrip.jsx'

/**
 * Le relief de la boucle, bleu, avec en jaune et en rouge les passages à
 * surveiller. Parcouru du doigt, il allume le point sur la carte, et se marque
 * `strip--live` : la fiche s'efface alors autour de lui (`09-sheet.css`). Les deux
 * doivent repartir avec le doigt, même quand iOS reprend le geste, sans quoi la
 * fiche resterait vide.
 */

afterEach(cleanup)

const route = {
  distance_m: 2000,
  geometry: [[7.2, 47.9], [7.2134, 47.9], [7.2268, 47.9]],
  segments: [{ length_m: 1000, level: 'safe', separation: 2, speed_kmh: 30 }, { length_m: 1000, level: 'caution', separation: 0, speed_kmh: 50 }],
  elevation_profile: [
    { dist_m: 0, ele_m: 300, surface: 'paved' },
    { dist_m: 1000, ele_m: 330, surface: 'paved' },
    { dist_m: 2000, ele_m: 310, surface: 'gravel' },
  ],
}

function afficher(extra = {}) {
  const onScrub = vi.fn()
  const { container } = render(<RouteStrip route={{ ...route, ...extra }} onScrub={onScrub} />)
  const svg = container.querySelector('svg')
  // jsdom ne mesure rien : le profil fait ici 300 px de large.
  svg.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 60 })
  return { container, svg, onScrub }
}

describe('le relief', () => {
  it('dit entre quelles altitudes on reste, et marque les passages à surveiller', () => {
    const { container } = afficher()
    expect(screen.getByText('de 300 à 330 m')).toBeTruthy()
    expect(container.querySelectorAll('.strip__watch.k-route')).toHaveLength(1)
  })

  it('le dit quand l’altitude manque, sans inventer un profil', () => {
    afficher({ elevation_profile: null })
    expect(screen.getByText('altitude indisponible')).toBeTruthy()
  })

  it('en petit, se dessine sans légende', () => {
    const { container } = render(<MiniProfile route={route} />)
    expect(container.querySelector('.strip__watch')).toBeTruthy()
    expect(container.textContent).toBe('')
  })
})

describe('le relief parcouru du doigt', () => {
  it('montre le point touché, son altitude et sa rue, puis se tait', () => {
    const { container, svg, onScrub } = afficher()
    fireEvent.touchStart(svg, { touches: [{ clientX: 300 }] })
    expect(onScrub).toHaveBeenLastCalledWith([7.2268, 47.9])
    expect(container.querySelector('.strip--live')).toBeTruthy()
    expect(screen.getByText(/310 m · autre route · chemin/)).toBeTruthy()
    fireEvent.touchEnd(svg)
    expect(onScrub).toHaveBeenLastCalledWith(null)
    expect(container.querySelector('.strip--live')).toBeNull()
    expect(screen.queryByText(/autre route/)).toBeNull()
  })

  it('se tait aussi quand iOS reprend le geste', () => {
    const { container, svg, onScrub } = afficher()
    fireEvent.touchStart(svg, { touches: [{ clientX: 150 }] })
    fireEvent.touchCancel(svg)
    expect(onScrub).toHaveBeenLastCalledWith(null)
    expect(container.querySelector('.strip--live')).toBeNull()
  })
})

describe('le petit relief, sur la première fiche', () => {
  const petit = () => {
    const [onScrub, onSheet] = [vi.fn(), vi.fn()]
    // Le parent tient le rôle de la fiche, qui suit le même doigt (`useSheetDrag`).
    const { container } = render(<div onPointerMove={onSheet}><MiniProfile route={route} onScrub={onScrub} /></div>)
    const strip = container.querySelector('.ministrip')
    strip.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 42 })
    return { container, strip, onScrub, onSheet }
  }
  // jsdom n'a pas de PointerEvent complet : les coordonnées passent par un MouseEvent.
  const doigt = (el, type, clientX = 0, clientY = 0) => fireEvent(el, new MouseEvent(type, { bubbles: true, clientX, clientY }))

  it('suit le doigt qui glisse de côté, et garde le geste pour lui', () => {
    const { container, strip, onScrub, onSheet } = petit()
    doigt(strip, 'pointerdown', 100, 20)
    expect(onScrub).not.toHaveBeenCalled()
    doigt(strip, 'pointermove', 300, 24)
    expect(onScrub).toHaveBeenLastCalledWith([7.2268, 47.9])
    expect(container.querySelector('.ministrip--live')).toBeTruthy()
    expect(screen.getByText(/310 m · autre route · chemin/)).toBeTruthy()
    // Une fois parti de côté, un doigt qui monte n'ouvre pas la fiche.
    doigt(strip, 'pointermove', 290, -80)
    expect(onSheet).not.toHaveBeenCalled()
    doigt(strip, 'pointerup', 290, -80)
    expect(onScrub).toHaveBeenLastCalledWith(null)
    expect(container.textContent).toBe('')
  })

  it('laisse à la fiche le doigt qui monte', () => {
    const { strip, onScrub, onSheet } = petit()
    doigt(strip, 'pointerdown', 100, 20)
    doigt(strip, 'pointermove', 104, -10)
    doigt(strip, 'pointermove', 160, -40)
    expect(onSheet).toHaveBeenCalledTimes(2)
    expect(onScrub).not.toHaveBeenCalled()
  })

  it('se tait quand iOS reprend le geste', () => {
    const { container, strip, onScrub } = petit()
    doigt(strip, 'pointerdown', 100, 20)
    doigt(strip, 'pointermove', 200, 20)
    doigt(strip, 'pointercancel')
    expect(onScrub).toHaveBeenLastCalledWith(null)
    expect(container.querySelector('.ministrip--live')).toBeNull()
  })
})
