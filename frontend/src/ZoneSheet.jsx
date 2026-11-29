/**
 * Télécharger une zone entière, comme sur une montre de sport : une grille de
 * carrés sur la carte, on touche ceux qu'on veut, et chacun garde son fond, ses
 * rues et son relief.
 *
 * Les cartes hors ligne ne venaient jusqu'ici qu'avec un parcours. Pour un
 * voyage, c'est à l'envers : on sait où l'on va, pas encore quelle boucle on y
 * courra — et c'est là-bas, sans réseau, qu'il faudra la chercher. Un carré
 * gardé permet donc aussi de **calculer** des boucles hors ligne, pas seulement
 * de voir la carte.
 *
 * **Il s'ouvre aussi tout seul au départ d'une sortie** (`offer`) quand la
 * boucle traverse des carrés pas encore gardés : la boucle est tracée, ses
 * carrés déjà choisis, et il ne reste qu'à toucher « Télécharger et partir ».
 * C'est au départ qu'on a encore du réseau, et c'est dehors qu'on le perd.
 *
 * **La file vit hors de l'écran.** Une dizaine de carrés prend quelques minutes :
 * fermer l'écran pour aller régler autre chose ne doit ni l'interrompre ni la
 * cacher. Rouvert, il montre où elle en est, et l'on peut y ajouter des carrés.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import maplibregl from 'maplibre-gl'
import Icon from './Icon.jsx'
import useModal from './useModal'
import { lastCamera } from './camera'
import { loadOptions, mapToken, offlineStyleFor, styleByKey } from './mapStyles'
import { downloadZone, formatBytes, removeZone, storedZones, zoneAt, zoneBounds, zoneKey, zonesBytes } from './offlineMaps'
import { dropZoneOnDevice, keepZoneOnDevice } from './engine/client'
import { t, tn } from './i18n'

// Au-delà, la grille deviendrait une bouillie illisible (et lourde à dessiner) :
// on demande de se rapprocher.
const MAX_CELLS = 300
// « Tout ce qui est visible » d'un coup, mais pas une région entière par mégarde.
const MAX_PICK = 60
// Ce qu'on annonce par carré tant qu'aucun n'a été mesuré ici : un carré de
// campagne (fond et rues) pèse une dizaine de mégaoctets, un centre-ville
// quatre fois plus.
const GUESS_BYTES = 15 * 1024 * 1024

const parseKey = (key) => key.split(':').slice(1).map(Number)

// --- la file, partagée entre deux ouvertures de l'écran -----------------------

let state = { queue: [], busy: null, done: 0, total: 0, error: null }
const listeners = new Set()
const emit = (patch) => {
  state = { ...state, ...patch }
  for (const listener of listeners) listener()
}
const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const zoneQueue = () => state

const keepStreets = (tiles, onFraction) => keepZoneOnDevice(tiles, (_, f) => onFraction(f))

/** Ajoute des carrés à la file, et la lance si elle dormait. */
export function enqueueZones(keys, mapStyle, download = downloadZone) {
  const waiting = new Set([...state.queue.map((job) => job.key), state.busy?.key])
  const fresh = keys.filter((key) => !waiting.has(key)).map((key) => ({ key, style: mapStyle }))
  if (!fresh.length) return Promise.resolve()
  const idle = !state.busy
  emit({
    queue: [...state.queue, ...fresh],
    total: (idle ? 0 : state.total) + fresh.length,
    done: idle ? 0 : state.done,
    error: idle ? null : state.error,
  })
  return idle ? pump(download) : Promise.resolve()
}

/** Vide ce qui attend ; le carré en cours se termine. */
export const cancelQueue = () => emit({ queue: [], total: state.done + (state.busy ? 1 : 0) })

async function pump(download) {
  while (state.queue.length) {
    const [job, ...rest] = state.queue
    emit({ queue: rest, busy: { key: job.key, fraction: 0 } })
    try {
      await download(...parseKey(job.key), job.style, keepStreets, (fraction) =>
        emit({ busy: { key: job.key, fraction } }),
      )
    } catch (error) {
      emit({ error: error.message })
    }
    emit({ done: state.done + 1 })
  }
  emit({ busy: null })
}

// --- la grille ------------------------------------------------------------------

/** Les carrés visibles, chacun avec son état pour la couleur ; `null` s'il y en a trop. */
export function gridFor([[west, south], [east, north]], states) {
  const [x0, y0] = zoneAt(west, north)
  const [x1, y1] = zoneAt(east, south)
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CELLS) return null
  const features = []
  for (let x = x0; x <= x1; x += 1) {
    for (let y = y0; y <= y1; y += 1) {
      const [w, s, e, n] = zoneBounds(x, y)
      const key = zoneKey(x, y)
      features.push({
        type: 'Feature',
        properties: { key, state: states.get(key) ?? 'none' },
        geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
      })
    }
  }
  return { type: 'FeatureCollection', features }
}

const EMPTY = { type: 'FeatureCollection', features: [] }
const viewOf = (map) => {
  const b = map.getBounds()
  return [[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]]
}

/**
 * Le rectangle des carrés proposés, pour les cadrer entiers. Pas celui de la
 * boucle : une boucle de cinq kilomètres tient au milieu d'un carré de treize,
 * qui remplissait alors tout l'écran sans qu'on en voie un seul bord.
 */
function boundsOf(keys) {
  const all = keys.map((key) => zoneBounds(...parseKey(key)))
  return [
    [Math.min(...all.map((b) => b[0])), Math.min(...all.map((b) => b[1]))],
    [Math.max(...all.map((b) => b[2])), Math.max(...all.map((b) => b[3]))],
  ]
}

/**
 * `offer` : `{ keys, geometry }`, les carrés manquants d'une boucle qu'on va
 * courir ; `onStart(choix)` part alors, après `'download'`, `'skip'` ou `'never'`.
 */
export default function ZoneSheet({ mapStyle, onClose, offer = null, onStart = null }) {
  const panel = useModal(onClose)
  const host = useRef(null)
  const map = useRef(null)
  const queue = useSyncExternalStore(subscribe, zoneQueue)
  const [zones, setZones] = useState(() => storedZones())
  const [mode, setMode] = useState('add')
  // Un carré déjà en file (un départ annulé puis relancé) n'est pas choisi une seconde fois.
  const [picked, setPicked] = useState(() => {
    const waiting = new Set([...zoneQueue().queue.map((job) => job.key), zoneQueue().busy?.key])
    return new Set((offer?.keys ?? []).filter((key) => !waiting.has(key)))
  })
  const [free, setFree] = useState(null)
  const [visible, setVisible] = useState(null)

  // Chaque carré fini rafraîchit la liste : il passe au vert sans attendre la fin de la file.
  useEffect(() => {
    setZones(storedZones())
  }, [queue.done, queue.busy === null])

  const stored = new Set(zones.map((z) => z.key))
  const states = new Map()
  for (const key of stored) states.set(key, 'stored')
  for (const job of queue.queue) states.set(job.key, 'queued')
  if (queue.busy) states.set(queue.busy.key, 'busy')
  for (const key of picked) states.set(key, mode === 'add' ? 'picked' : 'dropping')

  // Relu par les écouteurs de la carte, posés une seule fois.
  const live = useRef({})
  live.current = { states, mode }

  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then(({ quota, usage }) => quota && setFree(Math.max(0, quota - (usage || 0))))
      .catch(() => {})
  }, [zones.length])

  useEffect(() => {
    const entry = styleByKey(mapStyle)
    const { center } = lastCamera()
    const instance = new maplibregl.Map({
      container: host.current,
      ...(offer
        ? { bounds: boundsOf(offer.keys), fitBoundsOptions: { padding: 24 } }
        : { center, zoom: 9 }),
      minZoom: 4,
      attributionControl: false,
      fadeDuration: 0,
      // Une grille se lit à plat : pivotée ou inclinée, elle ne serait plus faite de carrés.
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      // Toucher deux carrés à la suite passait pour un double-tap : la carte
      // zoomait, et le second toucher désélectionnait le premier carré.
      doubleClickZoom: false,
    })
    instance.touchZoomRotate?.disableRotation?.()
    map.current = instance
    instance.setStyle(entry.style, loadOptions(entry))

    const paint = () => {
      const grid = gridFor(viewOf(instance), live.current.states)
      setVisible(grid ? grid.features.map((f) => f.properties.key) : null)
      instance.getSource('grid')?.setData(grid ?? EMPTY)
    }
    instance.on('style.load', () => {
      const color = (token, fallback) => mapToken(token) || fallback
      const byState = (none) => [
        'match',
        ['get', 'state'],
        'stored', color('--safe', '#2ed38a'),
        'dropping', color('--risk', '#e5484d'),
        'none', none,
        color('--accent', '#2f6df2'),
      ]
      instance.addSource('grid', { type: 'geojson', data: EMPTY })
      instance.addLayer({
        id: 'grid-fill',
        type: 'fill',
        source: 'grid',
        paint: {
          'fill-color': byState('#000'),
          'fill-opacity': ['match', ['get', 'state'], 'none', 0, 'queued', 0.12, 0.3],
        },
      })
      instance.addLayer({
        id: 'grid-line',
        type: 'line',
        source: 'grid',
        paint: {
          'line-color': byState(color('--text-2', '#888')),
          'line-width': ['match', ['get', 'state'], 'none', 1, 1.5],
          'line-opacity': ['match', ['get', 'state'], 'none', 0.75, 0.9],
        },
      })
      if (offer) {
        instance.addSource('route', {
          type: 'geojson',
          data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: offer.geometry } },
        })
        instance.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 3 } })
      }
      paint()
    })
    instance.on('moveend', paint)
    instance.on('click', ({ lngLat }) => {
      const key = zoneKey(...zoneAt(lngLat.lng, lngLat.lat))
      const { states: now, mode: m } = live.current
      // En ajout : un carré libre ou déjà choisi ; en suppression : un carré gardé ou déjà choisi.
      // Un carré en attente ou en cours ne se choisit pas une seconde fois.
      const allowed = m === 'add' ? ['none', 'picked'] : ['stored', 'dropping']
      if (!allowed.includes(now.get(key) ?? 'none')) return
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
    const source = instance?.getSource('grid')
    if (source) source.setData(gridFor(viewOf(instance), states) ?? EMPTY)
  })

  const switchMode = (next) => {
    setMode(next)
    setPicked(new Set())
  }

  /** Tous les carrés visibles qu'on peut prendre (ou retirer) dans ce mode. */
  const pickVisible = () => {
    const want = mode === 'add' ? 'none' : 'stored'
    const keys = (visible ?? []).filter((key) => picked.has(key) || (states.get(key) ?? 'none') === want)
    setPicked(new Set(keys.slice(0, MAX_PICK)))
  }

  async function run() {
    const keys = [...picked]
    setPicked(new Set())
    if (mode === 'remove') {
      for (const key of keys) await removeZone(...parseKey(key), dropZoneOnDevice)
      const left = storedZones()
      setZones(left)
      if (!left.length) setMode('add')
      return
    }
    enqueueZones(keys, offlineStyleFor(mapStyle))
    onStart?.('download')
  }

  // Relu à chaque rendu : le journal change à chaque carré fini.
  const total = zonesBytes()
  // Ce qu'on a mesuré ici prédit mieux qu'une constante : les carrés voisins se ressemblent.
  const perZone = zones.length ? total / zones.length : GUESS_BYTES
  const running = Boolean(queue.busy)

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
            <h2>{offer ? t('Garder la zone de la boucle ?') : t('Télécharger une zone')}</h2>
            <p className="muted small">
              {offer
                ? tn(
                    'Elle passe par {n} carré pas encore téléchargé. Gardé, la carte et le recalcul tiennent sans réseau.',
                    'Elle passe par {n} carrés pas encore téléchargés. Gardés, la carte et le recalcul tiennent sans réseau.',
                    offer.keys.length,
                  )
                : t('Fond de carte, rues et relief : de quoi trouver une boucle sans réseau.')}
            </p>
          </div>
          <button className="mapsheet__close" onClick={onClose} aria-label={t('Fermer')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        {!offer && <div className="seg">
          <button aria-pressed={mode === 'add'} onClick={() => switchMode('add')}>{t('Télécharger')}</button>
          {/* Pas de suppression pendant un téléchargement : le carré en cours
              s'inscrirait au journal juste après avoir été retiré. */}
          <button aria-pressed={mode === 'remove'} disabled={running || !zones.length} onClick={() => switchMode('remove')}>{t('Supprimer')}</button>
        </div>}

        <div className="mapsheet__preview zonesheet__map" ref={host}>
          {visible === null ? (
            <div className="zonesheet__hint">{t('Rapproche-toi pour voir les carrés')}</div>
          ) : (
            <button className="zonesheet__all" onClick={pickVisible}>{t('Tout ce qui est visible')}</button>
          )}
        </div>

        {running ? (
          <div className="zonesheet__progress" role="status">
            <div className="zonesheet__row">
              <span>{t('Carré {i} sur {n}', { i: Math.min(queue.total, queue.done + 1), n: queue.total })}</span>
              <span>{Math.round(queue.busy.fraction * 100)} %</span>
            </div>
            <div className="zonesheet__bar"><span style={{ width: `${queue.busy.fraction * 100}%` }} /></div>
            <p className="muted small">{t('Tu peux fermer cet écran : le téléchargement continue.')}</p>
            {queue.queue.length > 0 && (
              <button className="btn btn--ghost" onClick={cancelQueue}>{t('Annuler les carrés en attente')}</button>
            )}
          </div>
        ) : offer ? null : (
          <p className="muted small">
            {mode === 'add' ? t('Touche les carrés à garder, d\'environ 13 km de côté.') : t('Touche les carrés verts à supprimer.')}
          </p>
        )}
        {queue.error && <p className="small zonesheet__error">{queue.error}</p>}

        <div className="zonesheet__foot">
          <div className="small muted">
            {zones.length > 0 && (
              <div>{tn('{n} carré gardé · {size}', '{n} carrés gardés · {size}', zones.length, { size: formatBytes(total) })}</div>
            )}
            {free !== null && <div>{t('Libre : {size}', { size: formatBytes(free) })}</div>}
          </div>
          {offer ? (
            <>
              <button className="btn btn--primary" onClick={picked.size ? run : () => onStart('skip')}>
                {picked.size
                  ? t('Télécharger et partir · ≈ {size}', { size: formatBytes(picked.size * perZone) })
                  : t('Partir')}
              </button>
              {picked.size > 0 && (
                <button className="btn btn--ghost" onClick={() => onStart('skip')}>{t('Partir sans télécharger')}</button>
              )}
              <button className="zonesheet__never" onClick={() => onStart('never')}>{t('Ne plus me le proposer')}</button>
            </>
          ) : (
          <button className={`btn btn--primary${mode === 'remove' ? ' zonesheet__danger' : ''}`} disabled={!picked.size} onClick={run}>
            {mode === 'remove'
              ? t('Supprimer ({n})', { n: picked.size })
              : picked.size
                ? tn('Télécharger {n} carré · ≈ {size}', 'Télécharger {n} carrés · ≈ {size}', picked.size, { size: formatBytes(picked.size * perZone) })
                : t('Télécharger')}
          </button>
          )}
        </div>
      </div>
    </div>,
    document.getElementById('root') ?? document.body,
  )
}
