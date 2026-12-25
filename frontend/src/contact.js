/**
 * Prévenir un proche : le SMS du SOS, et ceux du départ et du retour.
 *
 * **L'app n'envoie rien elle-même.** Elle prépare le message et ouvre Messages ;
 * c'est la personne qui appuie sur « envoyer ». Un message parti tout seul
 * demanderait un serveur d'envoi, et serait fâcheux le jour d'un appui par
 * erreur. Le numéro reste sur l'appareil.
 *
 * Le départ et le retour viennent des apps de sécurité (Strava Beacon, Garmin
 * LiveTrack) : sans serveur, pas de suivi en direct, mais l'essentiel tient en
 * deux SMS — où je pars, quand je dois rentrer, puis que je suis rentré.
 */
import { duration, km } from './format'
import { clockTime, minutes } from './runFormat'
import { load } from './storage'
import { unitLabel } from './units'

import { t } from './i18n'
export const contactOf = () => load().emergencyContact || null

/** Le départ et le retour s'annoncent : réglé dans « Mon compte → Contact d'urgence », et un numéro gardé. */
export const announcing = () => Boolean(load().notifyContact && contactOf())

/**
 * Un lien vers le point, que n'importe quel téléphone ouvre sur une carte.
 *
 * Celui d'Apple Plans : l'app s'ouvre sur un iPhone ; ailleurs, la carte et son
 * épingle s'affichent dans le navigateur. Google Maps, sans son app, arrêtait le
 * proche sur une page de cookies avant de montrer quoi que ce soit (essayé le
 * 25 décembre 2026 dans un navigateur neuf, en iPhone et en Android).
 */
export const mapLink = ([lon, lat]) => `https://maps.apple.com/?ll=${lat.toFixed(5)},${lon.toFixed(5)}&q=Position`

/**
 * Le SOS, une information par ligne. L'adresse et les chiffres se lisent et se
 * dictent aux secours même si le lien ne s'ouvre pas ; lui vient en dernier, seul
 * sur sa ligne : Messages en fait alors un aperçu de la carte, et rien ne s'y colle.
 */
export function helpText({ point, place = null, distance, elapsed }) {
  return [
    t('J\'ai besoin d\'aide pendant ma sortie.'),
    point ? place && t('Je suis près de : {v1}', { v1: place }) : t('Ma position est inconnue.'),
    point && t('Position GPS : {v1}', { v1: `${point[1].toFixed(5)}, ${point[0].toFixed(5)}` }),
    t('Parcouru {v1} {v2} en {v3}.', { v1: km(distance, 1), v2: unitLabel(), v3: duration(elapsed) }),
    point && mapLink(point),
  ].filter(Boolean).join('\n')
}

/**
 * Ouvre Messages vers `contact`, le texte prérempli ; à défaut — lien refusé,
 * pas de numéro —, la feuille de partage ; à défaut encore, le texte à copier.
 * Un message de sécurité qui échoue sans rien dire est le pire des cas.
 */
export async function textTo(contact, text, title) {
  if (contact) {
    // Le numéro réduit à ses chiffres (et au « + ») : « 06.12.34 » n'est pas un
    // numéro pour Messages. « ?&body= » : iOS lit l'un, Android l'autre.
    const href = `sms:${contact.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(text)}`
    try {
      const native = await import('./native')
      const { completed } = (await native.openExternal(href)) ?? {}
      if (completed !== false) return
    } catch {
      /* le partage, ci-dessous */
    }
  }
  await shareText(text, title)
}

export async function shareText(text, title) {
  try {
    const native = await import('./native')
    await native.shareText(title, text)
  } catch (error) {
    // Refermer la feuille de partage n'est pas une panne : iOS le signale comme
    // une erreur, et le message à copier surgissait alors pour rien.
    if (!/cancel/i.test(error?.message || '')) window.prompt(t('Copie ce message et envoie-le :'), text)
  }
}

/**
 * « Je pars courir 10,2 km depuis ici : <lien>. Retour prévu vers 19:40. »
 * L'heure vient de l'estimation du parcours ; une sortie libre n'en a pas.
 */
export function departureText({ route = null, sport = 'run', from = null, now = Date.now() }) {
  const verb = t(sport === 'bike' ? 'rouler' : 'courir')
  const point = route?.geometry?.[0] ?? from
  const where = point ? t(' depuis ici : {v1}', { v1: mapLink(point) }) : ''
  if (!route) return t('Je pars {verb}{where}. Je te dis quand je suis de retour.', { verb, where })
  const back = route.duration_s ? t(' Retour prévu vers {v1}.', { v1: clockTime(now + route.duration_s * 1000) }) : ''
  return t('Je pars {verb} {v2} {v3}{where}.{back}', { verb, v2: km(route.distance_m, 1), v3: unitLabel(), where, back })
}

/**
 * Annonce le départ, et ne rend la main qu'une fois revenu dans l'app : le
 * compte à rebours ne doit pas filer pendant qu'on écrit dans Messages. iOS
 * met un instant à passer d'une app à l'autre, d'où l'attente avant de
 * regarder si Lacet est encore devant.
 */
export async function announceDeparture(details, settleMs = 700) {
  await textTo(contactOf(), departureText(details), t('Lacet — je pars'))
  await new Promise((resolve) => setTimeout(resolve, settleMs))
  if (document.visibilityState === 'visible') return
  await new Promise((resolve) => {
    const back = () => {
      if (document.visibilityState !== 'visible') return
      document.removeEventListener('visibilitychange', back)
      resolve()
    }
    document.addEventListener('visibilitychange', back)
  })
}

/** « De retour de ma sortie : 10,2 km en 58 min. » */
export function arrivalText(entry) {
  const done = entry.actual_distance_m > 0 ? t(' : {v1} {v2} en {v3}', { v1: km(entry.actual_distance_m, 1), v2: unitLabel(), v3: minutes(Math.round((entry.actual_duration_s || 0) / 60)) }) : ''
  return t('De retour de ma sortie{done}. Tout va bien.', { done })
}
