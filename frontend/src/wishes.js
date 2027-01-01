/**
 * La demande face à ce qui est sorti : ce qu'une boucle tient, ce qui lui
 * manque, et les filtres à lâcher quand rien ne sort. Module pur, sans React.
 */

import { AVOIDABLE, DEFAULTS, RELIEFS, TERRAINS, directionOf } from './FiltersSheet.jsx'
import { climbBand, reliefBand, surfaceBand } from './explain'
import { lengthText } from './request'
import { t } from './i18n'
import { unitLabel } from './units'

// L'écart de longueur que le moteur s'autorise.
const LENGTH_TOLERANCE = 0.1

const terrainOf = (p) => (TERRAINS[p.sport] ?? TERRAINS.run).find((x) => x.key === p.surface)
const reliefOf = (p) => RELIEFS.find((r) => r.key === p.elevation)
const reliefName = (p) => (p.climb_m != null ? t(p.climb_most ? '{n} m au plus' : '{n} m de montée', { n: p.climb_m }) : t(reliefOf(p)?.label ?? ''))

/**
 * Le terrain et le relief demandés, tenus ou non par cette boucle :
 * `[{ key, icon, label, ok, note }]`. `note` dit de combien elle les rate. Rien
 * quand on ne sait pas, ni pour « Mixte » en ville : c'est le réglage d'origine,
 * et un quartier sans chemins n'a rien raté.
 */
export function heldWishes(route, p) {
  const out = []
  const s = route.surfaces
  if (s && route.distance_m > 0 && terrainOf(p)) {
    const share = (s.gravel_m + s.trail_m) / route.distance_m
    const [low, high] = surfaceBand(p.surface)
    const ok = share >= low && share <= high
    const pct = Math.round(share * 100)
    if (ok || p.surface !== 'mixed') {
      out.push({
        key: 'surface',
        icon: terrainOf(p).icon,
        label: t(terrainOf(p).label),
        ok,
        note: !ok ? t('{n} % de chemins', { n: pct }) : p.surface === 'trail' ? `${pct} %` : null,
      })
    }
  }
  if (route.ascent_m != null && route.distance_m > 0 && reliefOf(p)) {
    const km = route.distance_m / 1000
    const [low, high] = p.climb_m != null ? climbBand(p.climb_m, km, p.climb_most) : reliefBand(p.elevation).map((perKm) => perKm * km)
    const over = route.ascent_m > high
    // Arrondi au mètre, comme l'écart affiché : 119,7 m pour 120 demandés disait
    // « 0 m de moins ».
    const ok = Math.round(over ? route.ascent_m - high : Math.max(0, low - route.ascent_m)) === 0
    // Une montée précise se compare à son chiffre ; un mot, à sa limite.
    const aim = p.climb_m ?? (over ? high : low)
    const n = Math.round(Math.abs(route.ascent_m - aim))
    out.push({ key: 'relief', icon: reliefOf(p).icon, label: reliefName(p), ok, note: ok ? null : over ? t('{n} m de trop', { n }) : t('{n} m de moins', { n }) })
  }
  return out
}

/** Longueur, terrain et relief : la boucle tient-elle toute la demande ? */
export function holdsRequest(route, p) {
  const [got, asked] = p.mode === 'duration' ? [route.duration_s, p.duration_min * 60] : [route.distance_m, p.distance_km * 1000]
  const long = p.mode === 'distance' && p.range_km ? got >= p.range_km[0] * 1000 && got <= p.range_km[1] * 1000 : Math.abs(got / asked - 1) <= LENGTH_TOLERANCE
  return long && heldWishes(route, p).every((w) => w.ok)
}

const AVOIDED = { steps: 'Sans escaliers', lights: 'Sans feux', unlit: 'Rues éclairées', known: 'Boucles jamais courues' }
const FORMS = { loop: 'une boucle', stretched: 'étirée', eight: 'deux boucles', clover: 'trois boucles' }

/** Les filtres qui resserrent la recherche : `[{ key, icon, label, patch }]`, `patch` les enlève. */
export function droppable(p) {
  const out = []
  if (p.surface !== DEFAULTS.surface && terrainOf(p)) out.push({ key: 'surface', icon: terrainOf(p).icon, label: t(terrainOf(p).label), patch: { surface: DEFAULTS.surface } })
  if (p.climb_m != null || p.elevation !== DEFAULTS.elevation) {
    out.push({ key: 'relief', icon: reliefOf(p)?.icon, label: reliefName(p), patch: { elevation: DEFAULTS.elevation, climb_m: null, climb_most: false } })
  }
  if (p.safety === 'strict') out.push({ key: 'safety', icon: 'shield', label: t('Note A seulement'), patch: { safety: 'safe' } })
  for (const { key, sport } of AVOIDABLE) {
    if ((p.avoid ?? []).includes(key) && (!sport || sport === p.sport)) {
      out.push({ key, icon: { steps: 'stairs', lights: 'lights', unlit: 'moon', known: 'history' }[key], label: t(AVOIDED[key]), patch: { avoid: p.avoid.filter((k) => k !== key) } })
    }
  }
  const direction = directionOf(p.direction)
  if (direction) out.push({ key: 'direction', icon: 'compass', label: t(direction.toward), patch: { direction: 'auto' } })
  if ((p.form ?? 'auto') !== 'auto') {
    out.push({ key: 'form', icon: 'repeat', label: p.form === 'laps' ? t('{n} tours', { n: p.laps ?? 2 }) : t(FORMS[p.form] ?? ''), patch: { form: 'auto' } })
  }
  if (p.range_km && p.mode === 'distance') out.push({ key: 'range', icon: 'ruler', label: `${lengthText(p)} ${unitLabel()}`, patch: { range_km: null } })
  else if (p.precise && p.mode === 'distance') out.push({ key: 'precise', icon: 'ruler', label: t('Distance exacte'), patch: { precise: false } })
  if (p.sport === 'bike' && p.max_grade > 0) out.push({ key: 'max_grade', icon: 'hilly', label: t('Pente limitée à {n} %', { n: p.max_grade }), patch: { max_grade: 0 } })
  return out
}
