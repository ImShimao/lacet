/** @vitest-environment jsdom */
/**
 * Hors de l'app, la position vient du navigateur : le module GPS de l'iPhone
 * n'existe pas dans Safari, et le bouton « ma position » ne faisait rien.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { simulatePosition, watchPosition } from './position'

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

describe('la sortie simulée', () => {
  afterEach(() => vi.useRealTimers())

  it('avance le long du tracé à la vitesse dite, cap compris, et s’arrête au bout', () => {
    vi.useFakeTimers()
    // Deux segments de ~111 m : vers le nord, puis vers l'est (à l'équateur).
    const line = [[0, 0], [0, 0.001], [0.001, 0.001]]
    const fixes = []
    const stop = simulatePosition(line, (p) => fixes.push(p.coords), { speed: 50 })
    vi.advanceTimersByTime(5000)
    stop()
    vi.advanceTimersByTime(5000)
    expect(fixes).toHaveLength(6)
    expect(fixes[0]).toMatchObject({ longitude: 0, latitude: 0, heading: 0, accuracy: 5 })
    expect(fixes[1].latitude).toBeCloseTo(50 / 111320, 7)
    expect(fixes[3].heading).toBeCloseTo(90, 0)
    // Au-delà du bout, la position reste à l'arrivée.
    expect(fixes[5]).toMatchObject({ longitude: 0.001, latitude: 0.001 })
  })
})
