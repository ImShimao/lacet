/**
 * Les séances, côté écran : leur nom et leur dessin.
 *
 * Une séance : `{ kind, n, fast, slow }`, chaque partie en secondes (`s`) ou en mètres
 * (`m`), et ses propres `parts` quand elles ne se ressemblent pas ; `warm_s` :
 * l'échauffement demandé. Écrite à Milo (`milo.js`), elle garde sa phrase (`text`), les
 * réponses et le nom. Le moteur, lui, ne reçoit que des parties à la file
 * (`engine/workoutParts.js`) : une pyramide se place comme le reste.
 */
import { WARM_S, paceOf, partLengths, workoutPaces, workoutParts } from './engine/workoutParts'
import { t } from './i18n'

/** Les trois sortes de séances : leur nom, ce qu'on fait entre deux efforts, et le mot posé sur la carte. */
export const KINDS = {
  walk: { label: 'Courir, marcher', slow: 'en marchant', here: 'Cours ici' },
  fast: { label: 'Vite, doucement', slow: 'doucement', here: 'Vite ici' },
  hill: { label: 'En côte', here: 'Monte ici' },
}

const DEFAULTS = {
  walk: { n: 8, fast: { s: 60 }, slow: { s: 90 } },
  fast: { n: 8, fast: { s: 60 }, slow: { s: 60 } },
  hill: { n: 8, fast: { s: 45 } },
}

const good = (part) => part && (part.s > 0 || part.m > 0)

const whole = (w, kind = w?.kind) => Boolean(w && KINDS[kind] && Number.isInteger(w.n) && good(w.fast) && (kind === 'hill' || good(w.slow)) && (!w.parts || (Array.isArray(w.parts) && w.parts.every((p) => p?.back || good(p)))))

/** Ce que le téléphone a gardé : les derniers réglages, et les séances au cœur. Une séance abîmée est laissée de côté. */
export const keptWorkouts = (stored) => ({
  last: Object.fromEntries(Object.entries(stored?.last ?? {}).filter(([kind, w]) => whole(w, kind === 'mine' ? w?.kind : kind))),
  kept: (stored?.kept ?? []).filter((w) => whole(w)),
})

/** Une séance toute faite, pour partir sans rien écrire. */
export const workoutOf = (kind) => ({ kind, ...DEFAULTS[kind] })

/** « 1 min 30 », « 45 s », « 400 m ». */
export function partWords({ s, m }) {
  if (m) return `${m} m`
  if (s < 60) return `${s} s`
  return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60}` : ''}`
}

export const workoutName = (w) => w.name ?? `${w.n} × ${partWords(w.fast)}`
export const workoutLine = (w) => `${workoutName(w)} · ${t(KINDS[w.kind].label)}`
export const workoutAsk = (w) => ({ kind: w.kind, parts: w.parts ?? workoutParts(w), ...(w.warm_s && { warm_s: w.warm_s }) })
const warmSeconds = (kind) => WARM_S[kind] ?? WARM_S.default
/** Jusqu'où mène l'échauffement, en mètres : c'est là que Lacet cherche le bon chemin. */
export const warmMetres = (kind, easy) => (warmSeconds(kind) / workoutPaces(kind, easy).easy) * 1000

/** Les parties, en barres : haut, c'est vite. */
function bars(kind, parts, paces, before, after) {
  const metres = partLengths(parts, paces)
  return [
    { tone: 'calm', s: before },
    ...parts.map((p, i) => ({ tone: p.ask ? 'ask' : p.fast ? 'fast' : kind === 'walk' ? 'walk' : 'slow', s: p.s ?? (metres[i] / 1000) * paceOf(p, paces) })),
    { tone: 'calm', s: after },
  ]
}

/** Le dessin d'une séance qu'on écrit : l'aller et le retour y sont supposés. */
export const friezeOf = (w, easy) => {
  const warm = w.warm_s ?? warmSeconds(w.kind)
  return bars(w.kind, w.parts ?? workoutParts(w), workoutPaces(w.kind, easy), warm, warm)
}

/** Le dessin d'une séance trouvée, avec ses vrais temps d'aller et de retour. */
export const friezeOfRoute = ({ kind, parts, paces, warm_s, home_s }) => bars(kind, parts, paces, warm_s, home_s)

const same = (a, b) => JSON.stringify(workoutAsk(a)) === JSON.stringify(workoutAsk(b)) && a.kind === b.kind
export const isKept = (list, w) => list.some((x) => same(x, w))
export const toggleKept = (list, w) => (isKept(list, w) ? list.filter((x) => !same(x, w)) : [w, ...list])
