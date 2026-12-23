/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SendSheet from './SendSheet.jsx'
import { readLoop } from './loopLink'

const shareText = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('./contact', async (original) => ({ ...(await original()), shareText }))

/**
 * Où envoyer la boucle. Garmin, COROS et Suunto la prennent d'un toucher ;
 * Strava et Komoot non : sans le guide, on partageait un fichier qu'ils ignorent.
 */
let online = true
beforeEach(() => {
  online = true
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: online })))
})
afterEach(cleanup)

describe('envoyer la boucle', () => {
  it('part d’un toucher vers une montre', () => {
    const onSend = vi.fn()
    render(<SendSheet onSend={onSend} />)
    fireEvent.click(screen.getByRole('button', { name: /Garmin/ }))
    expect(onSend).toHaveBeenCalledOnce()
  })

  it('guide pas à pas vers Komoot, et ne cache pas que Strava est payant', () => {
    render(<SendSheet onSend={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /Komoot/ }))
    expect(screen.getByRole('button', { name: 'Ouvrir Komoot' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Revenir' }))
    fireEvent.click(screen.getByRole('button', { name: /Strava/ }))
    expect(screen.getByText(/abonnement payant/)).toBeTruthy()
  })

  // Une boucle part de chez soi : le lien ne montre la porte que si on l'a voulu.
  const loop = {
    geometry: Array.from({ length: 101 }, (_, i) => [7 + 0.02 * Math.cos((i * Math.PI) / 50), 48 + 0.013 * Math.sin((i * Math.PI) / 50)]),
    distance_m: 9100, duration_s: 3300, safety: { grade: 'A' },
  }
  const sent = () => readLoop(shareText.mock.lastCall[0].match(/#\S+/)[0])

  it('part chez un ami par un lien, départ caché', async () => {
    render(<SendSheet onSend={() => {}} route={loop} sport="run" />)
    fireEvent.click(await screen.findByRole('button', { name: /À un ami/ }))
    expect(screen.getByRole('switch', { name: /Cacher mon départ/ }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le lien' }))
    expect(sent()).toMatchObject({ grade: 'A', distanceM: 9100, hidden: true })
  })

  it('montre le départ quand on le demande', async () => {
    render(<SendSheet onSend={() => {}} route={loop} sport="run" />)
    fireEvent.click(await screen.findByRole('button', { name: /À un ami/ }))
    fireEvent.click(screen.getByRole('switch', { name: /Cacher mon départ/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le lien' }))
    expect(sent().hidden).toBe(false)
  })

  it('dit qu’une boucle trop courte montre son départ', async () => {
    render(<SendSheet onSend={() => {}} route={{ ...loop, geometry: [[7, 48], [7.001, 48], [7, 48]] }} sport="run" />)
    fireEvent.click(await screen.findByRole('button', { name: /À un ami/ }))
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.getByText('Boucle trop courte pour cacher ton départ : le lien le montre.')).toBeTruthy()
  })

  // La page du lien arrive avec le site, l'app avec GitHub : l'un peut être en avance.
  it('ne propose pas un lien dont la page n’est pas en ligne', async () => {
    online = false
    render(<SendSheet onSend={() => {}} route={loop} sport="run" />)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/boucle\.html$/), { method: 'HEAD' }))
    await new Promise((done) => setTimeout(done))
    expect(screen.queryByRole('button', { name: /À un ami/ })).toBeNull()
  })
})
