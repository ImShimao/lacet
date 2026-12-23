/** @vitest-environment jsdom */
/**
 * La sortie coupée : ce qu'on avait couru, bien en vue. La reprendre, la garder,
 * ou l'oublier — jamais d'un seul toucher : une sortie ne se refait pas.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import ResumePanel, { ago } from './ResumePanel.jsx'

afterEach(cleanup)
const NOW = Date.parse('2026-12-23T10:00:00Z')
const pending = { covered: 6200, elapsed: 2580, at: NOW - 25 * 60_000, route: { distance_m: 15100 } }

it('dit où l’on en était, et reprend ou enregistre', () => {
  const onResume = vi.fn()
  const onKeep = vi.fn()
  const { container } = render(<ResumePanel pending={pending} now={NOW} onResume={onResume} onKeep={onKeep} />)
  expect(screen.getByRole('heading').textContent).toBe('Ta sortie s’est arrêtée')
  expect(container.textContent).toMatch(/il y a 25 min/)
  expect(container.textContent).toMatch(/6,2.*sur 15,1.*43/)
  fireEvent.click(screen.getByRole('button', { name: 'Reprendre' }))
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
  expect(onResume).toHaveBeenCalled()
  expect(onKeep).toHaveBeenCalled()
})

it('demande avant d’oublier', () => {
  const onDrop = vi.fn()
  render(<ResumePanel pending={pending} now={NOW} onDrop={onDrop} />)
  fireEvent.click(screen.getByRole('button', { name: 'Oublier cette sortie' }))
  expect(onDrop).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Oublier' }))
  expect(onDrop).toHaveBeenCalled()
})

it('une course libre n’a ni « sur », ni avancée', () => {
  const { container } = render(<ResumePanel pending={{ ...pending, route: null }} now={NOW} />)
  expect(container.textContent).not.toMatch(/sur/)
  expect(container.querySelector('.resume__bar')).toBeNull()
})

it('une sortie d’une heure et plus se lit en heures', () => {
  const { container } = render(<ResumePanel pending={{ ...pending, elapsed: 5280 }} now={NOW} />)
  expect(container.textContent).toMatch(/1 h 28/)
})

it('« à l’instant », « il y a 3 h »', () => {
  expect(ago(20_000)).toBe("à l'instant")
  expect(ago(3 * 3_600_000)).toBe('il y a 3 h')
})
