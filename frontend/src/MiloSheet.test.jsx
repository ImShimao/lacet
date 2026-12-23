/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULTS } from './FiltersSheet.jsx'
import Home from './Home.jsx'
import MiloSheet from './MiloSheet.jsx'

/**
 * « La mienne » : on écrit sa séance, Milo dit ce qu'il a compris et la dessine.
 * Il ne laisse chercher un chemin que lorsqu'il ne manque plus rien.
 */
afterEach(cleanup)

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
    expect(screen.getByText(/35 min/)).toBeTruthy()
    fireEvent.click(go())
    expect(find.mock.calls[0][0]).toMatchObject({ kind: 'fast', n: 8, text: '8 fois 1 min vite, 1 min doucement', name: '8 × 1 min' })
  })

  it('demande ce qui manque, une question à la fois, et ne cherche rien avant', () => {
    const { find, write } = open()
    write('25’+ ETA/G+ 15’-10’-5’+ 5 côtes')
    expect(screen.getByText('combien de temps ?')).toBeTruthy()
    expect(screen.getByText(/« ETA\/G\+ »/)).toBeTruthy()
    expect(go()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '45 s' }))
    expect(screen.getByText('combien de temps doucement ?')).toBeTruthy()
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
    expect(screen.getByText('combien de temps ?')).toBeTruthy()
  })

  it('la touche « rechercher » du clavier ne passe pas outre une question', () => {
    const { find, write } = open()
    write('5 x 2000 m')
    fireEvent.submit(screen.getByLabelText('Ta séance').closest('form'))
    expect(find).not.toHaveBeenCalled()
  })

  it('avant d’écrire, montre trois exemples qui se touchent', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: /6 côtes de 45 s/ }))
    expect(screen.getByText('Compris !')).toBeTruthy()
  })

  it('une boucle, ou rien de clair : il le dit, sans rien inventer', () => {
    const { write } = open()
    write('10 km plat')
    expect(screen.getByText(/une boucle/)).toBeTruthy()
    write('bonjour')
    expect(screen.getByText(/combien de fois/)).toBeTruthy()
    expect(go()).toBeNull()
  })

  it('rouverte, retrouve la phrase et les réponses', () => {
    open({ workout: { kind: 'fast', n: 5, fast: { m: 2000 }, slow: { s: 90 }, text: '5 x 2000 m', answers: { rest: { s: 90 } }, name: '5 × 2000 m' } })
    expect(screen.getByLabelText('Ta séance').value).toBe('5 x 2000 m')
    expect(go()).toBeTruthy()
  })

  it('se garde d’un cœur', () => {
    const { keep, write } = open()
    write('6 côtes de 45 s')
    fireEvent.click(screen.getByLabelText('Garder cette séance'))
    expect(keep.mock.calls[0][0]).toMatchObject({ kind: 'hill', n: 6, text: '6 côtes de 45 s' })
  })
})

describe('la carte de l’accueil', () => {
  const home = (props) => render(<Home start={{ lat: 48, lon: 7 }} params={DEFAULTS} goal="workout" onGoal={vi.fn()} onWorkout={vi.fn()} onFreeRun={vi.fn()} {...props} />)

  it('« La mienne » ouvre Milo', () => {
    const onWorkout = vi.fn()
    home({ onWorkout })
    fireEvent.click(screen.getByRole('button', { name: /La mienne/ }))
    // Une phrase, même vide : c'est ce qui la distingue d'une séance réglée à la main.
    expect(onWorkout).toHaveBeenCalledWith({ text: '' })
  })

  it('porte le nom de la dernière écrite', () => {
    home({ workouts: { last: { mine: { kind: 'fast', n: 5, fast: { m: 400 }, slow: { s: 60 }, text: 'x', name: '5 × 400 m' } }, kept: [] } })
    expect(screen.getByText('5 × 400 m')).toBeTruthy()
  })
})
