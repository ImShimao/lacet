/**
 * Une boucle dans un lien, à envoyer à un ami : `boucle.html#1.A.r.9425.3480.1.<tracé>`.
 *
 * Tout est après le `#` : les navigateurs ne l'envoient jamais au site, et rien n'est
 * gardé nulle part. Le nom du parcours n'y est pas — il cite des rues, et souvent la
 * sienne —, ni la porte, coupée sauf demande contraire. La page qui le lit est
 * `loopPage.js`, fabriquée avec le site.
 */
import { lengthOf } from './engine/gpxImport'
import { RELAY_URL } from './engine/relay'
import { HIDDEN_M, simplify, withoutEnds } from './trail'

const PAGE = `${RELAY_URL}/boucle.html`
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
// Au-delà, le tracé perd ses plus petits virages : WhatsApp et Messages montrent
// mal un lien de plusieurs milliers de lettres.
const MAX_POINTS = 450
// Coupé pile entre deux points, un lien se lit encore : il lui manque alors un bout de
// parcours. Entier, il en dessine plus de 93 % (150 boucles, le 25 décembre 2026).
const WHOLE = 0.85
const FORMAT = /^#1\.([ABC]?)\.([rb])\.(\d{1,7})\.(\d{0,6})\.([01])\.([A-Za-z0-9_-]+)$/

/** Chaque point en écart au précédent, au cent-millième de degré, cinq bits par lettre. */
function pack(line) {
  let out = ''
  let last = [0, 0]
  for (const point of line) {
    const now = point.slice(0, 2).map((v) => Math.round(v * 1e5))
    now.forEach((v, i) => {
      const d = v - last[i]
      let n = d < 0 ? -2 * d - 1 : 2 * d
      while (n > 31) {
        out += LETTERS[32 + (n % 32)]
        n = Math.floor(n / 32)
      }
      out += LETTERS[n]
    })
    last = now
  }
  return out
}

function unpack(text) {
  const values = []
  let n = 0
  let unit = 1
  for (const letter of text) {
    const v = LETTERS.indexOf(letter)
    n += (v % 32) * unit
    unit *= 32
    if (v < 32) {
      values.push(n % 2 ? -(n + 1) / 2 : n / 2)
      n = 0
      unit = 1
    }
  }
  if (unit > 1 || values.length % 2) return null
  const line = []
  for (let i = 0, x = 0, y = 0; i < values.length; i += 2) {
    x += values[i]
    y += values[i + 1]
    if (Math.abs(x) > 180e5 || Math.abs(y) > 90e5) return null
    line.push([x / 1e5, y / 1e5])
  }
  return line.length > 1 ? line : null
}

/** La page de ces liens arrive avec le site, pas avec l'app : est-elle déjà en ligne ? */
export const pageOnline = () => fetch(PAGE, { method: 'HEAD' }).then((r) => r.ok, () => false)

/** Le lien de `route`. `hide` : sans les 200 premiers et derniers mètres, quand la boucle est assez longue. */
export function loopLink(route, { sport = 'run', hide = true } = {}) {
  const kept = hide ? withoutEnds(route.geometry) : null
  const full = kept?.line ?? route.geometry
  let line = simplify(full, 4)
  for (let m = 8; line.length > MAX_POINTS && m < 200; m *= 2) line = simplify(full, m)
  const head = [1, route.safety?.grade ?? route.grade ?? '', sport === 'bike' ? 'b' : 'r', Math.round(route.distance_m), route.duration_s ? Math.round(route.duration_s) : '', kept || route.hidden ? 1 : 0]
  return `${PAGE}#${head.join('.')}.${pack(line)}`
}

/** Ce que dit le lien ; `null` s'il a été coupé en route. */
export function readLoop(hash) {
  const found = FORMAT.exec(hash)
  const line = found && unpack(found[6])
  if (!line || lengthOf(line) + (found[5] === '1' ? 2 * HIDDEN_M : 0) < WHOLE * found[3]) return null
  return { grade: found[1] || null, sport: found[2] === 'b' ? 'bike' : 'run', distanceM: +found[3], durationS: +found[4] || null, hidden: found[5] === '1', line }
}
