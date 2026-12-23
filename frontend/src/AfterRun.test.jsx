/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import AfterRun from './AfterRun.jsx'
import { activeReports } from './reports'

/** Une question à la fois, une réponse d'un doigt, et le droit de se tromper. */
const line = [[7.2, 47.9], [7.21, 47.9]]
const walk = { kind: 'walk', name: 'Route de Colmar', length_m: 400, line, mid: [7.205, 47.9] }
const avoid = { kind: 'avoid', name: 'D 430', length_m: 800, line, mid: [7.205, 47.9] }
const tap = (name) => fireEvent.click(screen.getByRole('button', { name }))

describe('les questions du retour, à l’écran', () => {
  beforeEach(() => localStorage.clear())
  afterEach(cleanup)

  it('« Non » note l’absence de trottoir sur toute la rue', () => {
    render(<AfterRun questions={[walk]} />)
    expect(screen.getByText('Y avait-il un trottoir ?')).toBeInTheDocument()
    expect(screen.getByText(/Route de Colmar/)).toBeInTheDocument()
    tap('Non')
    expect(activeReports()[0]).toMatchObject({ kind: 'nowalk', name: 'Route de Colmar', line })
    expect(screen.getByText('Noté')).toBeInTheDocument()
  })

  it('« Oui » confirme le trottoir, et « Annuler » reprend la question', () => {
    render(<AfterRun questions={[walk]} />)
    tap('Oui')
    expect(activeReports()[0].kind).toBe('walk')
    tap('Annuler')
    expect(activeReports()).toHaveLength(0)
    expect(screen.getByText('Y avait-il un trottoir ?')).toBeInTheDocument()
  })

  it('« Je ne sais pas » passe à la suite sans rien noter', () => {
    render(<AfterRun questions={[walk, avoid]} />)
    tap('Je ne sais pas')
    expect(activeReports()).toHaveLength(0)
    expect(screen.getByText('Éviter cette rue la prochaine fois ?')).toBeInTheDocument()
    tap('Oui')
    expect(activeReports()[0].kind).toBe('avoid')
  })

  it('« Non » à une rue à éviter ne note rien, et la carte s’en va', () => {
    const { container } = render(<AfterRun questions={[avoid]} />)
    tap('Non')
    expect(activeReports()).toHaveLength(0)
    expect(container.innerHTML).toBe('')
  })
})
