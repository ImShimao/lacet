import { MILE_M } from './units'

// Au-delà, ce n'est plus une distance qu'on règle sur un widget.
const MAX_KM = 200

/**
 * Ce que demande une adresse `lacet://`, ouverte par la vignette de l'écran
 * d'accueil (`LacetWidgets.swift`) : `lacet://search?d=10&u=km` cherche une
 * boucle, `lacet://free` part sans parcours. Toute autre adresse rend `null` :
 * l'app s'ouvre, sans plus.
 */
export function shortcutOf(url) {
  const [, kind, query] = /^lacet:\/\/(\w+)\/?(?:\?(.*))?$/.exec(url ?? '') ?? []
  if (kind === 'free') return { kind }
  if (kind !== 'search') return null
  const asked = new URLSearchParams(query)
  const km = Math.round(Number(asked.get('d')) * (asked.get('u') === 'mi' ? MILE_M : 1000)) / 1000
  return km >= 1 && km <= MAX_KM ? { kind, km } : null
}
