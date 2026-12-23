/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import EffortBars from './EffortBars.jsx'

/** La boucle à côté de ses propres sorties : en kilomètres courus, et en montée. */
afterEach(cleanup)

const effort = (now, level = 2) => ({
  level,
  habit: { m: 7000, flat_m: 7100, ranAt: '2026-12-10T08:00:00Z' },
  best: { m: 15_000, flat_m: 15_050, ranAt: '2026-12-19T08:00:00Z' },
  now,
})

describe('l’effort pour soi', () => {
  it('compare à sa plus grosse sortie, et dit quand ça monte plus', () => {
    render(<EffortBars effort={effort({ m: 15_100, flat_m: 17_000 })} />)
    expect(screen.getByText('Dur pour toi')).toBeTruthy()
    expect(screen.getByText('Autant de km que ta plus grosse sortie, mais ça monte plus')).toBeTruthy()
  })

  it('dit de combien elle est plus courte', () => {
    render(<EffortBars effort={effort({ m: 5000, flat_m: 5000 }, 0)} />)
    expect(screen.getByText('Facile pour toi')).toBeTruthy()
    expect(screen.getByText('10 km de moins que ta plus grosse sortie')).toBeTruthy()
  })
})
