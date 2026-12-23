import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import Icon from './Icon.jsx'
import PlusTag from './PlusTag.jsx'
import { lastCamera } from './camera'
import { MAP_STYLES, loadOptions } from './mapStyles'
import { requirePlus } from './plus'
import { t } from './i18n'

// Les vignettes déjà rendues, pour la session : rouvrir la feuille au même
// endroit ne refait pas le tour des fonds.
const thumbs = new Map()
const thumbKey = (key, [lon, lat], zoom) => `${key}@${lon.toFixed(3)},${lat.toFixed(3)},${Math.round(zoom)}`
// Un fond qui ne répond pas ne bloque pas les suivants.
const THUMB_WAIT_MS = 4000

/**
 * Rend chaque fond sur l'endroit qu'on regarde, l'un après l'autre, dans une
 * petite carte cachée, et en garde une image. Une pastille de couleur ne disait
 * pas plus qu'un nom : la vignette montre le fond lui-même.
 */
function useThumbnails(center, zoom) {
  const [images, setImages] = useState(() =>
    Object.fromEntries(MAP_STYLES.map((s) => [s.key, thumbs.get(thumbKey(s.key, center, zoom)) ?? null])),
  )
  const host = useRef(null)

  useEffect(() => {
    const todo = MAP_STYLES.filter((s) => !thumbs.has(thumbKey(s.key, center, zoom)))
    if (!todo.length || !host.current) return undefined
    let stopped = false
    const map = new maplibregl.Map({
      container: host.current,
      center,
      zoom,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      preserveDrawingBuffer: true,
    })
    const idle = () =>
      new Promise((done) => {
        const timer = setTimeout(done, THUMB_WAIT_MS)
        map.once('idle', () => {
          clearTimeout(timer)
          done()
        })
      })
    const run = async () => {
      for (const entry of todo) {
        if (stopped) return
        map.setStyle(entry.style, loadOptions(entry))
        await idle()
        if (stopped) return
        try {
          const image = map.getCanvas().toDataURL('image/jpeg', 0.8)
          thumbs.set(thumbKey(entry.key, center, zoom), image)
          setImages((prev) => ({ ...prev, [entry.key]: image }))
        } catch {
          // Une image refusée (tuiles sans en-têtes CORS) : la couleur du fond reste.
        }
      }
    }
    run()
    return () => {
      stopped = true
      map.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { images, host }
}

/** L'endroit qu'on regardait, au moins au zoom 14, là où les noms de rues apparaissent : c'est sur eux qu'on juge un fond. */
export function closeCamera() {
  const { center, zoom } = lastCamera()
  return { center, zoom: Math.max(14, zoom) }
}

/** Tous les fonds en vignettes, d'un coup d'œil : sur la carte (`MapStyleSheet.jsx`) et dans « Apparence ». */
export default function MapTiles({ value, onChange }) {
  const [camera] = useState(closeCamera)
  const { images, host } = useThumbnails(camera.center, camera.zoom - 1)
  return (
    <>
      <div className="mapsheet__grid" role="radiogroup" aria-label={t('Fonds disponibles')}>
        {MAP_STYLES.map((s) => (
          <button
            key={s.key}
            role="radio"
            aria-checked={value === s.key}
            // Le nom, pour VoiceOver : la vignette seule ne le donnait pas.
            aria-label={t(s.label)}
            className="mapsheet__tile"
            // Un fond Lacet+ : la page d'offre plutôt qu'un choix qu'on ne pourra pas garder.
            onClick={() => (!s.plus || requirePlus('styles')) && onChange(s.key)}
            data-autofocus={value === s.key || undefined}
          >
            <span className="mapsheet__thumb" style={{ background: s.swatch }}>
              {images[s.key] && <img src={images[s.key]} alt="" />}
              <Icon name="check" size={14} className="mapsheet__check" />
            </span>
            <span className="mapsheet__name">
              {t(s.label)}
              {s.plus && <PlusTag />}
            </span>
          </button>
        ))}
      </div>
      {/* La petite carte qui rend les vignettes, hors de vue. */}
      <div className="mapsheet__offscreen" ref={host} aria-hidden="true" />
    </>
  )
}
