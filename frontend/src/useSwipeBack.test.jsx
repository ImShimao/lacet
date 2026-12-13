/** @vitest-environment jsdom */
/** Glisser vers la droite ramène en arrière ; faire défiler ou à peine bouger, non. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./platform', () => ({ haptic: vi.fn() }))
const { useSwipeBack } = await import('./useSwipeBack.js')

function Page({ onBack }) {
  const ref = useRef(null)
  useSwipeBack(ref, 'page', onBack)
  return (
    <div ref={ref} data-testid="page">
      <input aria-label="champ" />
    </div>
  )
}

const glisse = (el, dx, dy = 0, ms = 600) => {
  const at = (x, y) => ({ touches: [{ clientX: x, clientY: y }] })
  const base = performance.now()
  const envoie = (type, init, t) => {
    const e = new Event(type, { bubbles: true, cancelable: true })
    Object.assign(e, init)
    Object.defineProperty(e, 'timeStamp', { value: base + t })
    fireEvent(el, e)
  }
  envoie('touchstart', at(20, 300), 0)
  envoie('touchmove', at(20 + dx / 2, 300 + dy / 2), ms / 2)
  envoie('touchmove', at(20 + dx, 300 + dy), ms)
  envoie('touchend', { touches: [] }, ms)
  act(() => vi.advanceTimersByTime(400))
}

describe('le geste retour', () => {
  const onBack = vi.fn()
  beforeEach(() => {
    vi.useFakeTimers()
    onBack.mockReset()
    render(<Page onBack={onBack} />)
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('revient après un long glissé, ou un geste vif', () => {
    glisse(screen.getByTestId('page'), 200)
    expect(onBack).toHaveBeenCalledTimes(1)
    glisse(screen.getByTestId('page'), 70, 0, 100)
    expect(onBack).toHaveBeenCalledTimes(2)
  })

  it('reste sur la page quand on hésite, qu’on défile ou qu’on va à gauche', () => {
    const page = screen.getByTestId('page')
    glisse(page, 60)
    glisse(page, 60, 300)
    glisse(page, -200)
    expect(onBack).not.toHaveBeenCalled()
    expect(page.style.transform).toBe('')
  })

  it('laisse son geste à un champ', () => {
    glisse(screen.getByLabelText('champ'), 200)
    expect(onBack).not.toHaveBeenCalled()
  })
})
