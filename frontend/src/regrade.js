/**
 * Renoter un favori gardé avant que les routes passantes ne comptent.
 *
 * Un favori ne garde que la forme de ses tronçons, pas leurs rues : sa note
 * d'avant ne se recalcule qu'en reconnaissant à nouveau les rues sous son tracé,
 * comme pour un fichier importé. Tant que ce n'est pas fait, l'écran dit
 * « ancienne note » plutôt que de laisser passer un A pour un A.
 */

/** La note date-t-elle d'avant cette mesure ? À vélo, la règle n'a pas changé. */
// shortcut: un favori ne dit pas son sport ; au-dessus de 15 km/h prévus, c'est un vélo.
export const oldGrade = (route) =>
  Boolean(route?.grade) && route.safety?.unsure_m === undefined && !(route.duration_s / route.distance_m < 0.24)

/**
 * Ce qui change dans ce favori une fois renoté — note, sécurité, tronçons —, ou
 * `null` quand les rues reconnues ne sont pas assez sûrement les siennes.
 */
export async function regrade(route, match) {
  try {
    const out = await match({ trace: route.geometry, sport: 'run', name: route.name, relief: false })
    const found = out?.route
    if (!found || out.share < 0.95 || Math.abs(found.distance_m / route.distance_m - 1) > 0.02) return null
    return { grade: found.safety.grade, safety: found.safety, segments: found.segments }
  } catch {
    return null // sans réseau, ce sera pour la prochaine ouverture
  }
}
