import { useCallback, useEffect, useRef } from 'react'
import { lockScreenWords, shouldRefresh } from './lockScreen'
import { getAppearance } from './appearance'
import { isNative } from './platform'
import { load } from './storage'

/**
 * La sortie hors de l'app : sur l'écran verrouillé et dans la Dynamic Island, ou
 * dans la notification d'Android. Le même bloc qu'en course, avec ou sans
 * parcours, dessiné par la partie native — et rien d'autre : ce qu'iOS refuse
 * d'afficher, « Mon compte » l'explique, plutôt que de le remplacer par un
 * pis-aller.
 *
 * `build` fabrique le premier état. `onPause(voulue)` : on a touché Pause ou
 * Reprendre sans ouvrir l'app.
 *
 * Rend `refresh(build, minMs)` : `build` n'est appelée que si l'activité tourne.
 * L'écran n'est réveillé que si l'état a vraiment changé, et pas plus souvent que
 * `minMs`.
 */
export default function useLiveActivity(route, { build, onPause }) {
  const ready = useRef(false)
  const shown = useRef(null)
  const shownAt = useRef(0)
  // Le bilan à laisser sur l'écran de verrouillage en partant — voir
  // `finishedState`. Sans lui, l'activité s'efface d'un coup.
  const farewell = useRef(null)
  // Relus au moment de servir : l'effet, lui, ne tourne qu'au départ.
  const latest = useRef(null)
  latest.current = { build, onPause }

  useEffect(() => {
    // Coupé dans « Mon compte › Écran de course ».
    if (!isNative() || load().lockScreen === false) return undefined
    let cancelled = false
    let forget = () => {}
    const native = import('./native')
    native.then(async (n) => {
      const first = latest.current.build()
      // L'accent d'« Apparence » : l'écran verrouillé prend la couleur de l'app.
      const { started } = await n.startLiveActivity({ ...first, accent: getAppearance().accent, words: lockScreenWords(Boolean(route)) })
      if (cancelled) {
        if (started) n.endLiveActivity()
        return
      }
      ready.current = started
      shown.current = first
      shownAt.current = Date.now()
      if (started) forget = n.onPauseButton((wanted) => latest.current.onPause(wanted))
    })
    return () => {
      cancelled = true
      ready.current = false
      forget()
      const last = farewell.current
      farewell.current = null
      native.then((n) => n.endLiveActivity(last))
    }
  }, [route])

  const refresh = useCallback((next, minMs) => {
    if (!ready.current) return
    const state = next()
    const now = Date.now()
    if (!shouldRefresh(shown.current, state, now - shownAt.current, minMs)) return
    shown.current = state
    shownAt.current = now
    import('./native').then((n) => n.updateLiveActivity(state))
  }, [])
  const conclude = useCallback((state) => {
    farewell.current = state
  }, [])
  return { refresh, conclude }
}
