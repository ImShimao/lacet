/** @vitest-environment jsdom */
/**
 * Les onglets de l'accueil : qui ne court ni séance ni trajet les retire dans
 * « Mon compte › Accueil » ; « Boucle » reste toujours.
 */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import Home from './Home.jsx'
import { DEFAULTS } from './FiltersSheet.jsx'

const home = (hiddenFilters, props = {}) =>
  render(<Home params={{ ...DEFAULTS, hiddenFilters }} start={{}} onGoal={() => {}} onTripKind={() => {}} onQuickParams={() => {}} onWorkout={() => {}} onFreeRun={() => {}} {...props} />)
const tabs = () => [...document.querySelectorAll('.panel--home > .seg button')].map((b) => b.textContent.replace('Lacet+', '').trim())

describe('les onglets de l’accueil', () => {
  afterEach(cleanup)

  it('sont tous là d’origine', () => {
    home([])
    expect(tabs()).toEqual(['Boucle', 'Séance', 'Aller à…', 'Libre'])
  })

  it('laissent leur place une fois retirés', () => {
    home(['workout', 'free'])
    expect(tabs()).toEqual(['Boucle', 'Aller à…'])
  })

  it('disparaissent quand il ne reste que « Boucle » : un seul onglet n’est pas un choix', () => {
    home(['workout', 'journey', 'free'])
    expect(tabs()).toEqual([])
    expect(screen.getByRole('button', { name: 'Trouver ma boucle' })).toBeTruthy()
  })

  it('reviennent le temps qu’on s’en sert', () => {
    // « Y aller », sur un lieu de la carte, ouvre un trajet : sans son onglet, on
    // ne savait plus où l'on était, ni comment revenir aux boucles.
    home(['workout', 'journey', 'free'], { goal: 'journey' })
    expect(tabs()).toEqual(['Boucle', 'Aller à…'])
  })
})
