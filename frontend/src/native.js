// Le pont vers l'iPhone : ce que l'app native sait faire et qu'une page web ne
// peut pas.
//
// Trois choses justifient l'app, et elles ont toutes trait à la sortie :
//
// - **le GPS continue écran verrouillé.** Dans Safari, le suivi s'arrête dès que
//   le téléphone part dans la poche : la distance se fige, le guidage aussi.
//   L'app native garde la position à jour en arrière-plan, comme n'importe
//   quelle app de course ;
// - **la voix aussi.** La synthèse vocale du navigateur se tait en arrière-plan ;
//   celle d'iOS continue, et passe par-dessus la musique ;
// - **l'écran reste allumé** pour de bon, quand on le souhaite, là où le verrou
//   du navigateur saute au moindre changement d'onglet.
//
// Ce module n'est chargé que dans l'app native : dans un navigateur, rien de
// tout ça n'existe, et l'importer ferait charger Capacitor pour rien.

import { registerPlugin } from '@capacitor/core'
import { App } from '@capacitor/app'
import { AppLauncher } from '@capacitor/app-launcher'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { KeepAwake } from '@capacitor-community/keep-awake'
import { Share } from '@capacitor/share'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import { shortcutOf } from './shortcut'
import { t } from './i18n'

// Ce module-là ne s'importe pas : il se déclare, sous le nom qu'il porte côté natif.
const BackgroundGeolocation = registerPlugin('BackgroundGeolocation')

// Ceux-ci sont écrits pour Lacet, dans l'app elle-même
// (`ios-overlay/live-activity/App/` : `LiveActivityPlugin.swift`,
// `AltimeterPlugin.swift`, `VoicePlugin.swift`, `CompassPlugin.swift`,
// `PlacesPlugin.swift`, `StorePlugin.swift`, `PhonePlugin.swift`,
// `AppIconPlugin.swift`). Sur Android, les cinq premiers sans `Places` ont leur
// pendant dans `android-overlay/java/`, sous les mêmes noms ; les autres manquent,
// et leurs appels retombent sur le repli prévu pour une app sans le module.
const LiveActivity = registerPlugin('LiveActivity')
const Altimeter = registerPlugin('Altimeter')
const Voice = registerPlugin('Voice')
const Compass = registerPlugin('Compass')
const Places = registerPlugin('Places')
const Store = registerPlugin('Store')
const Phone = registerPlugin('Phone')
const AppIcon = registerPlugin('AppIcon')

// --- démarrage ----------------------------------------------------------------

/**
 * Le texte de la barre d'état selon le thème de l'app : `Style.Dark` désigne,
 * chez Capacitor, un texte **clair** pour un fond sombre.
 */
export function setStatusBarTheme(theme) {
  StatusBar.setStyle({ style: theme === 'light' ? Style.Light : Style.Dark }).catch(() => {
    /* barre d'état : purement cosmétique */
  })
}

export async function bootNative() {
  try {
    await StatusBar.setOverlaysWebView({ overlay: true })
  } catch {
    /* barre d'état : purement cosmétique */
  }
  // L'écran de lancement s'efface dès le premier rendu. Il s'effacerait de
  // lui-même au bout de trois secondes (`capacitor.config.json`) : c'est le
  // filet, pour qu'une erreur au démarrage laisse voir l'écran d'erreur de
  // l'app plutôt qu'un logo figé qui a l'air d'un téléphone planté.
  requestAnimationFrame(() => SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {}))
}

/** L'icône de l'app sur l'écran d'accueil ; `null` pour celle d'origine. iOS l'annonce lui-même. */
export const setAppIcon = (name) =>
  AppIcon.set({ name }).catch(() => {
    /* une version d'avant ce réglage : l'ouverture change, pas l'icône */
  })

// --- position -----------------------------------------------------------------

/**
 * Suivi de position natif. Rend une fonction d'arrêt.
 *
 * `background` à true garde le suivi écran verrouillé — c'est ce que réclame
 * une sortie en cours, et seulement elle : en arrière-plan le GPS se paie en
 * batterie, et iOS affiche un indicateur bleu pour le signaler.
 */
export function watchPosition(onFix, onError, { background = false } = {}) {
  let id = null
  let stopped = false

  BackgroundGeolocation.addWatcher(
    {
      requestPermissions: true,
      stale: false,
      distanceFilter: 0,
      ...(background
        ? { backgroundTitle: 'Lacet', backgroundMessage: t('Suivi de ta sortie en cours.') }
        : {}),
    },
    (location, error) => {
      if (stopped) return
      if (error) {
        onError?.({
          denied: error.code === 'NOT_AUTHORIZED',
          message:
            error.code === 'NOT_AUTHORIZED'
              ? t("L'accès à ta position est refusé. Autorise-le dans Réglages → Lacet → Position.")
              : t('Position indisponible pour le moment.'),
        })
        return
      }
      onFix({
        coords: {
          longitude: location.longitude,
          latitude: location.latitude,
          accuracy: location.accuracy,
          altitude: location.altitude,
          altitudeAccuracy: location.altitudeAccuracy ?? null,
          speed: location.speed,
          heading: location.bearing ?? null,
        },
        timestamp: location.time ?? Date.now(),
      })
    },
  ).then(
    (watcherId) => {
      id = watcherId
      if (stopped) BackgroundGeolocation.removeWatcher({ id }).catch(() => {})
    },
    // Le module lui-même refuse — pas une position manquante, un suivi qui ne
    // démarrera jamais. Sans ce retour, l'écran de course restait sur
    // « Acquisition du signal GPS… » pour toujours, sans une explication.
    () => {
      if (!stopped) onError?.({ denied: false, message: t('Le suivi de position ne démarre pas. Ferme et rouvre l’app.') })
    },
  )

  return () => {
    stopped = true
    if (id !== null) BackgroundGeolocation.removeWatcher({ id }).catch(() => {})
  }
}

// --- boussole -----------------------------------------------------------------

/**
 * Où pointe le téléphone, en degrés depuis le nord : `onHeading(cap)` à chaque
 * changement de plus de trois degrés. Rend une fonction d'arrêt.
 *
 * Une installation d'avant la boussole, ou un appareil sans magnétomètre, ne
 * rappelle jamais : le point reste un point.
 */
export function watchCompass(onHeading) {
  let stopped = false
  let listener = null
  Compass.addListener('heading', ({ heading }) => {
    if (!stopped) onHeading(heading)
  }).then(
    (handle) => {
      listener = handle
      if (stopped) handle.remove()
    },
    () => {},
  )
  // Dans la poche, le téléphone balance à chaque foulée : la boussole réveillait
  // la page plusieurs fois par seconde, écran éteint, pour un faisceau invisible.
  const follow = () => (document.hidden ? Compass.stop() : Compass.start()).catch(() => {})
  document.addEventListener('visibilitychange', follow)
  follow()
  return () => {
    stopped = true
    document.removeEventListener('visibilitychange', follow)
    listener?.remove()
    Compass.stop().catch(() => {})
  }
}

// --- recherche d'Apple Plans ----------------------------------------------------

/**
 * Les lieux et adresses que connaît Plans, au format brut de `PlacesPlugin`
 * (voir `fromApple` dans `engine/geocode.js`). `null` dans une installation
 * d'avant ce module : la recherche fait alors sans.
 */
export function searchApplePlaces(query, near, limit) {
  const at = near ? { lat: near.lat, lon: near.lon } : {}
  return Places.search({ query, limit, ...at }).then(
    (result) => result?.places ?? null,
    () => null,
  )
}

// --- voix ---------------------------------------------------------------------

/**
 * Consigne dite par la voix d'iOS, en français.
 *
 * `priority` coupe la phrase en cours — une consigne périmée est pire que pas
 * de consigne ; sans lui, la phrase attend son tour. La musique baisse le temps
 * de la phrase et remonte dès que la voix s'est tue : c'est le module natif qui
 * s'en charge (`VoicePlugin.swift`), sur ce que la voix fait vraiment.
 */
export const speakNative = (text, { priority = true, voice = null, rate = 1, lang = 'fr-FR', music = 'duck', volume = 1 } = {}) =>
  Voice.speak({ text, flush: priority, ...(voice ? { voice } : {}), rate, lang, music, volume }).catch(() => {})

/** Les voix de l'iPhone dans une langue (`fr`, `en`…) : `[{ id, name, language, gender, quality, novelty }]`, vide si le module manque. */
export const voicesNative = (lang = 'fr') =>
  Voice.voices({ lang })
    .then((r) => r?.voices ?? [])
    .catch(() => [])

/** Se tait, et rend le son aux autres apps. */
export const stopSpeechNative = () => Voice.stop().catch(() => {})

// --- écran, vibration ---------------------------------------------------------

export const keepScreenOn = () => KeepAwake.keepAwake().catch(() => {})
export const allowScreenOff = () => KeepAwake.allowSleep().catch(() => {})

/** L'alerte de traversée : une vibration d'avertissement, perceptible en courant. */
export const warnHaptic = () => Haptics.notification({ type: NotificationType.Warning }).catch(() => {})

/** La pause automatique : un seul coup, franc, distinct de l'alerte de traversée. */
export const pulseHaptic = () => Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {})

/** Le compte à rebours : un tapotement léger par chiffre, pas un coup. */
export const tickHaptic = () => Haptics.impact({ style: ImpactStyle.Light }).catch(() => {})

// --- écran de verrouillage ------------------------------------------------------

/**
 * L'activité en direct d'une sortie : le bloc de course, sur l'écran de
 * verrouillage et dans la Dynamic Island (`lockScreen.js`).
 *
 * Rend `{ started, reason }`. L'échec n'arrête rien — le guidage vocal et
 * l'écran de l'app n'en dépendent pas — mais il se raconte : sans la raison,
 * un écran de verrouillage vide n'a aucune explication, et on ne sait pas s'il
 * faut changer un réglage, mettre iOS à jour, ou réinstaller l'app.
 */
export async function startLiveActivity(state) {
  try {
    const { available } = await LiveActivity.available()
    if (!available) return { started: false, reason: 'coupées dans Réglages, ou iOS trop ancien' }
    const { started, count, reason } = await LiveActivity.start(state)
    return started === true
      ? { started: true, count: count ?? null, reason: null }
      : { started: false, reason: reason || 'refus sans explication d’iOS' }
  } catch (error) {
    return { started: false, reason: error?.message || 'module natif injoignable' }
  }
}

/**
 * « Pause » ou « Reprendre », touché sur l'écran verrouillé, dans la Dynamic Island
 * ou la notification d'Android : `handler` reçoit vrai pour une pause. Rend de
 * quoi cesser d'écouter.
 */
export function onPauseButton(handler) {
  const listening = LiveActivity.addListener('pause', ({ paused }) => handler(Boolean(paused)))
  return () => listening.then((l) => l.remove())
}

/** Le droit d'envoyer des notifications, demandé quand on allume le réglage. */
export const allowNotices = () => LiveActivity.allowNotices().then(({ granted }) => granted === true, () => false)

/** Le prochain virage dans une notification, qu'une montre recopie. */
export const notifyTurn = (title, body) => LiveActivity.notifyTurn({ title, body }).catch(() => {})

export const updateLiveActivity = (state) => LiveActivity.update(state).catch(() => {})
/** Termine l'activité — sur `final`, laissé un quart d'heure, ou tout de suite. */
export const endLiveActivity = (final = null) => LiveActivity.end(final ?? {}).catch(() => {})

/**
 * Ce que l'écran de verrouillage peut afficher — ou `null` si l'app a été
 * compilée sans le module :
 *
 * - `supported` : iOS 16.2 ou plus ;
 * - `enabled` : les activités en direct autorisées dans Réglages ;
 * - `extension` : le paquet qui les dessine est bien dans l'app installée ;
 * - `nested`, `signedExtension` : rattachement et signature de l'extension,
 *   qui ne servaient qu'aux installations hors App Store (plus lus par l'app) ;
 * - `bundle`, `extensionBundle` : les deux identifiants, pour le dire en clair.
 */
export const lockScreenStatus = () => LiveActivity.status().catch(() => null)

/**
 * La version de l'app installée : `{ version, build }`.
 *
 * Celle du paquet iOS, pas celle de l'interface web qu'il contient. Comparer
 * les deux dit tout de suite si un téléphone tourne sur une vieille
 * installation, ou sur une page gardée en cache.
 */
export const appVersion = () => App.getInfo().catch(() => null)

// --- baromètre ------------------------------------------------------------------

/**
 * Le dénivelé mesuré au baromètre, cumulé côté natif pendant la sortie.
 *
 * `startAltimeter` remet le cumul à zéro et rend `{ available }` ;
 * `readAltimeter` et `stopAltimeter` rendent `{ ascent, descent, samples,
 * error? }`. Tous rendent `null` quand le module manque — une installation
 * d'avant le baromètre : la sortie se rabat alors sur l'altitude du GPS.
 */
export const startAltimeter = () => Altimeter.start().catch(() => null)
export const readAltimeter = () => Altimeter.read().catch(() => null)
export const stopAltimeter = () => Altimeter.stop().catch(() => null)

// --- batterie --------------------------------------------------------------------

/**
 * L'état du téléphone, pour le rapport de sortie : `{ battery, charging, lowPower,
 * thermal, brightness, model, ios }` (`android` au lieu d'`ios` sur Android), ou `null` sans le module.
 */
export const phoneStatus = () => Phone.status().catch(() => null)

// --- fichiers, liens ----------------------------------------------------------

/**
 * Ouvre un lien d'une autre app — la messagerie, pour le SOS. Rend
 * `{ completed }` : faux quand aucune app ne sait l'ouvrir.
 */
export const openExternal = (url) => AppLauncher.openUrl({ url })

// La copie des favoris, des sorties et des réglages — voir `storage.js`. Dans
// `Library` sans sauvegarde iCloud : iOS ne la vide pas comme le stockage de la
// WebView, elle n'apparaît pas dans l'app Fichiers, et elle ne quitte pas
// l'appareil — ce que « Mon compte » promet.
const STORE_COPY = { path: 'lacet-store.json', directory: Directory.LibraryNoCloud, encoding: Encoding.UTF8 }

export const writeStoreCopy = (text) => Filesystem.writeFile({ ...STORE_COPY, data: text }).catch(() => {})

/** Le texte de la copie, ou `null` s'il n'y en a pas. */
export const readStoreCopy = () => Filesystem.readFile(STORE_COPY).then(({ data }) => data, () => null)

// Les sorties et les favoris, un fichier chacun, au même abri — voir `vault.js`.
const VAULT = { directory: Directory.LibraryNoCloud, encoding: Encoding.UTF8 }
const vaultPath = (name) => `sorties/${name}`
// « N'existe pas » n'est pas une panne ; tout le reste en est une, et se dit.
const orIfMissing = (value) => (error) => {
  if (error?.code === 'OS-PLUG-FILE-0008') return value
  throw error
}
export const vaultDisk = {
  list: () =>
    Filesystem.readdir({ path: 'sorties', directory: VAULT.directory }).then(
      ({ files }) => files.filter((f) => f.type === 'file').map((f) => f.name),
      orIfMissing([]),
    ),
  read: (name) => Filesystem.readFile({ ...VAULT, path: vaultPath(name) }).then(({ data }) => data, orIfMissing(null)),
  write: (name, data) => Filesystem.writeFile({ ...VAULT, path: vaultPath(name), data, recursive: true }),
  remove: (name) => Filesystem.deleteFile({ path: vaultPath(name), directory: VAULT.directory }).catch(orIfMissing()),
}

/**
 * Un GPX ouvert avec Lacet — reçu dans Messages, AirDrop, Mail ou rangé dans
 * Fichiers. iOS en dépose une copie dans la boîte de l'app et l'ouvre par son
 * adresse `file://` (voir `CFBundleDocumentTypes`, `customize.py`) ; `handler`
 * reçoit un objet qui se lit comme le fichier du champ « Importer un GPX ».
 * Au démarrage à froid, le fichier qui a lancé l'app arrive par
 * `getLaunchUrl` : d'où la mémoire des adresses déjà lues, pour ne pas
 * l'importer deux fois. Android prête le fichier sous une adresse `content://`,
 * dont la fin n'est souvent qu'un numéro : il prend alors un nom neutre.
 *
 * `onShortcut` : la vignette d'écran d'accueil vient d'être touchée, ou le bouton
 * « ouvrir dans Lacet » d'un lien (`shortcut.js`). Par la même écoute que les
 * fichiers : l'adresse qui a lancé l'app n'est rendue qu'au premier qui écoute. Et
 * par elle seule : relue dans `getLaunchUrl`, elle lancerait deux recherches.
 */
export function onOpenedUrl({ onFile: handler, onShortcut, onError }) {
  const seen = new Set()
  const open = async (url) => {
    if (!/^(file|content):/.test(url ?? '') || seen.has(url)) return
    seen.add(url)
    const { data } = await Filesystem.readFile({ path: url, encoding: Encoding.UTF8 })
    const name = decodeURIComponent(url).split('/').pop()
    await handler({ name: /\.gpx$/i.test(name) ? name : t('Parcours importé'), text: async () => data })
  }
  App.addListener('appUrlOpen', ({ url }) => {
    const shortcut = shortcutOf(url)
    if (shortcut) onShortcut(shortcut)
    else open(url).catch(onError)
  })
  App.getLaunchUrl()
    .then((launch) => open(launch?.url))
    .catch(onError)
}

/** Écrit un fichier et ouvre la feuille de partage d'iOS pour l'emporter ; `false` si on la referme. */
export async function shareTextFile(filename, text, mime) {
  const { uri } = await Filesystem.writeFile({
    path: filename,
    data: text,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  })
  try {
    await Share.share({ title: filename, url: uri, dialogTitle: mime })
    return true
  } catch (error) {
    // Refermer la feuille n'est pas une panne, mais le téléphone le dit comme une erreur.
    if (/cancel/i.test(error?.message || '')) return false
    throw error
  }
}

/** Écrit une image (PNG en base64) et ouvre la feuille de partage d'iOS. */
export async function shareImage(filename, base64, title) {
  // Sans `encoding`, Capacitor lit `data` comme du base64 : un fichier binaire.
  const { uri } = await Filesystem.writeFile({ path: filename, data: base64, directory: Directory.Cache })
  await Share.share({ title, url: uri })
}

export async function shareText(title, text) {
  await Share.share({ title, text })
}

// --- Lacet+ ---------------------------------------------------------------------

/** Demande la fenêtre d'avis de l'App Store. Hors de l'App Store, iOS la montre sans rien envoyer. */
export const askReview = () => Store.review()

/** D'où vient l'app : `store`, `beta` (TestFlight) ou `other` — `StorePlugin.swift`. */
export const storeChannel = () =>
  Store.channel()
    .then((r) => r.channel)
    .catch(() => 'other')

// RevenueCat valide les achats de l'App Store sans serveur à nous. Chargé à la
// demande : seule l'app de l'App Store en a besoin.
const purchases = () => import('@revenuecat/purchases-capacitor').then((m) => m.Purchases)

export async function configurePurchases(apiKey) {
  await (await purchases()).configure({ apiKey })
}

export async function customerInfo() {
  return (await (await purchases()).getCustomerInfo()).customerInfo
}

/** Les formules de l'offre en cours, telles que RevenueCat les rend. */
export async function currentPackages() {
  const offerings = await (await purchases()).getOfferings()
  return offerings.current?.availablePackages ?? []
}

/** Achète ; rend `null` si la personne a annulé. */
export async function purchase(aPackage) {
  try {
    return (await (await purchases()).purchasePackage({ aPackage })).customerInfo
  } catch (error) {
    if (error?.userCancelled) return null
    throw error
  }
}

/** Le café : l'offre `cafe` de RevenueCat, un achat simple (consommable). */
export async function tipPackages() {
  const offerings = await (await purchases()).getOfferings()
  return offerings.all?.cafe?.availablePackages ?? []
}

export async function restorePurchases() {
  return (await (await purchases()).restorePurchases()).customerInfo
}
