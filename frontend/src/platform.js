// Où tourne l'app.
//
// Lacet est une app iPhone. Ce test ne distingue plus deux versions : il sert
// seulement à ne pas appeler les modules natifs (écran de verrouillage,
// vibrations…) quand l'interface tourne ailleurs — dans les tests, ou dans
// l'aperçu de développement.

/** L'app native iPhone (Capacitor). */
export const isNative = () =>
  typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.() === true

/** Une vibration de l'iPhone (`tickHaptic`, `pulseHaptic`…) — rien ailleurs. */
export const haptic = (kind) => {
  if (isNative()) import('./native').then((n) => n[kind]())
}

/**
 * Enregistre un fichier texte là où l'utilisateur peut le reprendre : la
 * feuille de partage d'iOS — Fichiers, AirDrop, Strava, une montre… Dans un
 * navigateur, un simple téléchargement : le partage de Capacitor y échouait
 * (« Share API not available » sur ordinateur), et l'export GPX ne faisait rien.
 * Rend `false` si l'on referme la feuille sans rien choisir.
 */
export async function saveTextFile(filename, text, mime) {
  if (!isNative()) {
    // Pas le partage de Safari : il tait que le fichier est un GPX, et les
    // apps de montre ne s'y proposent pas. Téléchargé, il arrive dans Fichiers.
    const url = URL.createObjectURL(new Blob([text], { type: mime }))
    const a = Object.assign(document.createElement('a'), { href: url, download: filename })
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  }
  const { shareTextFile } = await import('./native')
  return shareTextFile(filename, text, mime)
}
