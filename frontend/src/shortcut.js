import { readLoop } from './loopLink'
import { MILE_M } from './units'

// Au-delà, ce n'est plus une distance qu'on règle sur un widget.
const MAX_KM = 200

/**
 * Ce que demande une adresse `lacet://`, ouverte par la vignette de l'écran
 * d'accueil (`LacetWidgets.swift`) : `lacet://search?d=10&u=km` cherche une
 * boucle, `lacet://free` part sans parcours. Ou par la page d'un lien
 * (`loopPage.js`) : `lacet://loop?1.A.r.…` porte la boucle, comme le lien après
 * son `#`. Toute autre adresse rend `null` : l'app s'ouvre, sans plus.
 */
export function shortcutOf(url) {
  const [, kind, query] = /^lacet:\/\/(\w+)\/?(?:\?(.*))?$/.exec(url ?? '') ?? []
  if (kind === 'free') return { kind }
  if (kind === 'loop') {
    const loop = readLoop(`#${query}`)
    return loop && { kind, ...loop }
  }
  if (kind !== 'search') return null
  const asked = new URLSearchParams(query)
  const km = Math.round(Number(asked.get('d')) * (asked.get('u') === 'mi' ? MILE_M : 1000)) / 1000
  return km >= 1 && km <= MAX_KM ? { kind, km } : null
}
