/** @vitest-environment jsdom */
import { existsSync, readdirSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Les logos au choix : le choix se garde, change l'icône d'iOS et l'ouverture,
 * et demande Lacet+. Chaque logo de la liste a son icône dessinée : sans elle,
 * iOS refuserait le changement sans rien dire.
 */

const native = vi.hoisted(() => ({ setAppIcon: vi.fn() }))
vi.mock('./platform', () => ({ isNative: () => true, haptic: vi.fn(), saveTextFile: vi.fn() }))
vi.mock('./native', () => native)
// MapLibre ne se charge pas sous jsdom ; les vignettes de cartes ont leur essai dans e2e.
vi.mock('./MapTiles.jsx', () => ({ default: () => null }))
window.matchMedia = () => ({ matches: false, addEventListener: () => {} })

const Account = (await import('./Account.jsx')).default
const Launch = (await import('./Launch.jsx')).default
const { DEFAULTS } = await import('./FiltersSheet.jsx')
const { getLogo, syncIcon } = await import('./Logo.jsx')
const { LOGOS } = await import('./logos')
const plus = await import('./plus')
const { load, save, wipe } = await import('./storage')

const page = () =>
  render(
    <Account page="appearance" onPage={() => {}} params={DEFAULTS} geo={{ status: 'idle' }} history={[]} poiPrefs={{}}
      onPoiPrefs={() => {}} onProfile={() => {}} onClearData={async () => {}} onRestored={() => {}} />,
  )

describe('logos au choix', () => {
  beforeEach(() => {
    wipe()
    native.setAppIcon.mockClear()
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('part du lacet noir et bleu, et un logo inconnu y ramène', () => {
    expect(getLogo().key).toBe('nuit')
    save({ logo: 'disparu' })
    expect(getLogo().key).toBe('nuit')
  })

  it("change l'icône et l'ouverture, et garde le choix", async () => {
    page()
    fireEvent.click(screen.getByRole('radio', { name: 'Crème' }))
    expect(screen.getByRole('radio', { name: 'Crème' }).getAttribute('aria-checked')).toBe('true')
    expect(load().logo).toBe('creme')
    await vi.waitFor(() => expect(native.setAppIcon).toHaveBeenCalledWith('Logo-creme'))

    cleanup()
    const { container } = render(<Launch />)
    expect(container.querySelector('.launch').style.background).toBe('rgb(243, 241, 234)')
  })

  it("attend la première image, puis laisse le temps de voir le fil", () => {
    vi.useFakeTimers()
    const { container } = render(<Launch />)
    const stage = () => container.querySelector('.launch')?.className
    expect(stage()).toContain('launch--wait')
    act(() => vi.advanceTimersByTime(50))
    expect(stage()).toContain('launch--in')
    act(() => vi.advanceTimersByTime(2800))
    expect(stage()).toContain('launch--in')
    act(() => vi.advanceTimersByTime(150))
    expect(stage()).toContain('launch--out')
    act(() => vi.advanceTimersByTime(500))
    expect(stage()).toBeUndefined()
    vi.useRealTimers()
  })

  it("rend l'icône d'origine après « Tout effacer »", async () => {
    save({ logo: 'corail' })
    wipe()
    await syncIcon()
    expect(native.setAppIcon).toHaveBeenCalledWith(null)
  })

  it('a une icône dessinée pour chaque logo, et pas une de trop', () => {
    expect(LOGOS).toHaveLength(12)
    expect(existsSync('resources/icon.png')).toBe(true)
    expect(readdirSync('resources/logos').sort()).toEqual(LOGOS.slice(1).map((l) => `${l.key}.png`).sort())
  })

  it('sans Lacet+, ouvre la page d’offre et ne change rien', () => {
    vi.stubEnv('DEV', false)
    plus.setPlusState({ channel: 'store', subscribed: false })
    page()
    fireEvent.click(screen.getByRole('radio', { name: 'Corail' }))
    expect(plus.plusState().paywall).toBe('logos')
    expect(load().logo).toBeUndefined()
    plus.setPlusState({ channel: null, paywall: null })
    vi.unstubAllEnvs()
  })
})
