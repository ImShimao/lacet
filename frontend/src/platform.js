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
 */
export async function saveTextFile(filename, text, mime) {
  if (!isNative()) {
    // Sur un téléphone, le menu de partage du navigateur : Garmin Connect,
    // COROS, Fichiers… comme dans l'app. Sur ordinateur, un téléchargement.
    const file = new File([text], filename, { type: mime })
    if (window.matchMedia?.('(pointer: coarse)')?.matches && navigator.canShare?.({ files: [file] })) {
      try {
        return await navigator.share({ files: [file], title: filename })
      } catch (error) {
        if (error?.name === 'AbortError') return
      }
    }
    const url = URL.createObjectURL(new Blob([text], { type: mime }))
    const a = Object.assign(document.createElement('a'), { href: url, download: filename })
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return
  }
  const { shareTextFile } = await import('./native')
  return shareTextFile(filename, text, mime)
}
