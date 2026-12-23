/** @vitest-environment jsdom */
/**
 * La première ouverture : deux pages — ce que fait Lacet, puis d'où l'on part —,
 * une seule fois. La position ne se demande qu'au toucher de « Ma position », et
 * un refus laisse deux autres façons de partir.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import Welcome, { guessUnits } from './Welcome.jsx'
import { setLang } from './i18n'
import { units } from './units'

const titre = () => screen.getAllByRole('heading')[0].textContent
const toucher = (name) => fireEvent.click(screen.getByRole('button', { name }))

describe('Welcome', () => {
  beforeEach(() => localStorage.clear())
  afterEach(cleanup)

  it('dit ce que fait Lacet, puis demande d’où l’on part', () => {
    const onDone = vi.fn()
    render(<Welcome onDone={onDone} />)
    expect(titre()).toBe('Des boucles qui reviennent à ta porte')
    expect(screen.getByText('La note est une estimation, pas une garantie.')).toBeTruthy()
    toucher('Commencer')
    expect(titre()).toBe('Tu cours ou tu roules ?')
    toucher('Une adresse')
    expect(onDone).toHaveBeenCalledWith('address')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem('lacet.accueil')).toBe('oui')
  })

  it('revient à la première page', () => {
    render(<Welcome />)
    toucher('Commencer')
    toucher('Retour')
    expect(titre()).toBe('Des boucles qui reviennent à ta porte')
  })

  it('ne demande la position qu’au toucher, et s’ouvre une fois trouvée', () => {
    const onLocate = vi.fn()
    const onDone = vi.fn()
    const page = (geo) => <Welcome geo={geo} onLocate={onLocate} onDone={onDone} />
    const { rerender } = render(page('idle'))
    toucher('Commencer')
    expect(onLocate).not.toHaveBeenCalled()
    toucher('Ma position')
    expect(onLocate).toHaveBeenCalledTimes(1)
    rerender(page('locating'))
    expect(screen.getByRole('button', { name: 'Je te cherche…' }).disabled).toBe(true)
    expect(onDone).not.toHaveBeenCalled()
    rerender(page('ready'))
    expect(onDone).toHaveBeenCalledWith('here')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('après un refus, dit où changer d’avis et laisse partir d’ailleurs', () => {
    const onDone = vi.fn()
    const page = (geo) => <Welcome geo={geo} onDone={onDone} />
    const { rerender } = render(page('idle'))
    toucher('Commencer')
    toucher('Ma position')
    rerender(page('locating'))
    rerender(page('denied'))
    expect(screen.getByRole('status').textContent).toMatch(/Réglages/)
    toucher('Sur la carte')
    expect(onDone).toHaveBeenCalledWith('map')
  })

  it('sans signal, ne parle pas de refus', () => {
    const { rerender } = render(<Welcome geo="idle" />)
    toucher('Commencer')
    toucher('Ma position')
    rerender(<Welcome geo="error" />)
    expect(screen.getByRole('status').textContent).not.toMatch(/Réglages/)
    expect(screen.getByRole('button', { name: 'Ma position' }).disabled).toBe(false)
  })

  it('règle le sport, et demande si l’on court souvent — pas à vélo', () => {
    const onSport = vi.fn()
    const onPace = vi.fn()
    const { rerender } = render(<Welcome sport="run" onSport={onSport} pace={390} onPace={onPace} />)
    toucher('Commencer')
    expect(screen.getByRole('button', { name: 'Parfois' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Je débute' }))
    expect(onPace).toHaveBeenCalledWith(450)
    fireEvent.click(screen.getByRole('radio', { name: 'Vélo' }))
    expect(onSport).toHaveBeenCalledWith('bike')
    rerender(<Welcome sport="bike" onSport={onSport} pace={390} onPace={onPace} />)
    expect(screen.queryByText('Tu cours souvent ?')).toBeNull()
  })

  it('change la langue et les unités dès la première page', () => {
    render(<Welcome />)
    toucher(/^Langue et unités/)
    fireEvent.click(screen.getByRole('button', { name: 'Miles' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Deutsch' }))
    expect(screen.queryByText('Kilomètres')).toBeNull()
    act(() => setLang('fr'))
    toucher('Valider')
    expect(screen.getByRole('button', { name: 'Langue et unités : Français, mi' })).toBeTruthy()
    toucher('Commencer')
    toucher('Une adresse')
    expect(units()).toBe('mi')
  })

  it('devine les miles à la région de l’iPhone, pas à sa langue', () => {
    expect(guessUnits('en-US')).toBe('mi')
    expect(guessUnits('en-GB')).toBe('mi')
    expect(guessUnits('en-IE')).toBe('km')
    expect(guessUnits('fr-FR')).toBe('km')
    expect(guessUnits('en')).toBe('km')
    expect(guessUnits('')).toBe('km')
  })

  it('ne revient pas une fois vu', () => {
    localStorage.setItem('lacet.accueil', 'oui')
    render(<Welcome />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('reste utilisable quand le stockage refuse', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    render(<Welcome />)
    toucher('Commencer')
    toucher('Une adresse')
    expect(screen.queryByRole('dialog')).toBeNull()
    set.mockRestore()
  })
})
