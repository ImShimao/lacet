/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULTS } from './FiltersSheet.jsx'
import Home from './Home.jsx'
import MiloSheet from './MiloSheet.jsx'
import { setLang } from './i18n'

/**
 * On écrit sa séance, Milo dit ce qu'il a compris et la dessine, dans la langue de
 * l'app. Il ne laisse chercher un chemin que lorsqu'il ne manque plus rien.
 */
afterEach(() => {
  cleanup()
  setLang('fr')
})

const open = (props = {}) => {
  const seen = { find: vi.fn(), keep: vi.fn(), close: vi.fn() }
  const view = render(<MiloSheet easy={390} kept={[]} onFind={seen.find} onKeep={seen.keep} onClose={seen.close} {...props} />)
  const write = (value) => fireEvent.change(screen.getByLabelText('Ta séance'), { target: { value } })
  return { ...seen, write, view }
}
const go = () => screen.queryByRole('button', { name: 'Trouver où' })

describe('écrire sa séance', () => {
  it('la comprend, dit son temps et la cherche', () => {
    const { find, write } = open()
    write('8 fois 1 min vite, 1 min doucement')
    expect(screen.getByText('Compris !')).toBeTruthy()
    expect(screen.getByText(/Environ 35.min en tout/)).toBeTruthy()
    // Ce qu'il a retenu de la pause se relit aussi : c'est elle qu'on oublie d'écrire.
    expect(screen.getByText('1 min doucement')).toBeTruthy()
    fireEvent.click(go())
    expect(find.mock.calls[0][0]).toMatchObject({ kind: 'fast', n: 8, text: '8 fois 1 min vite, 1 min doucement', name: '8 × 1 min' })
  })

  it('demande ce qui manque, une question à la fois, et ne cherche rien avant', () => {
    const { find, write } = open()
    write('25’+ ETA/G+ 15’-10’-5’+ 5 côtes')
    expect(screen.getByText('5 côtes : combien de temps ?')).toBeTruthy()
    expect(screen.getByText('ETA/G+')).toBeTruthy()
    expect(go()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '45 s' }))
    expect(screen.getByText('Entre deux : combien de temps doucement ?')).toBeTruthy()
    expect(go()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '1 min 30' }))
    fireEvent.click(go())
    const w = find.mock.calls[0][0]
    expect(w.answers).toEqual({ effort: { s: 45 }, rest: { s: 90 } })
    expect(w.parts).toHaveLength(15)
  })

  it('oublie les réponses avec le texte, même effacé à la main', () => {
    const { write } = open()
    write('5 côtes')
    fireEvent.click(screen.getByRole('button', { name: '45 s' }))
    write('')
    write('10 accélérations')
    expect(screen.getByText('10 accélérations : combien de temps ?')).toBeTruthy()
  })

  it('la touche « rechercher » du clavier ne passe pas outre une question', () => {
    const { find, write } = open()
    write('5 x 2000 m')
    fireEvent.submit(screen.getByLabelText('Ta séance').closest('form'))
    expect(find).not.toHaveBeenCalled()
  })

  it('avant d’écrire, montre trois exemples qui se touchent', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: /8 côtes de 45 s/ }))
    expect(screen.getByText('Compris !')).toBeTruthy()
  })

  it('une boucle, ou rien de clair : il le dit, sans rien inventer', () => {
    const { write } = open()
    write('10 km plat')
    expect(screen.getByText(/une boucle/)).toBeTruthy()
    write('bonjour')
    expect(screen.getByText(/Combien de fois/)).toBeTruthy()
    expect(go()).toBeNull()
  })

  it('rouverte, retrouve la phrase et les réponses', () => {
    open({ workout: { kind: 'fast', n: 5, fast: { m: 2000 }, slow: { s: 90 }, text: '5 x 2000 m', answers: { rest: { s: 90 } }, name: '5 × 2000 m' } })
    expect(screen.getByLabelText('Ta séance').value).toBe('5 x 2000 m')
    expect(go()).toBeTruthy()
  })

  it('parle la langue de l’app, et lit ce qu’on y écrit', () => {
    setLang('de')
    const seen = { find: vi.fn() }
    render(<MiloSheet easy={390} kept={[]} onFind={seen.find} onKeep={() => {}} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /8 mal 45 s bergauf/ }))
    expect(screen.getByText('Verstanden!')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Dein Training'), { target: { value: '6 mal 3 Minuten schnell, 90 Sekunden Trabpause' } })
    expect(screen.getByText('1 min 30 locker')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ort finden' }))
    expect(seen.find.mock.calls[0][0]).toMatchObject({ kind: 'fast', n: 6, fast: { s: 180 }, slow: { s: 90 } })
  })

  it('se garde d’un cœur', () => {
    const { keep, write } = open()
    write('6 côtes de 45 s')
    fireEvent.click(screen.getByLabelText('Garder cette séance'))
    expect(keep.mock.calls[0][0]).toMatchObject({ kind: 'hill', n: 6, text: '6 côtes de 45 s' })
  })
})

describe('l’onglet Séance', () => {
  const home = (props) => {
    const onWorkout = vi.fn()
    render(<Home start={{ lat: 48, lon: 7 }} params={DEFAULTS} goal="workout" onGoal={vi.fn()} onWorkout={onWorkout} onFreeRun={vi.fn()} {...props} />)
    return onWorkout
  }
  const mine = { kind: 'fast', n: 5, fast: { m: 400 }, slow: { s: 60 }, text: '5 x 400 m, 1 min', name: '5 × 400 m' }

  it.each(['fr', 'en', 'nl'])('en %s, un seul champ : écrire sa séance', (lang) => {
    setLang(lang)
    const onWorkout = home()
    fireEvent.click(screen.getByRole('button', { name: { fr: /Écris ta séance/, en: /Write your workout/, nl: /Schrijf je training/ }[lang] }))
    expect(onWorkout).toHaveBeenCalledWith({ text: '' })
  })

  it('dessous, trois exemples s’ouvrent déjà écrits', () => {
    const onWorkout = home()
    fireEvent.click(screen.getByRole('button', { name: '5 fois 400 m' }))
    expect(onWorkout).toHaveBeenCalledWith({ text: '5 fois 400 m vite, 1 min 30 doucement' })
    expect(screen.getByRole('button', { name: 'Courir, marcher' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'En côte' })).toBeTruthy()
  })

  it('la dernière écrite se rouvre d’un toucher, une seule fois si elle est gardée', () => {
    const onWorkout = home({ workouts: { last: { mine }, kept: [] } })
    fireEvent.click(screen.getByRole('button', { name: /5 × 400 m/ }))
    expect(onWorkout).toHaveBeenCalledWith(mine)
    cleanup()
    home({ workouts: { last: { mine }, kept: [mine] } })
    expect(screen.getAllByRole('button', { name: /5 × 400 m/ })).toHaveLength(1)
  })

  it('une séance gardée avant Milo est toujours là', () => {
    const old = { kind: 'hill', n: 5, fast: { s: 90 } }
    const onWorkout = home({ workouts: { last: {}, kept: [old] } })
    fireEvent.click(screen.getByRole('button', { name: '5 × 1 min 30 · En côte' }))
    expect(onWorkout).toHaveBeenCalledWith(old)
  })

  it('n’existe pas à vélo', () => {
    home({ params: { ...DEFAULTS, sport: 'bike' }, goal: 'loop' })
    expect(screen.queryByText('Séance')).toBe(null)
  })
})
