/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULTS } from './FiltersSheet.jsx'
import Home from './Home.jsx'
import WorkoutSheet from './WorkoutSheet.jsx'
import { workoutOf } from './workouts'

/** Choisir une séance sur l'accueil, la régler avec trois compteurs, et demander où la courir. */
afterEach(cleanup)

const open = (props = {}) => {
  const seen = { find: vi.fn(), keep: vi.fn(), close: vi.fn() }
  render(<WorkoutSheet workout={workoutOf('fast')} easy={390} kept={[]} onFind={seen.find} onKeep={seen.keep} onClose={seen.close} {...props} />)
  return seen
}

describe('régler une séance', () => {
  it('compte les fois, le vite et le doucement, et cherche ce qu’on a réglé', () => {
    const { find } = open()
    fireEvent.click(screen.getByLabelText('Moins, fois'))
    fireEvent.click(screen.getByLabelText('Plus, vite'))
    fireEvent.click(screen.getByLabelText('Moins, doucement'))
    fireEvent.click(screen.getByText('Trouver où'))
    expect(find).toHaveBeenCalledWith({ kind: 'fast', n: 7, fast: { s: 75 }, slow: { s: 45 } })
  })

  it('se règle aussi en mètres', () => {
    const { find } = open()
    fireEvent.click(screen.getByText('En mètres'))
    fireEvent.click(screen.getByLabelText('Plus, vite'))
    fireEvent.click(screen.getByText('Trouver où'))
    expect(find.mock.calls[0][0].fast).toEqual({ m: 300 })
  })

  it('annonce le temps en tout, aller et retour compris', () => {
    open()
    // Dix minutes pour chauffer, quinze de séance, dix pour rentrer.
    expect(screen.getByText('35 min')).toBeTruthy()
  })

  it('en côte, il n’y a que deux compteurs : on redescend ce qu’on a monté', () => {
    open({ workout: workoutOf('hill') })
    expect(screen.getAllByLabelText(/^Plus, /)).toHaveLength(2)
    expect(screen.queryByText('En mètres')).toBe(null)
  })

  it('le cœur garde la séance réglée', () => {
    const { keep } = open()
    fireEvent.click(screen.getByLabelText('Garder cette séance'))
    expect(keep).toHaveBeenCalledWith(workoutOf('fast'))
  })
})

describe('les séances sur l’accueil', () => {
  const home = (props = {}) => {
    const onWorkout = vi.fn()
    render(<Home start={{ lat: 47, lon: 7 }} params={DEFAULTS} goal="workout" onGoal={() => {}} onWorkout={onWorkout} onQuickParams={() => {}} onOpenFilters={() => {}} onSearch={() => {}} {...props} />)
    return onWorkout
  }

  it('montre les trois séances, avec le dernier réglage de chacune', () => {
    const onWorkout = home({ workouts: { last: { fast: { n: 6, fast: { m: 400 }, slow: { s: 90 } } }, kept: [] } })
    expect(screen.getByText('6 × 400 m')).toBeTruthy()
    fireEvent.click(screen.getByText('Vite, doucement'))
    expect(onWorkout).toHaveBeenCalledWith({ kind: 'fast', n: 6, fast: { m: 400 }, slow: { s: 90 } })
  })

  it('rouvre une séance gardée d’un toucher', () => {
    const mine = { kind: 'hill', n: 5, fast: { s: 90 } }
    const onWorkout = home({ workouts: { last: {}, kept: [mine] } })
    fireEvent.click(screen.getByText('5 × 1 min 30'))
    expect(onWorkout).toHaveBeenCalledWith(mine)
  })

  it('n’existe pas à vélo', () => {
    home({ params: { ...DEFAULTS, sport: 'bike' }, goal: 'loop' })
    expect(screen.queryByText('Séance')).toBe(null)
  })
})
