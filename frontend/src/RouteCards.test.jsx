/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, expect, it } from 'vitest'
import RouteCards from './RouteCards.jsx'

/**
 * Les vignettes des boucles. La coche « tient toute ta demande » se posait dans le
 * coin, à cheval sur le bord : elle sortait de la carte (vu sur l'iPhone le 25
 * décembre 2026). Elle se lit maintenant sur la ligne de la distance.
 */
beforeAll(() => {
  globalThis.CSS ??= { escape: String }
  Element.prototype.scrollTo ??= () => {}
  globalThis.matchMedia ??= () => ({ matches: false })
})
afterEach(cleanup)

const loop = (id) => ({ id, distance_m: 5000, ascent_m: 20, safety: { grade: 'A' }, geometry: [[6.12, 45.89], [6.13, 45.9], [6.12, 45.89]] })

it('la coche suit la distance, dans la carte', () => {
  render(<RouteCards routes={[loop('a'), loop('b')]} selected={loop('a')} onSelect={() => {}} held={new Set(['a'])} />)
  const held = screen.getAllByTitle('Tient toute ta demande')
  expect(held).toHaveLength(1)
  expect(held[0].closest('b')?.textContent).toContain('5,0 km')
  expect(held[0].closest('.rcard').dataset.id).toBe('a')
})
