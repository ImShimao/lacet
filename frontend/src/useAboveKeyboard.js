import { useLayoutEffect } from 'react'

// Ce qui reste entre la liste et les touches, et la hauteur qu'on lui garde toujours.
const KEYBOARD_GAP = 12
const MIN_LIST = 120

/**
 * Le clavier de l'iPhone recouvre la page sans la réduire : seul `visualViewport`
 * dit ce qui reste visible. Le bloc s'arrête là et défile — ses dernières lignes
 * passaient sous les touches, hors d'atteinte.
 */
export default function useAboveKeyboard(block) {
  useLayoutEffect(() => {
    const view = window.visualViewport
    if (!view) return undefined
    const fit = () => {
      const room = view.offsetTop + view.height - block.current.getBoundingClientRect().top - KEYBOARD_GAP
      block.current.style.maxHeight = `${Math.max(MIN_LIST, room)}px`
    }
    fit()
    view.addEventListener('resize', fit)
    view.addEventListener('scroll', fit)
    return () => {
      view.removeEventListener('resize', fit)
      view.removeEventListener('scroll', fit)
    }
  }, [block])
}
