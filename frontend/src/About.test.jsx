/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Privacy, Sources } from './About.jsx'
import { setLang } from './i18n'
import { PHOTO_SERVICES } from './photoServices'
import * as plus from './plus'

/** La page « Sources » : chaque pays prête ses photos à la condition d'y être nommé, avec sa licence. */

afterEach(() => {
  cleanup()
  setLang('fr')
  vi.restoreAllMocks()
})

it('cite chaque service de photos avec sa licence, une seule fois', () => {
  render(<Sources />)
  const said = screen.getByText('Photos aériennes').nextSibling.textContent
  for (const { credit, licence } of PHOTO_SERVICES) expect(said.split(`${credit} (${licence})`)).toHaveLength(2)
  // Ces deux licences demandent un renvoi à leur texte, et de dire ce qu'on a changé aux photos.
  const terms = screen.getByText('Licences des photos').nextSibling.textContent
  expect(terms).toMatch(/creativecommons\.org\/licenses\/by\/4\.0.*govdata\.de\/dl-de\/by-2-0.*assemble/)
})

it('cite le relief, et renvoie à la page qui nomme les siens', () => {
  render(<Sources />)
  expect(screen.getByText('Fonds de carte').nextSibling.textContent).toMatch(/© Mapterhorn \(mapterhorn\.com\/attribution\)/)
})

it('ne garde rien en français dans une autre langue', () => {
  setLang('de')
  render(<Sources />)
  expect(document.body.textContent).toMatch(/Luftbilder/)
  expect(document.body.textContent).not.toMatch(/en France|relief et|aériennes|ailleurs|lieux|frontières/)
})

it('dit ce qu’Apple montre des testeurs, et seulement à eux', () => {
  const channel = vi.spyOn(plus, 'usePlus').mockReturnValue({ channel: 'beta' })
  render(<Privacy />)
  expect(screen.getByText(/ni ton nom ni ton e-mail/)).toBeTruthy()
  cleanup()
  channel.mockReturnValue({ channel: 'store' })
  render(<Privacy />)
  expect(screen.queryByText(/TestFlight/)).toBeNull()
})
