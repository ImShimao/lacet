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

  it('après un recalcul, montre la rue : la voix dit que c’est pour rejoindre le parcours', () => {
    banner({ step: step({}, { text: 'Tourne à gauche dans la rue du Lac pour rejoindre le parcours.' }) })
    expect(screen.getByText('Rue du Lac')).toBeInTheDocument()
    cleanup()
    banner({ step: step({}, { text: 'Tourne à gauche pour rejoindre le parcours.', road: null }) })
    expect(screen.getByText('Tourne à gauche pour rejoindre le parcours.')).toBeInTheDocument()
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

  it('annonce une route passante sous le virage, avec « Contourner »', () => {
    const onAvoid = vi.fn()
    const el = banner({ road: { metres: 240, length_m: 800 }, onAvoid })
    expect(screen.getByText('Rue du Lac')).toBeInTheDocument()
    expect(el.querySelector('.runbar__row--warn').textContent).toBe('sur 800 mContourner')
    fireEvent.click(screen.getByRole('button', { name: 'Contourner' }))
    expect(onAvoid).toHaveBeenCalled()
    cleanup()
    // Aucun chemin plus calme : pas de bouton qui ne mènerait à rien.
    const none = banner({ road: { metres: 240, length_m: 800 } })
    expect(none.querySelector('.runbar__row--warn').textContent).toBe('sur 800 mroute passante')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('une traversée proche passe devant la route qui suit', () => {
    const el = banner({ road: { metres: 240, length_m: 800 }, alert: { d: 61, protected: false } })
    expect(el.querySelector('.runbar__row--warn').textContent).toBe('60 msans passage piéton')
  })

  it('dit ce que le détour change à la distance', () => {
    const el = banner({ avoided: -183 })
    expect(el.querySelector('.runbar__row').textContent).toBe('Route évitée180 m de moins')
    cleanup()
    expect(banner({ avoided: 92 }).querySelector('.runbar__row').textContent).toBe('Route évitée90 m de plus')
    cleanup()
    expect(banner({ avoided: 12 }).querySelector('.runbar__row').textContent).toBe('Route évitéemême distance')
  })

  it('en pause, ne montre que la pause', () => {
    const el = banner({ paused: 'manual' })
    expect(screen.getByText('En pause')).toBeInTheDocument()
    expect(el.querySelector('.runbar__big')).toBeNull()
    cleanup()
    banner({ paused: 'auto' })
    expect(screen.getByText('Pause automatique')).toBeInTheDocument()
    expect(screen.getByText('ça repart avec toi')).toBeInTheDocument()
    cleanup()
    banner({ paused: 'end' })
    expect(screen.getByText('Tu as fini ?')).toBeInTheDocument()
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

  it('virage raté : « Demi-tour » en grand, et l’on peut continuer', () => {
    const onReroute = vi.fn()
    const el = banner({ offRoute: true, missed: true, rerouteIn: 7, onReroute })
    expect(screen.getByText('Demi-tour')).toBeInTheDocument()
    expect(screen.getByText('ton virage est juste derrière')).toBeInTheDocument()
    expect(screen.getByText('ou continue, je m’adapte')).toBeInTheDocument()
    expect(el.textContent).not.toMatch(/Hors parcours/)
    cleanup()
    // Le recalcul automatique coupé, rien ne s'adapte seul : le bouton le fait.
    banner({ offRoute: true, missed: true, rerouteIn: null, onReroute })
    expect(screen.queryByText('ou continue, je m’adapte')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Recalculer' }))
    expect(onReroute).toHaveBeenCalled()
  })

  it('sans GPS mais guidé, garde la consigne et dit « environ »', () => {
    const el = banner({ lost: true, about: true })
    expect(el.querySelector('.runbar__big').textContent).toBe('environ 120 m')
    expect(screen.getByText('Rue du Lac')).toBeInTheDocument()
    expect(screen.getByText('GPS perdu, je te guide quand même')).toBeInTheDocument()
    cleanup()
    // Au carrefour, « Maintenant » serait trop sûr de lui.
    const near = banner({ about: true, step: step({ remaining: 3 }) })
    expect(near.querySelector('.runbar__big').textContent).toBe('Par ici')
  })

  it('après une pause oubliée, dit que les mètres comptent', () => {
    banner({ running: 60 })
    expect(screen.getByText('C’est reparti')).toBeInTheDocument()
    expect(screen.getByText('tes 60 m comptent')).toBeInTheDocument()
  })

  it('sans nom de rue, dit et dessine où l’on va', () => {
    const el = banner({ step: step({}, { text: 'Tourne à gauche', road: null, mark: { way: 'path' } }) })
    expect(screen.getByText('sur le sentier')).toBeInTheDocument()
    expect(el.querySelector('.way')).not.toBeNull()
    cleanup()
    // Le long d'une rue : son nom seul, le dessin dit le reste. Au feu : pareil.
    banner({ step: step({}, { text: 'Tourne à gauche', road: null, mark: { way: 'footway', street: 'Rue Pfleck', along: true } }) })
    expect(screen.getByText('Rue Pfleck')).toBeInTheDocument()
    cleanup()
    banner({ step: step({}, { mark: { light: true } }) })
    expect(screen.getByText('Rue du Lac')).toBeInTheDocument()
    cleanup()
    expect(banner().querySelector('.way')).toBeNull()
  })

  it('après un signalement, laisse l’annuler', () => {
    const onUndo = vi.fn()
    banner({ guided: false, step: null, noted: 'closed', onUndo })
    expect(screen.getByText('Noté')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onUndo).toHaveBeenCalled()
  })

  it('en course libre, n’affiche rien quand il n’y a rien à dire', () => {
    expect(banner({ guided: false, step: null }).innerHTML).toBe('')
  })
})

describe('le bandeau d’une séance', () => {
  const drill = { phase: 'work', tone: 'fast', word: 'Vite', next: 'puis doucement', index: 3, count: 8, again: 5, timer: '0:38', share: 0.4, turnIn: null }

  it('dit quoi faire et pour combien de temps', () => {
    const el = banner({ step: null, drill })
    expect(el.querySelector('.runbar__drill').textContent).toBe('Vite3 sur 80:38puis doucement')
    expect(el.textContent).not.toMatch(/ligne bleue/)
  })

  it('doucement, compte ce qui est fait et prévient du demi-tour', () => {
    const el = banner({ step: null, drill: { ...drill, tone: 'slow', word: 'Doucement', next: 'puis vite', index: 1, turnIn: 43 } })
    expect(el.textContent).toMatch(/1 sur 8 faite/)
    expect(el.textContent).toMatch(/Demi-tour dans 40 m/)
  })

  it('à l’aller, dit où ça commence quand il n’y a pas de virage avant', () => {
    expect(banner({ step: null, drill: { phase: 'warm', startsIn: 420, count: 8 } }).textContent).toMatch(/420 m|400 m/)
    cleanup()
    expect(banner({ drill: { phase: 'warm', startsIn: 420, count: 8 } }).textContent).toMatch(/Rue du Lac/)
  })

  it('la pause passe devant', () => {
    expect(banner({ step: null, drill, paused: 'manual' }).textContent).toMatch(/En pause/)
  })
})
