import { afterEach, describe, expect, it } from 'vitest'
import { setLang } from './i18n'
import { friezeOf, friezeOfRoute, inMetres, isKept, keptWorkouts, step, toggleKept, warmMetres, workoutAsk, workoutLine, workoutName, workoutOf } from './workouts'

/** Les réglages d'une séance : ce qu'on monte et baisse, son nom, et son dessin. */
const eight = workoutOf('fast')

describe('les réglages d’une séance', () => {
  it('propose de quoi partir sans rien régler', () => {
    expect(workoutOf('fast')).toEqual({ kind: 'fast', n: 8, fast: { s: 60 }, slow: { s: 60 } })
    expect(workoutOf('walk')).toEqual({ kind: 'walk', n: 8, fast: { s: 60 }, slow: { s: 90 } })
    expect(workoutOf('hill')).toEqual({ kind: 'hill', n: 8, fast: { s: 45 } })
  })

  it('reprend les derniers réglages, sauf s’ils sont abîmés', () => {
    expect(workoutOf('fast', { fast: { n: 5, fast: { m: 1000 }, slow: { s: 120 } } })).toEqual({ kind: 'fast', n: 5, fast: { m: 1000 }, slow: { s: 120 } })
    expect(workoutOf('fast', { fast: { n: 'x', fast: {} } })).toEqual(eight)
  })

  it('monte et baisse par crans qui se courent, et s’arrête aux bouts', () => {
    expect(step({ s: 60 }, 1)).toEqual({ s: 75 })
    expect(step({ s: 60 }, -1)).toEqual({ s: 45 })
    expect(step({ m: 400 }, 1)).toEqual({ m: 500 })
    expect(step({ s: 15 }, -1)).toEqual({ s: 15 })
    // Une valeur écrite à la main tombe entre deux crans.
    expect(step({ s: 100 }, 1)).toEqual({ s: 120 })
  })

  it('passe des minutes aux mètres en gardant à peu près le même effort', () => {
    // Une minute à l'allure vive de qui court à 6:30 : 190 mètres.
    expect(inMetres(eight, 390, true).fast).toEqual({ m: 200 })
    expect(inMetres({ ...eight, fast: { m: 1000 } }, 390, false).fast).toEqual({ s: 300 })
    expect(inMetres(eight, 390, true).slow).toEqual({ s: 60 })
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
