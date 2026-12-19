// Le journal d'une sortie, pour son rapport (`runReport.js`) : la batterie minute
// par minute, un relevé toutes les dix secondes, et ce qui s'est passé.
//
// Tout est rangé dans `diag`, gardé avec la sortie et repris après une coupure.
// `t` compte les secondes depuis le départ, pauses comprises, comme la trace ;
// `m` les mètres courus. Des listes plutôt que des objets : une heure de course
// tient en une vingtaine de kilo-octets.

const SAMPLE_EVERY_S = 10

/** Ce que veut dire chaque rang des listes : écrit dans le rapport, qui se relit seul. */
export const COLUMNS = {
  samples: ['t', 'm', 'gps_accuracy_m', 'speed_ms', 'gps_alt_m', 'baro_alt_m', 'route_along_m', 'screen_on', 'paused'],
  battery: ['t', 'percent', 'charging', 'low_power', 'thermal_0_3', 'brightness_percent', 'screen_on'],
}

const round = (value, digits = 0) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null)

/** Un relevé, au plus toutes les dix secondes. */
export function logSample(diag, { t, m, accuracy, speed, alt, baro, along, screenOn, paused }) {
  diag.samples ??= []
  const last = diag.samples.at(-1)
  if (last && t - last[0] < SAMPLE_EVERY_S) return
  diag.samples.push([t, round(m), round(accuracy), round(speed, 1), round(alt, 1), round(baro, 1), round(along), screenOn ? 1 : 0, paused ? 1 : 0])
}

/** Un moment de la sortie : départ, pause, écran éteint, GPS perdu… */
export function logEvent(diag, type, t, m) {
  diag.events ??= []
  diag.events.push({ t, m: round(m), type })
}

/** L'état du téléphone, tel que le rend `phoneStatus` — ou rien s'il manque. */
export function logPhone(diag, status, t, screenOn) {
  if (!status) return
  diag.phone = { model: status.model ?? null, ios: status.ios ?? null, ...(status.android ? { android: status.android } : {}) }
  diag.battery ??= []
  diag.battery.push([t, status.battery ?? null, status.charging ? 1 : 0, status.lowPower ? 1 : 0, status.thermal ?? null, status.brightness ?? null, screenOn ? 1 : 0])
}

/** La batterie au départ et à l'arrivée : `{ from, to, charged }`, ou `null` sans relevé. */
export function batteryUse(diag) {
  const known = (diag?.battery ?? []).filter((row) => row[1] != null)
  if (known.length < 2) return null
  return { from: known[0][1], to: known.at(-1)[1], charged: known.some((row) => row[2]) }
}

/** Le temps passé écran allumé, en secondes, d'un relevé à l'autre. */
export function screenOnSeconds(diag) {
  const rows = diag?.samples ?? []
  return rows.slice(1).reduce((sum, row, i) => sum + (rows[i][7] ? row[0] - rows[i][0] : 0), 0)
}
