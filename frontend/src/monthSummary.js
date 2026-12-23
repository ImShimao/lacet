import { t, locale } from './i18n'
/**
 * Le bilan d'un mois : kilomètres, dénivelé, plus longue sortie, régularité.
 *
 * Module pur, sans React : la page `MonthReport.jsx` et la carte partageable
 * (`shareCard.js`) lisent les mêmes chiffres. Le mois et la semaine se comptent
 * en heure locale, comme l'écran de Mes parcours qui découpe déjà les mois.
 */

/** Le mois d'une sortie : « 2026-09 ». */
export function monthKey(iso) {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** « Septembre 2026 ». */
export function monthLabel(key) {
  if (!key) return t('Sans date')
  const [y, m] = key.split('-').map(Number)
  const text = new Date(y, m - 1, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** « Décembre » cette année, « Décembre 2025 » avant. */
export const monthName = (key, now = new Date()) => monthLabel(key).replace(` ${now.getFullYear()}`, '')

const metres = (runs) => runs.reduce((sum, r) => sum + (r.actual_distance_m || 0), 0)

/** Le lundi de la semaine d'une date, à minuit : la semaine commence le lundi en France. */
export function monday(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))
}

/**
 * Les chiffres d'un mois. `key` : « 2026-09 ». Un mois sans sortie rend
 * `count: 0` et des zéros, sans `longest`.
 *
 * `ascent_m` reste `null` si aucune sortie du mois n'a de dénivelé mesuré :
 * un « 0 m » affirmerait un relief plat, pas une absence de donnée.
 * `weeks` : `active` semaines avec au moins une sortie, sur `total` semaines
 * qui touchent le mois (une semaine à cheval sur deux mois compte pour les deux).
 */
export function monthSummary(history, key) {
  const runs = (history || []).filter((r) => monthKey(r.ranAt) === key)
  const [y, m] = key.split('-').map(Number)
  const fin = new Date(y, m, 1)

  // Les semaines qui touchent le mois, du lundi qui le précède au dernier jour.
  let total = 0
  for (let lundi = monday(new Date(y, m - 1, 1)); lundi < fin; lundi = new Date(lundi.getFullYear(), lundi.getMonth(), lundi.getDate() + 7)) total += 1
  const active = new Set(runs.map((r) => monday(new Date(r.ranAt)).getTime())).size

  const measured = runs.filter((r) => r.actual_ascent_m != null)
  const longest = runs.reduce((best, r) => ((r.actual_distance_m || 0) > (best?.actual_distance_m || 0) ? r : best), null)

  return {
    count: runs.length,
    distance_m: runs.reduce((sum, r) => sum + (r.actual_distance_m || 0), 0),
    time_s: runs.reduce((sum, r) => sum + (r.actual_duration_s || 0), 0),
    ascent_m: measured.length ? measured.reduce((sum, r) => sum + r.actual_ascent_m, 0) : null,
    // Course et vélo ne s'additionnent pas : 40 km de vélo ne valent pas 40 km courus.
    foot_m: metres(runs.filter((r) => r.sport !== 'bike')),
    bike_m: metres(runs.filter((r) => r.sport === 'bike')),
    longest: longest && (longest.actual_distance_m || 0) > 0 ? longest : null,
    weeks: { active, total },
  }
}

/**
 * Le mois `key` en calendrier, lundi d'abord : une case par jour, avec sa sortie
 * la plus longue s'il y en a une, et des cases vides avant le 1er.
 */
export function calendarOf(history, key) {
  const [y, m] = key.split('-').map(Number)
  const cells = Array.from({ length: (new Date(y, m - 1, 1).getDay() + 6) % 7 }, () => ({ day: null, run: null }))
  const lead = cells.length
  for (let day = 1; day <= new Date(y, m, 0).getDate(); day += 1) cells.push({ day, run: null })
  for (const r of history || []) {
    if (monthKey(r.ranAt) !== key) continue
    const cell = cells[lead + new Date(r.ranAt).getDate() - 1]
    if (!cell.run || (r.actual_distance_m || 0) > (cell.run.actual_distance_m || 0)) cell.run = r
  }
  return cells
}

/**
 * Les mètres de la semaine en cours (depuis lundi minuit) et du mois en cours,
 * pour les objectifs de Mes parcours. Semaine et mois du calendrier, pas « les
 * 7 derniers jours » : un objectif se remet à zéro le lundi, comme on le compte
 * soi-même.
 */
export function goalProgress(history, now = new Date()) {
  const lundi = monday(now).getTime()
  const mois = monthKey(now.toISOString())
  let week_m = 0
  let month_m = 0
  for (const r of history || []) {
    const at = new Date(r.ranAt)
    if (Number.isNaN(at.getTime()) || at > now) continue
    if (at.getTime() >= lundi) week_m += r.actual_distance_m || 0
    if (monthKey(r.ranAt) === mois) month_m += r.actual_distance_m || 0
  }
  return { week_m, month_m }
}
