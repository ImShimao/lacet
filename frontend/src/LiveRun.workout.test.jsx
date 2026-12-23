/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { workoutPaces, workoutParts } from './engine/workoutParts'
import { bearing, buildTrack, pointAt } from './routeTracker'

/**
 * Une séance entière, courue en n'écoutant que la voix.
 *
 * Le coureur va au bon chemin en suivant le tracé, puis fait ce qu'on lui dit :
 * vite, doucement, demi-tour. Le guidage ordinaire, qui verrait là quelqu'un qui
 * revient sur ses pas, doit se taire jusqu'au retour, et reprendre alors.
 */
let fixes = null
vi.mock('./position', () => ({ watchPosition: (ok) => ((fixes = ok), () => (fixes = null)) }))
const said = vi.hoisted(() => [])
vi.mock('./voice', async (original) => ({ ...(await original()), speak: vi.fn((text) => said.push(text)), stop: vi.fn(), setEnabled: vi.fn() }))
vi.mock('./platform', () => ({ isNative: () => false }))
vi.mock('./engine/client', () => ({ detourOnDevice: vi.fn(async () => null) }))
vi.mock('./runState', () => ({ saveRun: vi.fn(), clearRun: vi.fn() }))

const LiveRun = (await import('./LiveRun.jsx')).default
const { saveRun } = await import('./runState')

const K = 111_195 * Math.cos((47.9 * Math.PI) / 180)
const at = (x, y) => [7.2 + x / K, 47.9 + y / 111_195]
const line = (...corners) =>
  corners.slice(1).reduce(
    (out, [x, y], i) => {
      const [a, b] = corners[i]
      const n = Math.max(1, Math.round(Math.hypot(x - a, y - b) / 20))
      for (let k = 1; k <= n; k += 1) out.push(at(a + ((x - a) * k) / n, b + ((y - b) * k) / n))
      return out
    },
    [at(...corners[0])],
  )
// Six cents mètres d'aller, quatre cents de bon chemin, et retour par une autre rue.
const geometry = line([0, 0], [600, 0], [1000, 0], [600, 0], [600, 200], [0, 200], [0, 0])
const track = buildTrack(geometry)
const parts = workoutParts({ kind: 'fast', n: 4, fast: { s: 60 }, slow: { s: 60 } })
const route = {
  id: 'seance',
  name: 'Voie verte',
  distance_m: 3600,
  duration_s: 1300,
  geometry,
  instructions: [
    { dist_m: 0, turn: 'start', text: 'Pars vers l’est.' },
    { dist_m: 1000, turn: 'uturn', text: 'Fais demi-tour.' },
    { dist_m: 1400, turn: 'right', text: 'Tourne à droite dans la rue du Lac.', road: 'Rue du Lac' },
    { dist_m: 2400, turn: 'finish', text: 'Te voilà au départ.' },
  ],
  crossings: [],
  segments: [],
  elevation_profile: null,
  workout: { kind: 'fast', parts, paces: workoutPaces('fast', 390), count: 4, quiet: 4, turns: 3, far: false, from_m: 600, to_m: 1000, end_m: 1000, path_m: 2400, warm_s: 240, home_s: 400 },
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  localStorage.clear()
  said.length = 0
  saveRun.mockClear()
})

async function courir({ until = () => false, resuming = null, x = 0, onStop = vi.fn() } = {}) {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: new Date('2026-06-15T10:00:00') })
  render(<LiveRun route={route} request={null} sport="run" stage={null} speaking resuming={resuming} onPosition={() => {}} onStop={onStop} />)
  let [place, dir, heard, home] = [x, 1, 0, null]
  let point = pointAt(track, place)
  for (let s = 0; s < 1800 && !onStop.mock.calls.length && !until(); s += 1) {
    for (; heard < said.length; heard += 1) {
      if (/Demi-tour\.(?! Redescends)/.test(said[heard])) dir = -dir
      // Le retour part du chemin : le tracé y repasse, de l'autre côté du bout.
      if (said[heard].startsWith('C’est fini')) home = 2000 - place
    }
    if (home !== null) place = home += 2.8
    else place += dir * 2.8
    const next = pointAt(track, Math.min(place, track.total))
    const heading = bearing(point, next)
    point = next
    await act(async () => {
      vi.advanceTimersByTime(1000)
      fixes?.({ coords: { longitude: point[0], latitude: point[1], accuracy: 5, altitude: null, speed: 2.8, heading }, timestamp: Date.now() })
      await Promise.resolve()
    })
  }
  return { onStop, place }
}

describe('une séance, écoutée du départ à l’arrivée', () => {
  it('dit quand changer, puis ramène à la porte', async () => {
    const { onStop } = await courir()
    expect(said.filter((x) => x.startsWith('Vite, 1 minute'))).toHaveLength(4)
    expect(said.filter((x) => x.startsWith('Doucement, 1 minute'))).toHaveLength(3)
    expect(said.join('\n')).not.toMatch(/reviens sur tes pas|écarté|contresens|Mi-parcours|Fais demi-tour/)
    // Le guidage reprend au retour : le virage, puis l'arrivée.
    const fini = said.findIndex((x) => x.startsWith('C’est fini'))
    // Un kilomètre dit pendant la séance durerait plus que ce qu'on court.
    const debut = said.findIndex((x) => x.startsWith('Vite, 1 minute'))
    expect(said.slice(debut, fini).join('\n')).not.toMatch(/ilomètre/)
    expect(said.slice(fini).some((x) => /tourne à droite/i.test(x))).toBe(true)
    expect(onStop).toHaveBeenCalledTimes(1)
    expect(onStop.mock.calls[0][0]).toMatchObject({ arrived: true, rerouted: false })
  }, 30_000)

  it('montre ce qu’il faut faire, combien de temps, et combien de fois encore', async () => {
    await courir({ until: () => said.filter((x) => x.startsWith('Vite, 1 minute')).length === 2 })
    const banner = document.querySelector('.runbar__drill')
    expect(banner).toHaveAttribute('data-tone', 'fast')
    expect(banner.textContent).toMatch(/^Vite2 sur 4/)
    expect(screen.getByText('2 fois')).toBeInTheDocument()
    expect(document.querySelector('.frieze[data-live]')).not.toBeNull()
  }, 30_000)

  it('reprend au même endroit après une coupure', async () => {
    const { place } = await courir({ until: () => said.filter((x) => x.startsWith('Vite, 1 minute')).length === 3 })
    const saved = JSON.parse(JSON.stringify(saveRun.mock.calls.at(-1)[0]))
    expect(saved.drill.phase).toBe('work')
    cleanup()
    vi.useRealTimers()
    said.length = 0
    const { onStop } = await courir({ resuming: { ...saved, trail: saved.trail }, x: place })
    expect(said.filter((x) => x.startsWith('Vite, 1 minute')).length).toBeLessThanOrEqual(2)
    expect(said.some((x) => x.startsWith('C’est fini'))).toBe(true)
    expect(onStop).toHaveBeenCalledTimes(1)
  }, 30_000)

  // « Pas fini ? Reprendre », devant sa porte : la séance est faite, elle ne recommence pas.
  it('ne recommence pas quand on repart après l’arrivée', async () => {
    let seconds = 0
    await courir({ resuming: { covered: 3600, elapsed: 1300, over: 'arrived', trail: [], splits: [] }, until: () => (seconds += 1) > 300 })
    expect(said.join('\n')).not.toMatch(/séance|Vite|Doucement/)
    expect(document.querySelector('.runbar__drill')).toBeNull()
  }, 30_000)
})
