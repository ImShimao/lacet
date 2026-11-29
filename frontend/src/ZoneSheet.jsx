/**
 * Télécharger une zone entière, comme sur une montre de sport : une grille sur
 * la carte, on touche les carrés voulus, et chacun garde son fond, ses rues et
 * son relief.
 *
 * Les cartes hors ligne ne venaient jusqu'ici qu'avec un parcours. Pour un
 * voyage, c'est à l'envers : on sait où l'on va, pas encore quelle boucle on y
 * courra — et c'est là-bas, sans réseau, qu'il faudra la chercher. Un carré
 * gardé permet donc aussi de **calculer** des boucles hors ligne, pas seulement
 * de voir la carte.
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import maplibregl from 'maplibre-gl'
import Icon from './Icon.jsx'
import useModal from './useModal'
import { lastCamera } from './camera'
import { loadOptions, mapToken, offlineStyleFor, styleByKey } from './mapStyles'
import { ZONE_DEG, blockAt, downloadZone, formatBytes, removeZone, storedZones } from './offlineMaps'
import { dropZoneOnDevice, keepZoneOnDevice } from './engine/client'
import { t, tn } from './i18n'

// Au-delà, la grille deviendrait une bouillie illisible (et lourde à dessiner) :
// on demande de se rapprocher.
const MAX_CELLS = 400

const cellKey = (bx, by) => `${bx}:${by}`
const parseKey = (key) => key.split(':').map(Number)

/** Les carrés visibles, chacun avec son état pour la couleur. */
export function gridFor(bounds, states) {
  const [x0, y0] = blockAt(bounds.getWest(), bounds.getSouth())
  const [x1, y1] = blockAt(bounds.getEast(), bounds.getNorth())
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CELLS) return null
  const features = []
  for (let bx = x0; bx <= x1; bx += 1) {
    for (let by = y0; by <= y1; by += 1) {
      const [w, s] = [bx * ZONE_DEG, by * ZONE_DEG]
      const [e, n] = [w + ZONE_DEG, s + ZONE_DEG]
      features.push({
        type: 'Feature',
        properties: { state: states.get(cellKey(bx, by)) ?? 'none' },
        geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
      })
    }
  }
  return { type: 'FeatureCollection', features }
}

export default function ZoneSheet({ mapStyle, onClose }) {
  const panel = useModal(onClose)
  const host = useRef(null)
  const map = useRef(null)
  const [zones, setZones] = useState(() => storedZones())
  const [mode, setMode] = useState('add')
  const [picked, setPicked] = useState(() => new Set())
  const [busy, setBusy] = useState(null)
  const [queue, setQueue] = useState([])
  const [error, setError] = useState(null)
  const [free, setFree] = useState(null)
  const [tooWide, setTooWide] = useState(false)
  const stop = useRef(false)

  const stored = new Set(zones.map((z) => cellKey(z.bx, z.by)))
  const states = new Map()
  for (const key of stored) states.set(key, 'stored')
  for (const key of picked) states.set(key, mode === 'add' ? 'picked' : 'dropping')
  for (const key of queue) states.set(key, 'queued')
  if (busy) states.set(busy.key, 'busy')
  // Relus par les écouteurs de la carte, posés une seule fois.
  const live = useRef({})
  live.current = { states, stored, mode, running: Boolean(busy) }

  const refreshFree = () =>
    navigator.storage
      ?.estimate?.()
      .then(({ quota, usage }) => quota && setFree(Math.max(0, quota - (usage || 0))))
      .catch(() => {})

  useEffect(() => {
    refreshFree()
    const entry = styleByKey(mapStyle)
    const { center } = lastCamera()
    const instance = new maplibregl.Map({ container: host.current, center, zoom: 8, minZoom: 4, attributionControl: false, fadeDuration: 0 })
    map.current = instance
    instance.setStyle(entry.style, loadOptions(entry))

    const paint = () => {
      const grid = gridFor(instance.getBounds(), live.current.states)
      setTooWide(!grid)
      instance.getSource('grid')?.setData(grid ?? { type: 'FeatureCollection', features: [] })
    }
    instance.on('style.load', () => {
      const color = (state, fallback) => mapToken(state) || fallback
      instance.addSource('grid', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      const byState = (none) => [
        'match',
        ['get', 'state'],
        'stored', color('--safe', '#2ed38a'),
        'picked', color('--accent', '#2f6df2'),
        'queued', color('--accent', '#2f6df2'),
        'busy', color('--accent', '#2f6df2'),
        'dropping', color('--risk', '#e5484d'),
        none,
      ]
      instance.addLayer({
        id: 'grid-fill',
        type: 'fill',
        source: 'grid',
        paint: {
          'fill-color': byState('#000'),
          'fill-opacity': ['match', ['get', 'state'], 'none', 0, 'queued', 0.15, 0.32],
        },
      })
      instance.addLayer({
        id: 'grid-line',
        type: 'line',
        source: 'grid',
        paint: { 'line-color': byState(color('--text-2', '#888')), 'line-width': ['match', ['get', 'state'], 'none', 0.8, 2], 'line-opacity': 0.8 },
      })
      paint()
    })
    instance.on('moveend', paint)
    instance.on('click', ({ lngLat }) => {
      const { stored: have, mode: m, running } = live.current
      if (running) return
      const key = cellKey(...blockAt(lngLat.lng, lngLat.lat))
      // On ne retélécharge pas un carré gardé, on ne supprime pas un carré absent.
      if ((m === 'add') === have.has(key)) return
      setPicked((before) => {
        const next = new Set(before)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        return next
      })
    })
    return () => instance.remove()
  }, [mapStyle])

  // Recolorie la grille à chaque changement d'état, sans refaire la carte.
  useEffect(() => {
    const instance = map.current
    if (!instance?.getSource('grid')) return
    const grid = gridFor(instance.getBounds(), states)
    instance.getSource('grid').setData(grid ?? { type: 'FeatureCollection', features: [] })
  })

  const switchMode = (next) => {
    setMode(next)
    setPicked(new Set())
    setError(null)
  }

  async function run() {
    const keys = [...picked]
    setPicked(new Set())
    setError(null)
    stop.current = false
    if (mode === 'remove') {
      for (const key of keys) await removeZone(...parseKey(key), dropZoneOnDevice)
      const left = storedZones()
      setZones(left)
      if (!left.length) setMode('add')
      refreshFree()
      return
    }
    const style = offlineStyleFor(mapStyle)
    const streets = (block, onFraction) => keepZoneOnDevice(block, (_, f) => onFraction(f))
    setQueue(keys)
    for (const [k, key] of keys.entries()) {
      if (stop.current) break
      setQueue(keys.slice(k + 1))
      setBusy({ key, fraction: 0, index: k + 1, count: keys.length })
      try {
        await downloadZone(...parseKey(key), style, streets, (fraction) => setBusy((b) => b && { ...b, fraction }))
      } catch (e) {
        setError(e.message)
      }
      setZones(storedZones())
    }
    setQueue([])
    setBusy(null)
    refreshFree()
  }

  const total = zones.reduce((sum, z) => sum + (z.bytes || 0), 0)
  return createPortal(
    <div className="modal" onClick={onClose}>
      <div
        className="modal__panel mapsheet zonesheet"
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t('Télécharger une zone')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mapsheet__head">
          <div>
            <h2>{t('Télécharger une zone')}</h2>
            <p className="muted small">{t('Fond de carte, rues et relief : de quoi trouver une boucle sans réseau.')}</p>
          </div>
          <button className="mapsheet__close" onClick={onClose} aria-label={t('Fermer')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="seg">
          <button aria-pressed={mode === 'add'} disabled={Boolean(busy)} onClick={() => switchMode('add')}>{t('Télécharger')}</button>
          <button aria-pressed={mode === 'remove'} disabled={Boolean(busy) || !zones.length} onClick={() => switchMode('remove')}>{t('Supprimer')}</button>
        </div>

        <div className="mapsheet__preview zonesheet__map" ref={host}>
          {tooWide && <div className="zonesheet__hint">{t('Rapproche-toi pour voir les carrés')}</div>}
        </div>

        {busy ? (
          <div className="zonesheet__progress" role="status">
            <div className="zonesheet__row">
              <span>{t('Carré {i} sur {n}', { i: busy.index, n: busy.count })}</span>
              <span>{Math.round(busy.fraction * 100)} %</span>
            </div>
            <div className="zonesheet__bar"><span style={{ width: `${busy.fraction * 100}%` }} /></div>
            <button className="btn btn--ghost" onClick={() => (stop.current = true)}>{t('Arrêter après ce carré')}</button>
          </div>
        ) : (
          <p className="muted small">
            {mode === 'add'
              ? t('Touche les carrés à garder. Compte une trentaine de Mo par carré à la campagne, jusqu\'à deux cents en ville.')
              : t('Touche les carrés verts à supprimer.')}
          </p>
        )}
        {error && <p className="small zonesheet__error">{error}</p>}

        <div className="zonesheet__foot">
          <div className="small muted">
            {zones.length > 0 && <div>{tn('{n} carré gardé · {size}', '{n} carrés gardés · {size}', zones.length, { size: formatBytes(total) })}</div>}
            {free !== null && <div>{t('Libre : {size}', { size: formatBytes(free) })}</div>}
          </div>
          <button className={`btn btn--primary${mode === 'remove' ? ' zonesheet__danger' : ''}`} disabled={!picked.size || Boolean(busy)} onClick={run}>
            {mode === 'add' ? t('Télécharger ({n})', { n: picked.size }) : t('Supprimer ({n})', { n: picked.size })}
          </button>
        </div>
      </div>
    </div>,
    document.getElementById('root') ?? document.body,
  )
}
