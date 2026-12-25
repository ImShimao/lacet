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

/**
 * Une sortie simulée, pour essayer le guidage sans bouger : des positions au
 * format de l'API Geolocation, une par seconde, le long de `line`.
 *
 * Le relecteur d'Apple est en Californie, loin de toute boucle : sans elle, il
 * ne verrait jamais la voix ni le guidage, et refuserait l'app pour « fonction
 * qui ne marche pas » (règle 2.1). 12 m/s : quatre fois un footing, pour
 * qu'une boucle de 7 km se voie en dix minutes. Rend l'arrêt.
 *
 * Le vrai GPS tourne à côté, sans qu'on l'écoute : écran verrouillé, c'est lui qui
 * empêche l'iPhone d'endormir l'app, et la voix avec.
 */
export function simulatePosition(line, onFix, { speed = 12, tickMs = 1000 } = {}) {
  const M_PER_DEG = 111320
  const legs = []
  for (let i = 1; i < line.length; i += 1) {
    const [x0, y0] = line[i - 1]
    const [x1, y1] = line[i]
    const k = Math.cos((y0 * Math.PI) / 180)
    const dx = (x1 - x0) * k * M_PER_DEG
    const dy = (y1 - y0) * M_PER_DEG
    legs.push({ from: line[i - 1], to: line[i], length: Math.hypot(dx, dy), heading: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360 })
  }
  let leg = 0
  let along = 0
  const emit = () => {
    while (leg < legs.length - 1 && along > legs[leg].length) {
      along -= legs[leg].length
      leg += 1
    }
    const { from, to, length, heading } = legs[leg] || { from: line[0], to: line[0], length: 0, heading: 0 }
    const f = length ? Math.min(1, along / length) : 1
    onFix({
      coords: {
        longitude: from[0] + (to[0] - from[0]) * f,
        latitude: from[1] + (to[1] - from[1]) * f,
        accuracy: 5,
        heading,
        speed,
      },
      timestamp: Date.now(),
    })
    along += speed * (tickMs / 1000)
  }
  emit()
  const id = setInterval(emit, tickMs)
  const release = watchPosition(() => {}, () => {}, { background: true })
  return () => {
    clearInterval(id)
    release()
  }
}
