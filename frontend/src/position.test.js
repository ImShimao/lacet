/** @vitest-environment jsdom */
/**
 * Hors de l'app, la position vient du navigateur : le module GPS de l'iPhone
 * n'existe pas dans Safari, et le bouton « ma position » ne faisait rien.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { watchPosition } from './position'

describe('la position hors de l’app', () => {
  afterEach(() => delete navigator.geolocation)

  it('suit la position du navigateur, et l’arrête', () => {
    let fix
    const geolocation = { watchPosition: vi.fn((ok) => ((fix = ok), 7)), clearWatch: vi.fn() }
    Object.defineProperty(navigator, 'geolocation', { value: geolocation, configurable: true })
    const onFix = vi.fn()
    const stop = watchPosition(onFix, vi.fn())
    fix({ coords: { latitude: 47.9, longitude: 7.2, accuracy: 12 } })
    expect(onFix).toHaveBeenCalledWith({ coords: { latitude: 47.9, longitude: 7.2, accuracy: 12 } })
    stop()
    expect(geolocation.clearWatch).toHaveBeenCalledWith(7)
  })

  it('dit un refus comme un refus, pour ne pas proposer de réessayer', () => {
    const geolocation = { watchPosition: vi.fn((ok, ko) => (ko({ code: 1 }), 1)), clearWatch: vi.fn() }
    Object.defineProperty(navigator, 'geolocation', { value: geolocation, configurable: true })
    const onError = vi.fn()
    watchPosition(vi.fn(), onError)
    expect(onError.mock.calls[0][0].denied).toBe(true)
  })
})
