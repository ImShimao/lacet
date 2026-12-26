// Le fond de carte derrière la trace partagée. Une carte MapLibre hors de
// l'écran, rendue une fois, recopiée, puis jetée.

import maplibregl from 'maplibre-gl'
import { loadOptions, styleByKey } from './mapStyles'
import { offlineRequest } from './offlineMaps'
import { shownCredits } from './photoTiles'

const SCALE = 3
const WAIT_MS = 9000

/** Qui citer en plus d'OpenStreetMap, `has` disant quelles sources a la carte : le relief, l'IGN, et les pays dont une photo s'y voit. */
export function creditOf(has) {
  const names = [(has('far') || has('contours')) && 'Mapterhorn', has('ign') && 'IGN', ...(has('photos') ? shownCredits : [])].filter(Boolean)
  return names.length ? `© ${names.join(' · ')}` : ''
}

/**
 * La carte autour de `line`, en `w` × `h` pixels : l'image, la trace en pixels de
 * l'image, si le fond est sombre, et son crédit. Rejette sans réseau : l'image s'en passe.
 */
export async function mapBehind(line, styleKey, w, h, padding) {
  const entry = styleByKey(styleKey)
  // L'image ne cite que ses photos à elle ; la carte de l'écran retrouve les siennes ensuite.
  const before = [...shownCredits]
  shownCredits.clear()
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-9999px;top:0;width:${w / SCALE}px;height:${h / SCALE}px`
  document.body.append(host)
  let map
  try {
    const bounds = line.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(line[0], line[0]))
    map = new maplibregl.Map({ container: host, bounds, fitBoundsOptions: { padding, maxZoom: 16 }, interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: SCALE, transformRequest: offlineRequest })
    map.setStyle(entry.style, loadOptions(entry))
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('carte trop lente')), WAIT_MS)
      map.on('idle', () => {
        if (!map.isStyleLoaded() || !map.areTilesLoaded()) return
        clearTimeout(timer)
        // Recopiée tout de suite : hors de cette image, WebGL efface son dessin.
        const image = document.createElement('canvas')
        image.width = w
        image.height = h
        image.getContext('2d').drawImage(map.getCanvas(), 0, 0, w, h)
        const points = line.map((c) => {
          const { x, y } = map.project(c)
          return [x * SCALE, y * SCALE]
        })
        resolve({ image, points, dark: entry.contrast === 'dark', credit: creditOf((id) => map.getSource(id)) })
      })
    })
  } finally {
    map?.remove()
    host.remove()
    for (const name of before) shownCredits.add(name)
  }
}
