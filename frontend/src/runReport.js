// Le rapport d'une sortie, pour la mettre au point depuis le PC.
//
// Ce que le téléphone seul voit — la précision réelle du GPS, ce que la voix a
// dit et où, chaque recalcul et sa durée, le baromètre — ne se retrouve pas dans
// l'aperçu. Un fichier JSON part par la feuille de partage d'iOS (Fichiers,
// OneDrive, AirDrop), et se relit au calme.

import { COLUMNS, batteryUse, screenOnSeconds } from './runLog'

// Le magasin de l'app : l'historique et les favoris y sont trop lourds, et le
// contact d'urgence n'a rien à faire dans un fichier qu'on envoie. Seuls ces
// réglages en sortent.
const STORE_KEY = 'lacet.v1'
const STORE_SETTINGS = [
  'params', 'voice', 'speaking', 'keepScreenOn', 'lockScreen', 'watchTurns', 'autoPause', 'autoReroute', 'autoFinish',
  'liveTiles', 'runView', 'pois', 'mapStyle', 'cycleways', 'appearance', 'language',
]
// La sortie en cours, gardée contre les coupures : elle aussi est déjà dans `run`.
const SKIPPED_KEYS = new Set([STORE_KEY, 'lacet.run.v1'])
const MAX_VALUE_CHARS = 4000

/** Les réglages gardés sur le téléphone, sans l'historique. */
function settings(storage) {
  const out = {}
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i)
      if (SKIPPED_KEYS.has(key)) continue
      const value = storage.getItem(key) ?? ''
      out[key] = value.length > MAX_VALUE_CHARS ? `${value.slice(0, MAX_VALUE_CHARS)}…` : value
    }
  } catch {
    // Un stockage refusé ne doit pas empêcher le rapport.
  }
  try {
    const store = JSON.parse(storage.getItem(STORE_KEY) ?? '{}')
    for (const key of STORE_SETTINGS) if (store[key] !== undefined) out[key] = store[key]
  } catch {
    // Un magasin illisible non plus.
  }
  return out
}

/** Le texte JSON du rapport d'une sortie de l'historique. */
export function runReport(entry, { app = null, now = new Date(), env = globalThis } = {}) {
  const nav = env.navigator ?? {}
  return JSON.stringify(
    {
      lacet_report: 2,
      exported_at: now.toISOString(),
      app,
      device: {
        userAgent: nav.userAgent ?? null,
        language: nav.language ?? null,
        screen: env.screen ? [env.screen.width, env.screen.height] : null,
        pixelRatio: env.devicePixelRatio ?? null,
      },
      settings: env.localStorage ? settings(env.localStorage) : {},
      // Les chiffres qu'on cherche d'abord, tirés de `run.diag` ; et le sens de ses listes.
      summary: {
        battery: batteryUse(entry.diag),
        screen_on_s: screenOnSeconds(entry.diag),
        moving_s: entry.actual_duration_s ?? null,
        paused_s: entry.paused_s ?? null,
        distance_m: entry.actual_distance_m ?? null,
        planned_m: entry.distance_m || null,
        ascent_m: entry.actual_ascent_m ?? null,
        descent_m: entry.actual_descent_m ?? null,
        planned_ascent_m: entry.ascent_m ?? null,
      },
      columns: COLUMNS,
      run: entry,
    },
    null,
    1,
  )
}

/** Le nom du fichier : la date de la sortie, lisible dans un dossier. */
export const reportFilename = (entry) => `lacet-rapport-${(entry.ranAt ?? new Date().toISOString()).slice(0, 16).replace(':', 'h')}.json`
