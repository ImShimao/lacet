/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import LoopOpinion from './LoopOpinion.jsx'

/**
 * « Ce parcours t'a plu ? », à l'arrivée. Un « oui » propose de le garder ; un
 * « non » prépare un e-mail, que la personne relit et envoie elle-même. Il ne dit
 * jamais où l'on a couru : ni nom, ni position, ni tracé.
 */
afterEach(cleanup)

const entry = { name: 'Boucle des Vignes', grade: 'B', distance_m: 8200, geometry: [[7.2134, 47.9056], [7.22, 47.91]], track: [[7.2134, 47.9056]], sport: 'run' }

it('un parcours aimé se garde en favori', () => {
  const onKeep = vi.fn()
  render(<LoopOpinion entry={entry} onKeep={onKeep} />)
  fireEvent.click(screen.getByRole('button', { name: 'Bien' }))
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer en favori' }))
  expect(onKeep).toHaveBeenCalledTimes(1)
})

it('déjà en favori, il remercie seulement', () => {
  render(<LoopOpinion entry={entry} onKeep={vi.fn()} kept />)
  fireEvent.click(screen.getByRole('button', { name: 'Bien' }))
  expect(screen.getByText('Tant mieux !')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Enregistrer en favori' })).toBeNull()
})

it('un parcours décevant prépare un e-mail, sans dire où l’on a couru', () => {
  render(<LoopOpinion entry={entry} />)
  fireEvent.click(screen.getByRole('button', { name: 'Pas terrible' }))
  const href = screen.getByRole('link', { name: 'M\'écrire' }).getAttribute('href')
  expect(href).toMatch(/^mailto:contact\.lacetapp@gmail\.com\?subject=/)
  const text = decodeURIComponent(href)
  expect(text).toContain('Note B')
  expect(text).toContain('8,2 km')
  expect(text).not.toMatch(/Vignes|47[.,]9|7[.,]2[12]/)
})

it('une réponse touchée par erreur se reprend', () => {
  render(<LoopOpinion entry={entry} />)
  fireEvent.click(screen.getByRole('button', { name: 'Pas terrible' }))
  fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
  expect(screen.getByRole('button', { name: 'Bien' })).toBeTruthy()
})
