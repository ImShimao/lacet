/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'

/**
 * Des écrans rendus en anglais, et la bascule à chaud : changer la langue dans
 * « Mon compte › Langue et unités » redessine l'écran, sans le recharger ni le
 * remonter, et la voix (`voice.test.js`) lit la même langue.
 */

vi.mock('./platform', () => ({ isNative: () => false, haptic: vi.fn(), saveTextFile: vi.fn() }))

const Account = (await import('./Account.jsx')).default
const Countdown = (await import('./Countdown.jsx')).default
const RunDetail = (await import('./RunDetail.jsx')).default
const { DEFAULTS } = await import('./FiltersSheet.jsx')
const { lang, setLang } = await import('./i18n')
const { wipe, load } = await import('./storage')

const account = (page) => (
  <Account
    page={page}
    onPage={() => {}}
    params={DEFAULTS}
    geo={{ status: 'idle' }}
    history={[]}
    poiPrefs={{}}
    onPoiPrefs={() => {}}
    onProfile={() => {}}
    onClearData={async () => {}}
    onRestored={() => {}}
  />
)

describe('l’app en anglais', () => {
  afterEach(() => {
    cleanup()
    wipe()
    setLang('fr')
  })

  it('change de langue sans recharger, et la garde', () => {
    render(account('language'))
    const langue = (name) => screen.getByRole('radio', { name })
    expect(langue("Comme l'iPhone")).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(langue('English'))
    expect(lang()).toBe('en')
    expect(load().language).toBe('en')
    expect(langue('English')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('The voice speaks the same language as the app.')).toBeInTheDocument()

    // Et retour : la langue se change aussi depuis l'anglais.
    fireEvent.click(langue('Français'))
    expect(screen.getByText("La voix parle la même langue que l'app.")).toBeInTheDocument()

    // La première ligne rend la main à l'iPhone (français sous jsdom, voir `test-setup.js`).
    fireEvent.click(langue("Comme l'iPhone"))
    expect(langue("Comme l'iPhone")).toHaveAttribute('aria-checked', 'true')
    expect(load().language).toBeNull()
  })

  it('montre le sommaire de Mon compte en anglais', () => {
    setLang('en')
    render(account(null))
    for (const title of ['Before leaving', 'The app', 'Appearance', 'My data', 'About']) {
      expect(screen.getByText(title)).toBeInTheDocument()
    }
    expect(screen.queryByText('Avant de partir')).toBeNull()
    expect(screen.getByText('No account: everything stays on your phone.')).toBeInTheDocument()
  })

  it('montre le compte à rebours en anglais', () => {
    setLang('en')
    render(<Countdown onDone={() => {}} onCancel={() => {}} />)
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  it('nomme la boucle courue en anglais, au bilan comme dans le détail', () => {
    setLang('en')
    const entry = { name: 'Boucle sud-ouest · Rue Vaugelas', ranAt: '2026-06-13T09:41:00Z', actual_distance_m: 9400, actual_duration_s: 3200 }
    const { unmount } = render(<RunDetail ending entry={entry} onClose={() => {}} />)
    expect(screen.getByText(/^Southwest loop · Rue Vaugelas/)).toBeInTheDocument()
    unmount()
    render(<RunDetail entry={entry} onClose={() => {}} />)
    expect(screen.getByText('Southwest loop · Rue Vaugelas')).toBeInTheDocument()
  })
})
