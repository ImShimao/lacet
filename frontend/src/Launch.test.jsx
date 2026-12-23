/** @vitest-environment jsdom */
/**
 * L'ouverture : une seconde environ, un toucher la passe, et sa phrase ne
 * promet pas la sécurité — l'app l'estime, elle ne peut pas la promettre.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import Launch from './Launch.jsx'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('laisse la place en moins de deux secondes', () => {
  const { container } = render(<Launch />)
  // Par étapes : chaque minuterie part une fois la précédente rendue.
  act(() => vi.advanceTimersByTime(50))
  act(() => vi.advanceTimersByTime(900))
  expect(container.querySelector('.launch--in')).toBeTruthy()
  act(() => vi.advanceTimersByTime(300))
  act(() => vi.advanceTimersByTime(400))
  expect(container.querySelector('.launch')).toBeNull()
})

it('se passe d’un toucher', () => {
  const { container } = render(<Launch />)
  fireEvent.pointerDown(container.querySelector('.launch'))
  act(() => vi.advanceTimersByTime(500))
  expect(container.querySelector('.launch')).toBeNull()
})

it('dit ce que fait l’app, sans promettre la sécurité', () => {
  render(<Launch />)
  expect(screen.getByText('Des boucles qui reviennent à ta porte')).toBeTruthy()
  expect(screen.queryByText(/sûre/)).toBeNull()
})
