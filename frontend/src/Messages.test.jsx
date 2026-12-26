/** @vitest-environment jsdom */
/**
 * Les messages : un seul à la fois, le plus important d'abord, avec le geste qui
 * répare. Les autres attendent derrière, à un toucher : aucun ne se perd.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import Messages from './Messages.jsx'
import { appMessages, resultMessages } from './messages'

afterEach(cleanup)

const boucle = (extra = {}) => ({ id: 'r1', distance_m: 9900, duration_s: 3900, ascent_m: 66, geometry: [[7.2, 47.9], [7.21, 47.91], [7.2, 47.9]], ...extra })
const params = { sport: 'run', surface: 'mixed', elevation: 'rolling', distance_km: 10, mode: 'distance' }
// Midi en juin : aucune boucle d'une heure ne finit de nuit.
const MIDI = Date.parse('2026-06-15T10:00:00Z')
const lire = (options = {}) => {
  const routes = options.routes ?? [boucle()]
  return resultMessages({ meta: {}, params, routes, selected: routes[0], searched: true, all: true, now: MIDI, ...options })
}
const cles = (options) => lire(options).map((m) => m.key)

describe('ce que disent les boucles trouvées', () => {
  it('rien quand tout s’est bien passé', () => {
    expect(lire()).toEqual([])
  })

  it('d’abord ce qui touche à la sécurité, puis ce qui manque, puis le reste', () => {
    expect(
      cles({
        meta: { salvaged: 'crossings', relaxed: true, heading_missed: 'nord', partial: true, elevation_skipped: true, weather: { temp_c: 1, rain_mm: 0 } },
        snapped: 60,
        params: { ...params, climb_m: 500 },
      }),
    ).toEqual(['grade', 'side', 'streets', 'climb', 'relief', 'snapped', 'weather'])
  })

  it('« à toi de juger » reste dit quand aucune boucle ne tient la note', () => {
    for (const salvaged of ['exposed_share', 'longest_exposed', 'crossings', 'default', 'inconnu']) {
      const [message] = lire({ meta: { relaxed: true, salvaged } })
      expect(message.warn, salvaged).toBe(true)
      expect(message.sub, salvaged).toMatch(/à toi de juger/)
    }
    expect(lire({ meta: { relaxed: true } })[0].sub).toMatch(/à toi de juger/)
  })

  it('la montée au mieux, et la recherche qui va avec', () => {
    const onSearchWith = vi.fn()
    const [message] = lire({ params: { ...params, climb_m: 300 }, onSearchWith })
    expect(message).toMatchObject({ title: '66 m au mieux', sub: 'tu demandais 300 m', action: 'Viser 66' })
    message.onAct()
    expect(onSearchWith).toHaveBeenCalledWith({ climb_m: 66 })
  })

  it('repliée, ne redit pas ce que les pastilles disent déjà', () => {
    expect(cles({ params: { ...params, climb_m: 300 }, snapped: 60, all: false })).toEqual([])
  })

  it('la nuit avant le retour, en jaune', () => {
    const soir = Date.parse('2026-12-23T15:30:00Z')
    const [message] = lire({ now: soir, routes: [boucle({ duration_s: 5400 })] })
    expect(message).toMatchObject({ key: 'night', warn: true })
    expect(message.title).toMatch(/^Nuit à \d+:\d\d$/)
    expect(message.sub).toMatch(/lampe/)
  })

  // Le départ d'un ami : seul un nouveau lien le rend. Tant qu'il manque, ça se lit, même
  // sur un favori rouvert ; seule la nuit, qu'il faut savoir avant de partir, passe avant.
  it('le bout qui manque à la boucle d’un ami, chaque fois qu’on la regarde', () => {
    const routes = [boucle({ imported: true, matched: true, hidden: true, duration_s: 5400 })]
    const [message] = lire({ routes, searched: false, all: false })
    expect(message).toMatchObject({ icon: 'lock', title: 'Il manque un bout' })
    expect(message.sub).toMatch(/lien complet/)
    expect(cles({ routes, searched: false, freshImport: true })).toEqual(['hidden'])
    expect(cles({ routes, searched: false, now: Date.parse('2026-12-23T15:30:00Z') })).toEqual(['night', 'hidden'])
  })

  it('la boucle déjà courue, son jour et son temps', () => {
    const run = { ranAt: Date.parse('2026-12-12T09:00:00Z'), actual_duration_s: 5280 }
    expect(lire({ known: { run, share: 1 } })[0]).toMatchObject({ title: 'Déjà courue', sub: 'le 12 décembre, en 1 h 28' })
    expect(lire({ known: { run, share: 0.8 } })[0].title).toBe('Déjà courue à 80 %')
  })
})

describe('ce que dit l’app', () => {
  it('où es-tu, hors ligne, plus de place : un seul, dans cet ordre', () => {
    const list = appMessages({ notice: { list: 'storage' }, geo: 'denied', offline: true })
    expect(list.map((m) => m.key)).toEqual(['storage', 'geo', 'offline'])
    expect(appMessages({})).toEqual([])
  })

  it('un refus de position renvoie aux Réglages, un signal perdu non', () => {
    expect(appMessages({ geo: 'denied' })[0].sub).toMatch(/Réglages/)
    expect(appMessages({ geo: 'error' })[0].sub).toBe('position introuvable')
  })

  it('hors ligne, dit si les rues d’ici sont là', () => {
    expect(appMessages({ offline: true, streets: true })[0].sub).toBe('les rues d’ici sont déjà là')
    expect(appMessages({ offline: true, streets: false })[0].sub).toBe('les rues d’ici ne sont pas toutes là')
  })
})

describe('à l’écran', () => {
  const list = [
    { key: 'a', icon: 'road', title: 'Rues incomplètes', sub: 'le bord n’est pas arrivé', action: 'Relancer', onAct: vi.fn() },
    { key: 'b', icon: 'moon', title: 'Nuit à 17:10', sub: 'prends une lampe', warn: true },
  ]

  it('un seul à la fois, l’autre à un toucher', () => {
    render(<Messages list={list} />)
    expect(screen.getByText('Rues incomplètes')).toBeTruthy()
    expect(screen.queryByText('Nuit à 17:10')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Relancer' }))
    expect(list[0].onAct).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Message suivant/ }))
    expect(screen.getByText('Nuit à 17:10')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Message suivant/ }))
    expect(screen.getByText('Rues incomplètes')).toBeTruthy()
  })

  it('seul, il ne se tourne pas, et une liste vide n’occupe rien', () => {
    const { container, rerender } = render(<Messages list={list.slice(1)} />)
    expect(screen.queryByRole('button')).toBeNull()
    rerender(<Messages list={[]} />)
    expect(container.innerHTML).toBe('')
  })
})
