/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import useModal from './useModal'

/**
 * Le cadre de focus à l'ouverture d'une fenêtre : pour le clavier seulement.
 *
 * Sur l'iPhone, un toucher ne donne pas le focus au bouton touché : Safari croit
 * donc que celui de la fenêtre vient du clavier, et entourait de rose sa première
 * commande — « 5 km », « Escaliers » — que personne n'avait choisie.
 */

function Fenetre({ onClose }) {
  const panel = useModal(onClose)
  return (
    <div ref={panel} role="dialog">
      {/* Désignée : jsdom ne dessine rien, et croit tout caché. */}
      <button type="button" data-autofocus>Première</button>
    </div>
  )
}

const close = () => {}

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('le focus à l’ouverture d’une fenêtre', () => {
  it('entre sans cadre après un toucher', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    render(<Fenetre onClose={close} />)
    expect(document.activeElement).toBe(screen.getByText('Première'))
    expect(focus).toHaveBeenLastCalledWith({ focusVisible: false })
  })

  it('garde le cadre, à l’aller et au retour, quand on l’ouvre au clavier', () => {
    const opener = document.body.appendChild(document.createElement('button'))
    opener.focus()
    // jsdom ne sait pas d'où vient le focus : au clavier, le bouton montre son cadre.
    opener.matches = (selector) => selector === ':focus-visible'
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    const { unmount } = render(<Fenetre onClose={close} />)
    expect(focus).toHaveBeenLastCalledWith({ focusVisible: true })
    unmount()
    expect(document.activeElement).toBe(opener)
    expect(focus).toHaveBeenLastCalledWith({ focusVisible: true })
  })
})
