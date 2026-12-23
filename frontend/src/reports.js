// Ce qu'on a vu sur le terrain et qu'aucune carte ne dit.
//
// Une benne de chantier posée ce matin, le portail du parc fermé le soir, la
// passerelle en travaux : rien de tout cela n'est dans OpenStreetMap, et c'est
// pourtant ce qui fait faire un kilomètre pour rien puis demi-tour devant une
// grille. Un appui pendant la sortie suffit à le dire ; le point est gardé, et
// le routage passe ailleurs — tout de suite pour la fin de la sortie en cours
// (voir `LiveRun.jsx`), et pour toutes les boucles suivantes (`blocked.js`).
//
// **Ces signalements restent sur l'appareil.** Les partager demanderait un
// serveur et des comptes, que Lacet n'a pas ; et un signalement anonyme qu'on
// ne peut ni vérifier ni contredire barre des rues pour tout le monde sur la
// foi d'un appui. Ce qui est gardé ici est donc *ta* connaissance du terrain —
// celle qui vaut, parce que tu y étais.

import { load, save } from './storage'
import { avoidedZones } from './zones'
import { BLOCK_RADIUS_M, toSegment } from './engine/blocked'
import { t } from './i18n'

/**
 * Ce qu'on peut signaler en courant.
 *
 * Un obstacle écarte l'endroit et fait chercher un autre chemin aussitôt.
 * `later` : rien ne barre la route — on y est déjà —, c'est pour la prochaine
 * fois. La carte se trompait, et toute la rue en est corrigée.
 */
export const REPORT_KINDS = [
  { key: 'nowalk', label: 'Pas de trottoir', spoken: 'Pas de trottoir, noté.', later: true },
  { key: 'closed', label: 'Passage fermé', spoken: 'Passage fermé, noté.' },
  { key: 'works', label: 'Travaux', spoken: 'Travaux signalés.' },
  { key: 'danger', label: 'Danger', spoken: 'Danger signalé.' },
  { key: 'private', label: 'Chemin privé', spoken: 'Chemin privé, noté.' },
  { key: 'impassable', label: 'Impraticable', spoken: 'Chemin impraticable, noté.' },
]

/** Ce qu'on répond au retour — voir `AfterRun.jsx`. Relu et retiré au même endroit. */
const ANSWERS = [
  { key: 'walk', label: 'Trottoir confirmé' },
  { key: 'avoid', label: 'Rue à éviter' },
]

const LABELS = new Map([...REPORT_KINDS, ...ANSWERS].map((k) => [k.key, k.label]))

const DAY_MS = 864e5
// Six mois. Un chantier finit, une grille se rouvre, et un point gardé pour
// toujours interdirait une rue des années après la fin des travaux — sans que
// personne comprenne pourquoi la boucle du dimanche fait un crochet.
const LIFE_MS = 180 * DAY_MS
// La boue sèche, la neige fond, l'arbre tombé se débite.
const SHORT_LIFE_MS = 30 * DAY_MS
const lifeOf = (kind) => (kind === 'impassable' ? SHORT_LIFE_MS : LIFE_MS)

// Au-delà, ce n'est plus une connaissance du terrain mais une carte parallèle,
// et le tri des arêtes commencerait à se sentir au lancement d'une recherche.
const MAX = 200

/** Les signalements encore valables, du plus récent au plus ancien. */
export function activeReports(now = Date.now()) {
  return (load().reports || []).filter((r) => LABELS.has(r.kind) && now - r.at < lifeOf(r.kind))
}

/** Les endroits à ne pas franchir : ceux qu'on n'a pas rattachés à une rue entière. */
export const blockedPoints = (now = Date.now()) =>
  activeReports(now).filter((r) => !r.line && r.kind !== 'walk').map((r) => [r.lon, r.lat])

/** Tout ce qu'on sait du terrain, sous la forme qu'attend le moteur — voir `engine/blocked.js`. */
export const fieldNotes = (now = Date.now()) => ({
  blocked: blockedPoints(now),
  streets: activeReports(now).filter((r) => r.line).map(({ line, kind }) => ({
    line,
    avoid: kind !== 'walk',
    ...(kind === 'walk' && { walk: true }),
    ...(kind === 'nowalk' && { walk: false }),
  })),
  zones: avoidedZones(),
})

/**
 * Garde un signalement. Rend la liste à jour.
 *
 * Le point est celui où l'on se trouve, pas celui de l'obstacle : on signale
 * en arrivant devant, à quelques mètres. C'est assez près pour que la rue
 * barrée soit écartée (voir `BLOCK_RADIUS_M`), et personne ne va viser une
 * barrière sur une carte en courant.
 *
 * `line` : le bout de tracé qui suit la rue, quand c'est toute la rue qu'on dit.
 */
export function addReport({ lon, lat, kind, note = '', line = null, name = null }, now = Date.now()) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || !LABELS.has(kind)) return activeReports(now)
  const entry = { id: freshId(now), lon, lat, kind, note, at: now, ...(line?.length > 1 && { line }), ...(name && { name }) }
  // « Si, il y en a un » efface le « pas de trottoir » d'avant, et l'inverse.
  const opposite = line && { walk: 'nowalk', nowalk: 'walk' }[kind]
  const kept = activeReports(now).filter((r) => r.kind !== opposite || !isOnLine([r.lon, r.lat], line))
  const next = [entry, ...kept].slice(0, MAX)
  save({ reports: next })
  return next
}

/** Ce point tombe-t-il sur cette rue ? */
export function isOnLine([lon, lat], line, within = BLOCK_RADIUS_M) {
  const kx = Math.cos((lat * Math.PI) / 180) * 111_320
  return line.some((p, i) => i > 0 && toSegment(lon, lat, ...line[i - 1], ...p, kx) <= within)
}

/** Deux réponses de suite tombent parfois dans la même milliseconde. */
function freshId(now) {
  const taken = new Set((load().reports || []).map((r) => r.id))
  let id = `r${now}`
  while (taken.has(id)) id += '+'
  return id
}

/** Retire un signalement — la rue a rouvert, ou l'appui était de trop. */
export function removeReport(id) {
  const next = activeReports().filter((r) => r.id !== id)
  save({ reports: next })
  return next
}

/** Le libellé d'un genre de signalement. */
export const kindLabel = (kind) => t(LABELS.get(kind) ?? 'Signalement')
