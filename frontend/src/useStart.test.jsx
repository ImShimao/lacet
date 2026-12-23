/** @vitest-environment jsdom */
/**
 * La position se demande au bon moment : au toucher, la première fois ; d'office
 * ensuite, pour qui part de là où il est. Qui a choisi une adresse ne voit pas
 * la question arriver toute seule.
 */
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./api', () => ({ describePlace: async () => null }))
const recents = vi.hoisted(() => ({ list: [] }))
vi.mock('./storage', async (original) => ({ ...(await original()), recentPlaces: () => recents.list }))

import { load } from './storage'
import useStart from './useStart'

const geoOf = (extra = {}) => ({ status: 'idle', position: null, at: null, following: false, locate: vi.fn(), setFollowing: vi.fn(), ...extra })

describe('useStart', () => {
  beforeEach(() => {
    localStorage.clear()
    recents.list = []
  })
  afterEach(cleanup)

  it('demande la position au lancement à qui l’a déjà donnée', () => {
    const geo = geoOf()
    renderHook(() => useStart(geo, { onMoved: () => {} }))
    expect(geo.locate).toHaveBeenCalledTimes(1)
  })

  it('ne demande rien quand il ne faut pas, et reprend le dernier départ', () => {
    recents.list = [{ lat: 45.9, lon: 6.1, label: 'Annecy' }]
    const geo = geoOf()
    const { result } = renderHook(() => useStart(geo, { onMoved: () => {}, ask: false }))
    expect(geo.locate).not.toHaveBeenCalled()
    expect(result.current.startLabel).toBe('Annecy')
  })

  it('sans dernier départ, n’en invente pas', () => {
    const { result, rerender } = renderHook(({ geo }) => useStart(geo, { onMoved: () => {}, ask: false }), { initialProps: { geo: geoOf() } })
    rerender({ geo: geoOf({ status: 'denied' }) })
    expect(result.current.start).toBeNull()
  })

  it('« Ma position » la demande, et s’en souvient pour les fois suivantes', () => {
    const geo = geoOf()
    const { result } = renderHook(() => useStart(geo, { onMoved: () => {}, ask: false }))
    act(() => result.current.startFromHere())
    expect(geo.locate).toHaveBeenCalledTimes(1)
    expect(load().locate).toBe(true)
  })

  it('un départ choisi répond à « Où es-tu ? », celui de repli non', async () => {
    recents.list = [{ lat: 45.9, lon: 6.1, label: 'Annecy' }]
    const { result } = renderHook(() => useStart(geoOf({ status: 'error' }), { onMoved: () => {} }))
    expect(result.current.startLabel).toBe('Annecy')
    expect(result.current.chosen).toBe(false)
    await act(() => result.current.applyStart({ lat: 45.8, lon: 6.2 }, 'Sévrier', true))
    expect(result.current.chosen).toBe(true)
    act(() => result.current.startFromHere())
    expect(result.current.chosen).toBe(false)
  })
})
