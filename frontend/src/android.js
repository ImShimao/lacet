// Tout ce qu'Android a de différent côté interface, et nulle part ailleurs : les
// écrans sont écrits pour l'iPhone, et ce fichier les adapte. Sur iPhone, rien
// d'ici ne s'exécute. Le natif, lui, est dans `android-overlay/`.

/** L'app native Android — faux sur iPhone, dans un navigateur et dans les tests. */
export const isAndroid = () => typeof window !== 'undefined' && window.Capacitor?.getPlatform?.() === 'android'

/** Les phrases qui nomment un réglage ou une app de l'iPhone, et ce qu'Android dit à la place. */
const WORDING = {
  "Comme l'iPhone": 'Comme le téléphone',
  'Virage, distance et arrivée, aussi dans la Dynamic Island': 'Virage, distance et arrivée, dans une notification',
  'Activités en direct coupées : Réglages › Lacet › Activités en direct.':
    'Notifications coupées : Paramètres › Applications › Lacet › Notifications.',
  "L'accès à ta position est refusé. Autorise-le dans Réglages → Lacet → Position.":
    "L'accès à ta position est refusé. Autorise-le dans Paramètres → Applications → Lacet → Autorisations.",
  // Sur Android, le baromètre ne demande pas d'autorisation : s'il n'a rien dit, il n'y en a pas.
  "Dénivelé tiré de l'altitude du GPS, qui tremble de plusieurs mètres : un ordre de grandeur{v1}. Pour le mesurer au baromètre, autorise l'accès dans Réglages › Lacet › Mouvements et forme.":
    "Dénivelé tiré de l'altitude du GPS, qui tremble de plusieurs mètres : un ordre de grandeur{v1}. Cet appareil n'a pas de baromètre pour le mesurer.",
  'Dans le menu de partage, « Enregistrer dans Fichiers ».': 'Dans le menu de partage, choisis Drive ou ton app de fichiers.',
  'Ton iPhone te demandera l’accès à ta position.': 'Ton téléphone te demandera l’accès à ta position.',
  'Position refusée. Pour changer d’avis : Réglages, puis Lacet. Sinon, choisis une adresse.':
    'Position refusée. Pour changer d’avis : Paramètres, Applications, puis Lacet. Sinon, choisis une adresse.',
  'position refusée : Réglages, puis Lacet': 'position refusée : Paramètres, Applications, puis Lacet',
  'Ouvre Strava dans Safari': 'Ouvre le site de Strava',
  'Notifications refusées : Réglages, Lacet, Notifications.': 'Notifications refusées : Paramètres, Applications, Lacet, Notifications.',
  'La page d’import du site, dans Safari.': 'La page d’import du site.',
}

/** La phrase à dire ici, avant traduction (`t`, `i18n.js`). */
export const wording = (key) => (isAndroid() && WORDING[key]) || key

/**
 * Écoute le bouton retour. `handler` rend faux quand il n'y a plus rien à refermer :
 * l'app passe alors derrière les autres, sans s'arrêter — une sortie peut être en cours.
 */
export async function onBackButton(handler) {
  if (!isAndroid()) return
  const { App } = await import('@capacitor/app')
  App.addListener('backButton', () => {
    if (!handler()) App.minimizeApp()
  })
}

/**
 * Le bouton retour, sur ce qui est posé par-dessus l'écran : une feuille, un
 * menu, la visite guidée. Rend vrai si quelque chose s'est fermé.
 *
 * Les feuilles se ferment déjà à la touche Échap (`useModal.js`) : le retour la
 * leur envoie, plutôt que d'apprendre à chacune un second geste. La dernière
 * dans la page est celle du dessus.
 */
export function closeOverlay(root = document) {
  const menu = root.querySelector('.pop__scrim')
  if (menu) {
    menu.click()
    return true
  }
  const top = [...root.querySelectorAll('[data-modal], .tour, .countdown')].at(-1)
  if (!top) return false
  top.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  return true
}
