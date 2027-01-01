import { useMemo, useRef, useState } from 'react'
import { haversine, km, profileRange, surfaceLabel, unitWords } from './format'
import { unitLabel, unitM } from './units'
import { isWatched, streetKind } from './stretches'

import { t } from './i18n'
/**
 * Le relief de la boucle, sur l'axe de la distance : bleu, comme le tracé sur la
 * carte, et jaune ou rouge là où l'on longe une route. Les deux se lisent
 * ensemble — savoir qu'il y a 200 m de route ne sert à rien tant qu'on ignore
 * *où*. En parcourant le profil du doigt, le point s'allume sur la carte, et la
 * fiche s'efface autour (`.strip--live`, dans `09-sheet.css`) : elle le couvrait.
 */

const W = 1000
const H = 100

/** Le dessin seul : sous les vignettes en petit, dans la fiche en grand. */
function Drawing({ model, children }) {
  return (
    <>
      {model.hasElevation && <path d={`${model.line} L${W},${H} L0,${H}Z`} className="strip__area" />}
      <path d={model.line} className="strip__line" vectorEffect="non-scaling-stroke" />
      {model.watched.map((w) => (
        <path key={w.from} d={w.d} className={`strip__watch k-${w.kind}`} vectorEffect="non-scaling-stroke" />
      ))}
      {children}
    </>
  )
}

// Au-delà, on sait dans quel sens va le doigt.
const SLIDE_PX = 8

/**
 * Le relief en petit. Le doigt qui glisse de côté le parcourt, comme dans la fiche :
 * un testeur cherchait ce geste ici, et ne l'a pas trouvé plus bas. Celui qui monte
 * reste à la fiche, qui s'ouvre (`useSheetDrag`) : le sens se décide une fois par geste.
 */
export function MiniProfile({ route, onScrub, sport = 'run' }) {
  const [cursor, setCursor] = useState(null)
  const finger = useRef(null)
  const model = useMemo(() => build(route, sport), [route, sport])
  if (!model) return null

  const move = (e) => {
    const f = finger.current
    if (!f) return
    if (!f.along) {
      const [dx, dy] = [Math.abs(e.clientX - f.x), Math.abs(e.clientY - f.y)]
      if (Math.max(dx, dy) < SLIDE_PX) return
      if (dy >= dx) {
        finger.current = null
        return
      }
      f.along = true
    }
    // La fiche suit le même doigt : sans ça, elle s'ouvrait sous un pouce qui dérive.
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    const dist = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * model.total
    setCursor(dist)
    onScrub?.(coordAt(model, dist))
  }
  const clear = () => {
    if (finger.current?.along) {
      setCursor(null)
      onScrub?.(null)
    }
    finger.current = null
  }

  return (
    <div
      className={`ministrip ${cursor === null ? '' : 'ministrip--live'}`}
      onPointerDown={(e) => {
        finger.current = { x: e.clientX, y: e.clientY, along: false }
      }}
      onPointerMove={move}
      onPointerUp={clear}
      onPointerCancel={clear}
      aria-hidden="true"
    >
      {cursor !== null && <p>{describe(model, cursor)}</p>}
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="strip__svg strip__svg--mini">
        <Drawing model={model}>
          {cursor !== null && (
            <line x1={model.x(cursor)} x2={model.x(cursor)} y1="0" y2={H} className="strip__cursor" vectorEffect="non-scaling-stroke" />
          )}
        </Drawing>
      </svg>
    </div>
  )
}

const KIND_LABELS = { sure: 'sans voitures', calme: 'rue calme', axe: 'route passante', route: 'autre route' }

export default function RouteStrip({ route, onScrub, sport = 'run' }) {
  const [cursor, setCursor] = useState(null)
  const svgRef = useRef(null)
  const model = useMemo(() => build(route, sport), [route, sport])
  if (!model) return null

  const locate = (clientX) => {
    const rect = svgRef.current.getBoundingClientRect()
    const dist = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * model.total
    setCursor(dist)
    onScrub?.(coordAt(model, dist))
  }
  const clear = () => {
    setCursor(null)
    onScrub?.(null)
  }

  return (
    <section className={`strip ${cursor === null ? '' : 'strip--live'}`}>
      <h3 className="sheet__h">
        {t('Relief')}
        <span>
          {cursor !== null
            ? describe(model, cursor)
            : model.hasElevation
              ? t('de {low} à {high} m', { low: Math.round(model.low), high: Math.round(model.high) })
              : t('altitude indisponible')}
        </span>
      </h3>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="strip__svg"
        onTouchStart={(e) => locate(e.touches[0].clientX)}
        onTouchMove={(e) => locate(e.touches[0].clientX)}
        onTouchEnd={clear}
        // Un geste repris par iOS — un appel, le centre de contrôle — ne finit
        // pas par `touchend` : sans ça, la fiche resterait effacée.
        onTouchCancel={clear}
        role="img"
        aria-label={t('Profil du parcours sur {v1} {unit}', { v1: km(model.total, 1), unit: unitWords() })}
      >
        <Drawing model={model}>
          {cursor !== null && (
            <line x1={model.x(cursor)} x2={model.x(cursor)} y1="0" y2={H} className="strip__cursor" vectorEffect="non-scaling-stroke" />
          )}
        </Drawing>
      </svg>
      <div className="strip__ticks" aria-hidden="true">
        {model.ticks.map((n) => (
          <span key={n} style={{ left: `${((n * unitM()) / model.total) * 100}%` }}>
            {n === 0 ? t('départ') : `${n} ${unitLabel()}`}
          </span>
        ))}
      </div>
    </section>
  )
}

// --- modèle ----------------------------------------------------------------

function build(route, sport) {
  if (!route?.geometry?.length) return null

  // Distance cumulée le long de la géométrie : c'est elle qui relie une
  // position sur le profil à un point sur la carte.
  const cum = [0]
  for (let i = 1; i < route.geometry.length; i += 1) {
    cum.push(cum[i - 1] + haversine(route.geometry[i - 1], route.geometry[i]))
  }
  const total = cum[cum.length - 1] || route.distance_m || 1
  const hasElevation = route.elevation_profile?.length > 1
  // Sans altitude, une ligne droite : les passages à surveiller y gardent leur place.
  const points = hasElevation ? route.elevation_profile : [{ dist_m: 0, ele_m: 0 }, { dist_m: total, ele_m: 0 }]
  const heights = points.map((p) => p.ele_m)
  const [lo, hi] = profileRange(heights)

  const x = (d) => (d / total) * W
  // Huit unités en haut, six en bas : l'épaisseur du trait ne se coupe pas au bord.
  const y = (e) => 8 + (1 - (e - lo) / (hi - lo)) * (H - 14)
  const at = (d) => `${x(d).toFixed(1)},${y(heightAt(points, d)).toFixed(1)}`

  const bands = []
  const watched = []
  let along = 0
  for (const seg of route.segments || []) {
    const to = along + seg.length_m
    const kind = streetKind(seg, sport)
    bands.push({ to, kind })
    if (isWatched(kind)) {
      const last = watched.at(-1)
      if (last?.kind === kind && last.to === along) last.to = to
      else watched.push({ kind, from: along, to })
    }
    along = to
  }
  for (const w of watched) {
    const inside = points.filter((p) => p.dist_m > w.from && p.dist_m < w.to).map((p) => p.dist_m)
    w.d = `M${[w.from, ...inside, Math.min(w.to, total)].map(at).join(' L')}`
  }

  const units = total / unitM()
  const step = [1, 2, 5, 10, 20, 50, 100].find((n) => units / n <= 4.5) ?? 100
  const ticks = []
  // Le dernier repère tient tout entier avant le bord droit.
  for (let n = 0; n <= units * 0.96; n += step) ticks.push(n)

  return {
    total,
    cum,
    geometry: route.geometry,
    points,
    hasElevation,
    low: Math.min(...heights),
    high: Math.max(...heights),
    x,
    line: `M${points.map((p) => `${x(p.dist_m).toFixed(1)},${y(p.ele_m).toFixed(1)}`).join(' L')}`,
    bands,
    watched,
    ticks,
  }
}

function heightAt(points, d) {
  const i = points.findIndex((p) => p.dist_m >= d)
  if (i <= 0) return points[i === 0 ? 0 : points.length - 1].ele_m
  const [a, b] = [points[i - 1], points[i]]
  return a.ele_m + ((b.ele_m - a.ele_m) * (d - a.dist_m)) / (b.dist_m - a.dist_m || 1)
}

function coordAt(model, dist) {
  const { cum, geometry } = model
  let lo = 0
  let hi = cum.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (cum[mid] < dist) lo = mid + 1
    else hi = mid
  }
  return geometry[lo]
}

/** « 4,42 km · 268 m · route passante · bitume » : ce qu'il y a sous le doigt. */
function describe(model, dist) {
  const near = model.points.reduce((a, b) => (Math.abs(b.dist_m - dist) < Math.abs(a.dist_m - dist) ? b : a))
  const kind = (model.bands.find((b) => dist <= b.to) ?? model.bands.at(-1))?.kind
  return [
    `${km(dist, 1)} ${unitLabel()}`,
    model.hasElevation ? `${Math.round(heightAt(model.points, dist))} m` : null,
    kind ? t(KIND_LABELS[kind]) : null,
    near.surface && near.surface !== 'unknown' ? surfaceLabel(near.surface) : null,
  ]
    .filter(Boolean)
    .join(' · ')
}
