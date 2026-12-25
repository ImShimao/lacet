/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { closeOverlay, WORDING } from './android'
import { DICTIONARIES, setLang, t } from './i18n'
import useModal from './useModal'

/**
 * Le bouton retour d'Android : il referme la feuille du dessus, une à la fois, et
 * rend faux quand il n'y en a plus — c'est ce qui laisse l'écran décider.
 */

function Sheet({ name, onClose }) {
  const panel = useModal(onClose)
  return (
    <div ref={panel} tabIndex={-1}>
      {name}
    </div>
  )
}

function Screen() {
  const [open, setOpen] = useState(['dessous', 'dessus'])
  return open.map((name) => <Sheet key={name} name={name} onClose={() => setOpen((l) => l.filter((n) => n !== name))} />)
}

describe('les phrases propres à Android', () => {
  const key = "Comme l'iPhone"
  afterEach(() => {
    delete window.Capacitor
    setLang('fr')
  })

  it('ne changent rien sur iPhone', () => {
    window.Capacitor = { getPlatform: () => 'ios' }
    expect(t(key)).toBe(key)
    setLang('en')
    expect(t(key)).toBe('Like the iPhone')
  })

  it('remplacent celles de l’iPhone, traduites, variables comprises', () => {
    window.Capacitor = { getPlatform: () => 'android' }
    expect(t(key)).toBe('Comme le téléphone')
    for (const code of Object.keys(DICTIONARIES)) {
      setLang(code)
      expect(t(key)).not.toMatch(/iPhone/)
    }
    setLang('fr')
    const ascent = Object.keys(DICTIONARIES.en).find((k) => k.includes('Mouvements et forme'))
    expect(t(ascent, { v1: ' (test)' })).toMatch(/grandeur \(test\)\. Cet appareil n'a pas de baromètre/)
  })

  // Une phrase d'écran retouchée sans sa clé d'ici, et Android redisait le
  // réglage de l'iPhone, sans qu'aucun essai ne le voie.
  it('remplacent des phrases qu’un écran dit encore', () => {
    const screens = Object.entries(import.meta.glob('./*.{js,jsx}', { query: '?raw', import: 'default', eager: true }))
      .filter(([file]) => !/test|android/.test(file))
      .map(([, source]) => source.replaceAll("\\'", "'"))
      .join('\n')
    expect(Object.keys(WORDING).filter((key) => !screens.includes(key))).toEqual([])
  })
})

describe('le bouton retour', () => {
  afterEach(cleanup)

  it('ferme la feuille du dessus, puis celle du dessous, puis plus rien', async () => {
    render(<Screen />)
    expect(closeOverlay()).toBe(true)
    await vi.waitFor(() => expect(screen.queryByText('dessus')).toBeNull())
    expect(screen.getByText('dessous')).toBeTruthy()
    expect(closeOverlay()).toBe(true)
    await vi.waitFor(() => expect(screen.queryByText('dessous')).toBeNull())
    expect(closeOverlay()).toBe(false)
  })

  it('ferme un menu ouvert avant la feuille qui le porte', () => {
    const onMenu = vi.fn()
    const onSheet = vi.fn()
    render(
      <>
        <Sheet name="feuille" onClose={onSheet} />
        <div className="pop__scrim" onClick={onMenu} />
      </>,
    )
    expect(closeOverlay()).toBe(true)
    expect(onMenu).toHaveBeenCalledOnce()
    expect(onSheet).not.toHaveBeenCalled()
  })
})
