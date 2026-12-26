/**
 * Ce que l'app a à dire, du plus au moins important : une icône, trois mots, une
 * précision, et le geste qui répare quand il y en a un. `Messages.jsx` n'en montre
 * qu'un à la fois — huit l'un sous l'autre, on n'en lisait aucun, et ils
 * repoussaient les boucles hors de l'écran.
 *
 * Un message : `{ key, icon, title, sub, warn, action, onAct, onClose }`. `warn`
 * est réservé à ce qu'il faut savoir avant de partir.
 */
import { climbMismatch, nightfall, reliefMismatch, surfaceMismatch, weatherAdvice } from './explain'
import { locale, t } from './i18n'
import { clockTime, minutes } from './runFormat'

// Aucune boucle ne tient la note demandée : ce qui cloche, par motif du moteur
// (`SALVAGED_MESSAGE`, `engine/service.js`). Le détail est dans la fiche ; ici,
// il faut surtout que « à toi de juger » se lise.
const SALVAGED = {
  shape: ['Pas de vraie boucle ici', 'le retour reprend en partie le même chemin'],
  exposed_share: ['Près des voitures', 'ce sont les plus calmes d’ici : à toi de juger'],
  longest_exposed: ['Longue route à longer', 'ce sont les plus courtes d’ici : à toi de juger'],
  crossings: ['Traversées sans passage', 'celles qui en ont le moins : à toi de juger'],
  default: ['Des passages à surveiller', 'rien de plus calme ici : à toi de juger'],
}

function day(run) {
  const quand = new Date(run.ranAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })
  return run.actual_duration_s
    ? t('le {quand}, en {temps}', { quand, temps: minutes(Math.round(run.actual_duration_s / 60)) })
    : t('le {quand}', { quand })
}

/** La montée demandée que le terrain n'a pas, et ce qu'on peut viser à la place. */
function reliefMessage(params, routes, onSearchWith) {
  if (params.climb_m != null) {
    const near = climbMismatch(params.climb_m, routes, params.climb_most)
    if (!near) return null
    const { ascent } = near
    return {
      title: params.climb_most ? t('{ascent} m au moins', { ascent }) : t('{ascent} m au mieux', { ascent }),
      sub: params.climb_most ? t('tu voulais {n} m au plus', { n: params.climb_m }) : t('tu demandais {n} m', { n: params.climb_m }),
      action: t('Viser {ascent}', { ascent }),
      onAct: onSearchWith && (() => onSearchWith({ climb_m: ascent })),
    }
  }
  const found = reliefMismatch(params.elevation, routes)
  return (
    found && {
      title: found.kind === 'hilly' ? t('Peu de côtes ici') : t('Rien de plat ici'),
      sub: found.kind === 'hilly' ? t('{ascent} m de montée au mieux', { ascent: found.ascent }) : t('{ascent} m de montée au moins', { ascent: found.ascent }),
      action: t('En vallonné'),
      onAct: onSearchWith && (() => onSearchWith({ elevation: 'rolling', climb_m: null, climb_most: false })),
    }
  )
}

/**
 * Ce qui nuance les boucles trouvées. Repliée (`all` faux), la feuille montre
 * déjà en pastilles ce que chaque boucle tient de la demande : on ne garde que ce
 * qui change le choix.
 */
export function resultMessages({ meta, params, routes, selected, snapped = null, known = null, freshImport = false, searched, all, onSearch, onSearchWith, now = Date.now() }) {
  const list = []
  const say = (key, icon, title, sub, more = {}) => list.push({ key, icon, title, sub, ...more })
  const again = { action: t('Relancer'), onAct: onSearch }

  if (freshImport && !selected.hidden) say('import', 'check', t('Parcours importé'), selected.matched ? t('noté et analysé') : t('sans note : il ne suit aucune rue connue'))
  if (meta.salvaged) say('grade', 'warning', ...(SALVAGED[meta.salvaged] ?? SALVAGED.default).map((s) => t(s)), { warn: true })
  else if (meta.relaxed) say('grade', 'warning', t('Aucune à ta note'), t('voici les meilleures d’ici : à toi de juger'), { warn: true })

  // Partie maintenant, la boucle finit-elle de nuit ? Une rue sans éclairage ni
  // trottoir devient alors dangereuse : le dire avant de partir.
  const [lon, lat] = selected.geometry?.[0] ?? []
  const dusk = lat != null && selected.duration_s ? nightfall(lat, lon, selected.duration_s, now) : null
  if (dusk) say('night', 'moon', t('Nuit à {v}', { v: clockTime(dusk) }), t('retour à {v} : prends une lampe', { v: clockTime(now + selected.duration_s * 1000) }), { warn: true })

  // La boucle d'un ami qui cache son départ (`loopLink.js`) : lui seul peut rendre le bout.
  if (selected.hidden) say('hidden', 'lock', t('Il manque un bout'), t('départ et arrivée cachés : demande à ton ami un lien complet'))

  if (meta.heading_missed) say('side', 'compass', t('Rien de ce côté'), t('voici les autres directions'))
  // Une bordure de la zone n'est pas arrivée à temps : on a cherché avec le
  // reste. Le dire évite de croire que le coin n'a rien de mieux à offrir.
  if (meta.partial) say('streets', 'road', t('Rues incomplètes'), t('le bord n’est pas arrivé'), again)
  // Sans altitude, la montée n'a pas pu servir au classement non plus.
  if (meta.elevation_skipped) say('climb', 'mountain', t('Montée inconnue'), t('le relief n’est pas arrivé'), again)

  if (all && searched) {
    const relief = reliefMessage(params, routes, onSearchWith)
    if (relief) list.push({ key: 'relief', icon: 'rolling', ...relief })
    const ground = surfaceMismatch(params.surface, routes)
    if (ground) {
      const trail = ground.kind === 'trail'
      say('ground', trail ? 'forest' : 'road', trail ? t('{share} % de chemins', { share: ground.share }) : t('Un peu de chemins'), trail ? t('au mieux, par ici') : t('{share} % au moins, par ici', { share: ground.share }), {
        action: t('En mixte'),
        onAct: onSearchWith && (() => onSearchWith({ surface: 'mixed' })),
      })
    }
  }
  if (meta.fewer) say('fewer', 'sliders', t('Peu de boucles ici'), t('les autres ont une note plus basse'))
  if (!all) return list

  if (snapped) say('snapped', 'pin', t('Départ déplacé'), t('sur la rue, à {snapped} m', { snapped }))
  if (known) say('known', 'history', known.share < 0.95 ? t('Déjà courue à {n} %', { n: Math.round(known.share * 100) }) : t('Déjà courue'), day(known.run))
  const weather = weatherAdvice(meta.weather)
  if (weather) say('weather', weather.icon, weather.short, weather.text)
  return list
}

const NOTICES = {
  storage: { icon: 'box', action: 'Trier' },
  favorites: { icon: 'heart', action: 'Mes favoris' },
  history: { icon: 'history' },
}

/**
 * Ce qui touche à l'app elle-même : le rangement (`useLibrary`), la position, le
 * réseau. `streets` : les rues d'ici sont déjà sur le téléphone.
 */
export function appMessages({ notice = null, geo = null, offline = false, streets = false, onNotice, onDismiss, onPlace = null, onCloseGeo }) {
  const list = []
  if (notice) {
    const { icon, action } = NOTICES[notice.list]
    list.push({ key: notice.list, icon, title: notice.title, sub: notice.sub, action: action && t(action), onAct: onNotice, onClose: onDismiss })
  }
  if (geo === 'denied' || geo === 'error')
    list.push({
      key: 'geo',
      icon: 'locate',
      title: t('Où es-tu ?'),
      // Refusée, la demande ne revient plus : seuls les Réglages la rouvrent.
      // Le « : » partait seul au début de la ligne d'après.
      sub: geo === 'denied' ? t('position refusée : Réglages, puis Lacet').replace(' :', '\u00a0:') : t('position introuvable'),
      action: onPlace && t('Choisir'),
      onAct: onPlace,
      onClose: onCloseGeo,
    })
  if (offline) list.push({ key: 'offline', icon: 'offline', title: t('Hors ligne'), sub: streets ? t('les rues d’ici sont déjà là') : t('les rues d’ici ne sont pas toutes là') })
  return list
}
