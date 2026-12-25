import { afterEach, describe, expect, it } from 'vitest'
import { setLang } from './i18n'
import { friezeOf, friezeOfRoute, isKept, keptWorkouts, toggleKept, warmMetres, workoutAsk, workoutLine, workoutName, workoutOf } from './workouts'

/** Une séance : de quoi partir, son nom, et son dessin. */
const eight = workoutOf('fast')

describe('les trois séances toutes faites', () => {
  it('propose de quoi partir sans rien régler', () => {
    expect(workoutOf('fast')).toEqual({ kind: 'fast', n: 8, fast: { s: 60 }, slow: { s: 60 } })
    expect(workoutOf('walk')).toEqual({ kind: 'walk', n: 8, fast: { s: 60 }, slow: { s: 90 } })
    expect(workoutOf('hill')).toEqual({ kind: 'hill', n: 8, fast: { s: 45 } })
  })
})

describe('le nom d’une séance', () => {
  afterEach(() => setLang('fr'))
  it('tient en trois mots', () => {
    expect(workoutName(eight)).toBe('8 × 1 min')
    expect(workoutName({ ...eight, n: 10, fast: { s: 30 } })).toBe('10 × 30 s')
    expect(workoutName({ ...eight, n: 6, fast: { m: 400 } })).toBe('6 × 400 m')
    expect(workoutName({ ...eight, n: 4, fast: { s: 90 } })).toBe('4 × 1 min 30')
    expect(workoutLine(eight)).toBe('8 × 1 min · Vite, doucement')
    expect(workoutLine({ ...eight, kind: 'hill', text: 'x', name: '5 × 45 s' })).toBe('5 × 45 s · En côte')
  })
})

describe('la demande et le dessin', () => {
  it('demande au moteur des parties, pas des réglages', () => {
    const ask = workoutAsk({ ...eight, n: 2 })
    expect(ask).toEqual({ kind: 'fast', parts: [{ fast: true, s: 60 }, { s: 60 }, { fast: true, s: 60 }] })
  })

  it('dessine l’échauffement, chaque partie, et le retour', () => {
    const bars = friezeOf({ ...eight, n: 2 }, 390)
    expect(bars.map((b) => b.tone)).toEqual(['calm', 'fast', 'slow', 'fast', 'calm'])
    expect(bars.slice(1, 4).map((b) => b.s)).toEqual([60, 60, 60])
    expect(friezeOf(workoutOf('walk'), 390)[2].tone).toBe('walk')
  })

  it('reprend les vrais temps d’aller et de retour une fois le chemin trouvé', () => {
    const { parts } = workoutAsk(eight)
    const bars = friezeOfRoute({ kind: 'fast', parts, paces: { easy: 390, fast: 316, slow: 511 }, warm_s: 500, home_s: 700 })
    expect([bars[0].s, bars.at(-1).s, bars.length]).toEqual([500, 700, 17])
  })
})

describe('les séances gardées', () => {
  it('le cœur garde, et le même cœur retire', () => {
    const one = toggleKept([], eight)
    expect(isKept(one, eight)).toBe(true)
    expect(isKept(one, { ...eight, n: 9 })).toBe(false)
    expect(toggleKept(one, eight)).toEqual([])
  })
})

describe('ce qu’on retrouve en rouvrant l’app', () => {
  it('les derniers réglages et les séances gardées, sans celles qui sont abîmées', () => {
    expect(keptWorkouts()).toEqual({ last: {}, kept: [] })
    const mine = { kind: 'hill', n: 5, fast: { s: 90 } }
    expect(keptWorkouts({ last: { fast: eight }, kept: [mine, { kind: 'saut', n: 3 }, { kind: 'fast', n: 4, fast: {} }, null] })).toEqual({ last: { fast: eight }, kept: [mine] })
  })
})

describe('jusqu’où l’on va s’échauffer', () => {
  it('dix minutes de course, cinq de marche pour qui débute', () => {
    expect(Math.round(warmMetres('fast', 390))).toBe(1538)
    expect(Math.round(warmMetres('walk', 390))).toBe(417)
    expect(Math.round(warmMetres(undefined, 390))).toBe(1538)
  })
})
