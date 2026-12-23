/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SendSheet from './SendSheet.jsx'

/**
 * Où envoyer la boucle. Garmin, COROS et Suunto la prennent d'un toucher ;
 * Strava et Komoot non : sans le guide, on partageait un fichier qu'ils ignorent.
 */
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
})
