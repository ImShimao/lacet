/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * La page « Apparence » et ce qu'elle pose sur `<html>`.
 *
 * Le choix doit agir tout de suite (les jetons de `01-base.css` lisent les
 * attributs), survivre à un relancement, suivre iOS en automatique, et partir
 * avec « Tout effacer » comme le reste des réglages.
 */

// MapLibre ne se charge pas sous jsdom : les vignettes de cartes ont leur essai dans la page (e2e).
vi.mock('./MapTiles.jsx', () => ({ default: ({ onChange }) => <button onClick={() => onChange('fjord')}>Fjord</button> }))
vi.mock('./platform', () => ({ isNative: () => false, haptic: vi.fn(), saveTextFile: vi.fn() }))

// L'iPhone en mode clair, et de quoi le faire passer en sombre.
let osLight = true
const media = new Set()
window.matchMedia = () => ({
  get matches() {
    return osLight
  },
  addEventListener: (_type, fn) => media.add(fn),
})
const setOs = (light) => {
  osLight = light
  for (const fn of media) fn()
}

const Account = (await import('./Account.jsx')).default
const { DEFAULTS } = await import('./FiltersSheet.jsx')
const { load, wipe } = await import('./storage')
const { startAppearance } = await import('./appearance')

const root = document.documentElement

function page(key, props = {}) {
  return render(
    <div className="side__body">
      <Account
        page={key}
        onPage={() => {}}
        params={DEFAULTS}
        geo={{ status: 'idle' }}
        history={[]}
        poiPrefs={{}}
        onPoiPrefs={() => {}}
        onProfile={() => {}}
        onClearData={async () => {}}
        onRestored={() => {}}
        {...props}
      />
    </div>,
  )
}

/** Chaque choix est une image : on la touche, elle s'applique. */
const choisir = (choix) => fireEvent.click(screen.getAllByRole('radio', { name: choix })[0])

describe('Apparence', () => {
  beforeEach(() => {
    wipe()
    setOs(true)
    startAppearance()
  })
  afterEach(() => cleanup())

  it("part de l'accent bleu, du thème de l'iPhone et du texte normal", () => {
    expect(root.dataset.accent).toBe('blue')
    expect(root.dataset.theme).toBe('light')
    expect(root.dataset.text).toBe('normal')
    page(null)
    expect(screen.getByRole('button', { name: /^Apparence/ }).textContent).toContain('Bleu, auto')
  })

  it('applique chaque choix au toucher et le garde', () => {
    page('appearance')
    choisir('Sombre')
    choisir('Violet')
    fireEvent.click(screen.getByTitle('Grande'))

    expect(root.dataset.theme).toBe('dark')
    expect(root.dataset.accent).toBe('violet')
    expect(root.dataset.text).toBe('large')
    expect(screen.getByRole('radio', { name: 'Violet' }).getAttribute('aria-checked')).toBe('true')
    expect(load().appearance).toEqual({ accent: 'violet', theme: 'dark', text: 'large' })

    // Au lancement suivant, le choix revient du magasin.
    root.removeAttribute('data-accent')
    startAppearance()
    expect(root.dataset.accent).toBe('violet')
  })

  it("suit iOS en automatique, et seulement en automatique", () => {
    setOs(false)
    expect(root.dataset.theme).toBe('dark')
    setOs(true)
    expect(root.dataset.theme).toBe('light')

    page('appearance')
    choisir('Sombre')
    setOs(true)
    expect(root.dataset.theme).toBe('dark')
  })

  it('change le fond de carte et les pistes cyclables sans feuille à valider', async () => {
    const onMap = vi.fn()
    page('appearance', { mapStyle: 'light', cycleways: false, onMap })
    fireEvent.click(await screen.findByText('Fjord'))
    expect(onMap).toHaveBeenLastCalledWith('fjord', false)
    fireEvent.click(screen.getByRole('switch', { name: 'Pistes cyclables' }))
    expect(onMap).toHaveBeenLastCalledWith('light', true)
  })

  it('repart à zéro avec « Tout effacer »', () => {
    page('appearance')
    choisir('Vert')
    expect(root.dataset.accent).toBe('green')

    wipe()
    startAppearance()
    expect(root.dataset.accent).toBe('blue')
    expect(load().appearance).toBeUndefined()
  })
})
