/** @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lockScreenState } from './lockScreen'
import { save } from './storage'
import useLiveActivity from './useLiveActivity'

/**
 * La sortie hors de l'app : elle s'affiche avec ou sans parcours, le bouton
 * Pause revient jusqu'à la course, et rien ne reste affiché après.
 */
const native = vi.hoisted(() => ({
  startLiveActivity: vi.fn(async () => ({ started: true })),
  updateLiveActivity: vi.fn(),
  endLiveActivity: vi.fn(),
  forget: vi.fn(),
  press: null,
}))
vi.mock('./native', () => ({ ...native, onPauseButton: (handler) => ((native.press = handler), native.forget) }))
vi.mock('./platform', () => ({ isNative: () => true, isAndroid: () => false }))

const state = (travelled, over = {}) => lockScreenState({ route: null, travelled, elapsedS: travelled / 3, fromStart: 0, startedAt: 0, now: 0, ...over })
const settle = () => act(async () => { await vi.dynamicImportSettled() })
const start = (onPause = vi.fn()) => renderHook(() => useLiveActivity(null, { build: () => state(0), onPause }))

beforeEach(() => localStorage.clear())
afterEach(() => vi.clearAllMocks())

describe('useLiveActivity', () => {
  it('s’affiche aussi en course libre, avec les mots de la langue', async () => {
    start()
    await settle()
    expect(native.startLiveActivity).toHaveBeenCalledWith(expect.objectContaining({ tone: 'none', km: '0,00', words: expect.objectContaining({ stopped: 'Suivi arrêté' }) }))
  })

  it('ne s’affiche pas quand le réglage est coupé', async () => {
    save({ lockScreen: false })
    start()
    await settle()
    expect(native.startLiveActivity).not.toHaveBeenCalled()
  })

  it('rend Pause et Reprendre à la course, et se tait une fois finie', async () => {
    const onPause = vi.fn()
    const { unmount } = start(onPause)
    await settle()
    native.press(true)
    expect(onPause).toHaveBeenCalledWith(true)
    unmount()
    expect(native.forget).toHaveBeenCalled()
  })

  it('n’envoie que ce qui a changé, puis laisse le bilan en partant', async () => {
    const { result, unmount } = start()
    await settle()
    act(() => result.current.refresh(() => state(0), 0))
    await settle()
    expect(native.updateLiveActivity).not.toHaveBeenCalled()
    act(() => result.current.refresh(() => state(400), 0))
    await settle()
    expect(native.updateLiveActivity).toHaveBeenCalledWith(expect.objectContaining({ km: '0,40' }))
    act(() => result.current.conclude({ done: true }))
    unmount()
    await settle()
    expect(native.endLiveActivity).toHaveBeenCalledWith({ done: true })
  })
})
