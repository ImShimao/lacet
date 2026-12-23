/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import RunBanner from './RunBanner.jsx'

/**
 * Le bandeau du haut, la seule chose qu'on regarde en courant : un seul message
 * à la fois, le plus urgent, en deux ou trois mots.
 */
afterEach(cleanup)

const step = (more = {}, inner = {}) => ({ remaining: 124, imminent: false, then: null, ...more, step: { turn: 'left', text: 'Tourne à gauche dans la rue du Lac.', road: 'Rue du Lac', caution: false, ...inner } })
const banner = (props = {}) => render(<RunBanner guided hasGuidance step={step()} {...props} />).container

describe('le bandeau de course', () => {
  it('dit la distance et la rue, pas la phrase de la voix', () => {
    const el = banner()
    expect(el.querySelector('.runbar__big').textContent).toBe('120 m')
    expect(screen.getByText('Rue du Lac')).toBeInTheDocument()
    expect(el.textContent).not.toMatch(/Tourne/)
  })

  it('garde la phrase entière quand la rue ne suffit pas', () => {
    banner({ step: step({}, { turn: 'right', text: 'Au rond-point, prends la 2e sortie sur la route de Thônes.', road: 'Route de Thônes' }) })
    expect(screen.getByText(/2e sortie/)).toBeInTheDocument()
    cleanup()
    banner({ step: step({}, { text: 'Tourne à gauche.', road: null }) })
    expect(screen.getByText('Tourne à gauche.')).toBeInTheDocument()
  })

  it('à deux pas du virage, dit « Maintenant » et jamais « 0 m »', () => {
    const el = banner({ step: step({ remaining: 3 }) })
    expect(el.querySelector('.runbar__big').textContent).toBe('Maintenant')
  })

  it('garde le virage d’après quand il suit de près', () => {
    banner({ step: step({ then: 'puis à droite à 40 m' }) })
    expect(screen.getByText('puis à droite à 40 m')).toBeInTheDocument()
  })

  it('ajoute la traversée sous le virage, sans le cacher', () => {
    const el = banner({ alert: { d: 61, protected: false } })
    expect(screen.getByText('Rue du Lac')).toBeInTheDocument()
    expect(el.querySelector('.runbar__row--warn').textContent).toBe('60 msans passage piéton')
    cleanup()
    const other = banner({ alert: { d: 61, protected: true } })
    expect(other.querySelector('.runbar__row--warn')).toBeNull()
    expect(screen.getByText('passage piéton')).toBeInTheDocument()
  })

  it('en pause, ne montre que la pause', () => {
    const el = banner({ paused: 'manual' })
    expect(screen.getByText('En pause')).toBeInTheDocument()
    expect(el.querySelector('.runbar__big')).toBeNull()
    cleanup()
    banner({ paused: 'auto' })
    expect(screen.getByText('Pause automatique')).toBeInTheDocument()
    expect(screen.getByText('ça repart avec toi')).toBeInTheDocument()
  })

  it('dit que le GPS cherche ou s’est perdu, même en course libre', () => {
    banner({ guided: false, step: null, waiting: true })
    expect(screen.getByText('je cherche ta position')).toBeInTheDocument()
    cleanup()
    banner({ lost: true })
    expect(screen.getByText('GPS perdu')).toBeInTheDocument()
    expect(screen.queryByText('Rue du Lac')).toBeNull()
  })

  it('hors parcours, compte les secondes et laisse recalculer tout de suite', () => {
    const onReroute = vi.fn()
    const el = banner({ offRoute: true, rerouteIn: 7, onReroute })
    expect(screen.getByText('Hors parcours')).toBeInTheDocument()
    expect(el.querySelector('.dial').textContent).toBe('7')
    fireEvent.click(screen.getByRole('button', { name: 'Recalculer' }))
    expect(onReroute).toHaveBeenCalled()
    cleanup()
    banner({ offRoute: true, rerouteIn: null })
    expect(screen.getByText('Reviens sur la ligne bleue')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('après un signalement, laisse l’annuler', () => {
    const onUndo = vi.fn()
    banner({ guided: false, step: null, noted: true, onUndo })
    expect(screen.getByText('Noté')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onUndo).toHaveBeenCalled()
  })

  it('en course libre, n’affiche rien quand il n’y a rien à dire', () => {
    expect(banner({ guided: false, step: null }).innerHTML).toBe('')
  })
})
