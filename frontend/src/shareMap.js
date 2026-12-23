// Le fond de carte derrière la trace partagée. Une carte MapLibre hors de
// l'écran, rendue une fois, recopiée, puis jetée.

import maplibregl from 'maplibre-gl'
import { haversine } from './format'
import { loadOptions, offlineStyleFor } from './mapStyles'
import { offlineRequest } from './offlineMaps'

const SCALE = 3
const WAIT_MS = 9000
// L'image part chez des gens qu'on ne choisit pas toujours, et une boucle part
// de chez soi : les premiers et derniers mètres n'y sont pas dessinés.
export const HIDDEN_M = 200

/** La trace sans ses `metres` premiers et derniers mètres ; `null` s'il n'en reste rien. */
export function withoutEnds(track, metres = HIDDEN_M) {
  if (!(track?.length > 2)) return null
  const cut = (line) => {
    let along = 0
    for (let i = 1; i < line.length; i += 1) {
      along += haversine(line[i - 1], line[i])
      if (along >= metres) return i
    }
    return line.length
  }
  const from = cut(track)
  const to = track.length - cut([...track].reverse())
  return to - from > 1 ? { line: track.slice(from, to), from } : null
}

/**
 * La carte autour de `line`, en `w` × `h` pixels : l'image, la trace en pixels de
 * l'image, et si le fond est sombre. Rejette sans réseau : l'image s'en passe.
 */
export async function mapBehind(line, styleKey, w, h, padding) {
  const entry = offlineStyleFor(styleKey)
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
        resolve({ image, points, dark: entry.contrast === 'dark' })
      })
    })
  } finally {
    map?.remove()
    host.remove()
  }
}
