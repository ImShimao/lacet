/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PlusTag from './PlusTag.jsx'
import { setPlusState } from './plus'

/**
 * L'étiquette « Lacet+ » ne se montre qu'à qui ne l'a pas : la voir sur une
 * option déjà payée, ou offerte aux testeurs, ferait croire à une panne.
 */
describe('l’étiquette Lacet+', () => {
  beforeEach(() => vi.stubEnv('DEV', false))
  afterEach(() => {
    cleanup()
    setPlusState({ channel: null, subscribed: false })
    vi.unstubAllEnvs()
  })

  it.each([
    ['l’App Store sans abonnement', { channel: 'store', subscribed: false }, true],
    ['l’App Store avec abonnement', { channel: 'store', subscribed: true }, false],
    ['la bêta TestFlight', { channel: 'beta', subscribed: false }, false],
    ['SideStore ou Sideloadly', { channel: 'other', subscribed: false }, false],
    ['l’ouverture, avant de savoir', { channel: null, subscribed: false }, false],
  ])('%s', (_name, state, shown) => {
    setPlusState(state)
    render(<PlusTag />)
    expect(Boolean(screen.queryByRole('img', { name: 'Lacet+' }))).toBe(shown)
  })

  it('disparaît dès l’achat', () => {
    setPlusState({ channel: 'store', subscribed: false })
    render(<PlusTag />)
    act(() => setPlusState({ subscribed: true }))
    expect(screen.queryByRole('img', { name: 'Lacet+' })).toBeNull()
  })
})
