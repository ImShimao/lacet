// La position, par le GPS de l'iPhone.
//
// Deux écrans en ont besoin — le choix du départ et la sortie — et ils ne
// doivent pas savoir comment elle arrive. Les erreurs sont donc ramenées à une
// forme commune : `denied` quand l'accès est refusé une fois pour toutes
// (réessayer ne sert à rien, il faut aller dans les réglages), `timeout` quand
// le signal tarde, et un message lisible.
//
// `background` garde le suivi écran verrouillé : c'est ce qu'il faut à une
// sortie, et seulement à elle.

import { t } from './i18n'
import { isNative } from './platform'

const TIMEOUT = { denied: false, timeout: true, message: "Le signal GPS n'arrive pas. À l'intérieur, ça peut prendre un moment." }

/** Suivi continu. `onFix` reçoit un objet au format de l'API Geolocation. Rend l'arrêt. */
export function watchPosition(onFix, onError, { background = false } = {}) {
  // Hors de l'app, la position du navigateur : le module de l'iPhone n'y
  // existe pas, et le bouton « ma position » ne faisait rien.
  if (!isNative()) {
    if (!navigator.geolocation) {
      onError?.({ denied: false, message: t('Position indisponible pour le moment.') })
      return () => {}
    }
    const id = navigator.geolocation.watchPosition(
      onFix,
      (error) =>
        onError?.({
          denied: error.code === 1,
          message:
            error.code === 1
              ? t('L’accès à ta position est refusé. Autorise-le dans Réglages › Apps › Safari › Position.')
              : t('Position indisponible pour le moment.'),
        }),
      { enableHighAccuracy: true, maximumAge: 0 },
    )
    return () => navigator.geolocation.clearWatch(id)
  }
  let stop = null
  let cancelled = false
  import('./native').then((native) => {
    if (!cancelled) stop = native.watchPosition(onFix, onError, { background })
  })
  return () => {
    cancelled = true
    stop?.()
  }
}

/** Une seule position, dès qu'elle est disponible. */
export function locateOnce(onFix, onError, { timeoutMs = 12000 } = {}) {
  let done = false
  const finish = (then) => (value) => {
    if (done) return
    done = true
    clearTimeout(timer)
    stop()
    then(value)
  }
  const stop = watchPosition(finish(onFix), finish(onError))
  const timer = setTimeout(() => finish(onError)(TIMEOUT), timeoutMs)
}
