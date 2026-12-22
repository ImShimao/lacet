/** @vitest-environment jsdom */
/**
 * L'accueil de première ouverture : il attend la fin du lancement, commence par
 * les réglages déjà devinés, se parcourt en quatre pages dans les deux sens, et
 * ne revient plus une fois terminé. Le stockage peut être refusé (navigation
 * privée) : l'accueil reste utilisable.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import Welcome, { guessUnits } from './Welcome.jsx'
import { setAppearance } from './appearance'
import { setLang } from './i18n'
import { setUnits, units } from './units'

const titre = () => screen.getByRole('heading').textContent
const ouvrir = () => {
  render(<Welcome />)
  act(() => vi.advanceTimersByTime(1900))
}

describe('Welcome', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it("n'apparaît qu'après le lancement, puis se parcourt jusqu'au bout", () => {
    render(<Welcome />)
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => vi.advanceTimersByTime(1900))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(titre()).toBe('Règle Lacet pour toi')
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Commencer' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem('lacet.accueil')).toBe('oui')
  })

  it('revient à la page précédente', () => {
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }))
    const deuxieme = titre()
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }))
    expect(titre()).toBe('Chaque boucle est notée')
    fireEvent.click(screen.getByRole('button', { name: /Retour/ }))
    expect(titre()).toBe(deuxieme)
  })

  it('règle le sport et les unités dès la première page', () => {
    const onSport = vi.fn()
    render(<Welcome sport="run" onSport={onSport} />)
    act(() => vi.advanceTimersByTime(1900))
    fireEvent.click(screen.getByRole('button', { name: /Vélo/ }))
    expect(onSport).toHaveBeenCalledWith('bike')
    fireEvent.click(screen.getByRole('button', { name: 'Miles' }))
    expect(screen.getByRole('button', { name: 'Miles' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Passer' }))
    expect(units()).toBe('mi')
  })

  it('demande si l’on court souvent, pour une première durée juste — pas à vélo', () => {
    const onPace = vi.fn()
    const { rerender } = render(<Welcome sport="run" pace={390} onPace={onPace} />)
    act(() => vi.advanceTimersByTime(1900))
    expect(screen.getByRole('button', { name: 'Parfois' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Je débute' }))
    expect(onPace).toHaveBeenCalledWith(450)
    rerender(<Welcome sport="bike" pace={390} onPace={onPace} />)
    expect(screen.queryByText('Tu cours souvent ?')).toBeNull()
  })

  it('règle la langue, le thème et la couleur, qui s’appliquent au toucher', () => {
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Clair' }))
    fireEvent.click(screen.getByRole('button', { name: 'Vert' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.documentElement.dataset.accent).toBe('green')
    fireEvent.click(screen.getByRole('button', { name: /Langue/ }))
    fireEvent.click(screen.getByRole('option', { name: 'Deutsch' }))
    expect(screen.queryByText('Langue')).toBeNull()
    act(() => setLang('fr'))
    act(() => setAppearance({ theme: 'auto', accent: 'blue' }))
  })

  it('devine les miles à la région de l’iPhone, pas à sa langue', () => {
    expect(guessUnits('en-US')).toBe('mi')
    expect(guessUnits('en-GB')).toBe('mi')
    expect(guessUnits('en-IE')).toBe('km')
    expect(guessUnits('fr-FR')).toBe('km')
    expect(guessUnits('en')).toBe('km')
    expect(guessUnits('')).toBe('km')
  })

  it('détaille les trois notes sur la page sécurité', () => {
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }))
    const lignes = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(lignes.map((l) => l[0])).toEqual(['A', 'B', 'C'])
    expect(lignes[0]).toMatch(/au plus 5 %/)
    expect(lignes[1]).toMatch(/au plus 15 %/)
    expect(screen.getByText(/30 km\/h/)).toBeTruthy()
  })

  it('garde aux cyclistes leur propre règle : un trottoir ne les concerne pas', () => {
    render(<Welcome sport="bike" />)
    act(() => vi.advanceTimersByTime(1900))
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }))
    const lignes = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(lignes[0]).toMatch(/Au plus 1 %/)
    expect(lignes[1]).toMatch(/Au plus 3 %/)
    expect(screen.getByText(/80 km\/h/)).toBeTruthy()
  })

  it('ne revient pas une fois vu', () => {
    localStorage.setItem('lacet.accueil', 'oui')
    render(<Welcome />)
    act(() => vi.advanceTimersByTime(5000))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('se rejoue à la demande, aussitôt, sans changer les unités choisies', () => {
    localStorage.setItem('lacet.accueil', 'oui')
    setUnits('mi')
    const onDone = vi.fn()
    render(<Welcome replay onDone={onDone} />)
    expect(titre()).toBe('Règle Lacet pour toi')
    fireEvent.click(screen.getByRole('button', { name: 'Passer' }))
    expect(units()).toBe('mi')
    expect(onDone).toHaveBeenCalled()
    setUnits('km')
  })

  it('reste utilisable quand le stockage refuse', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Passer' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    set.mockRestore()
  })
})
