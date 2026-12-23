import { useMemo } from 'react'
import { RunSheet } from './RunPanel.jsx'
import { profileRange } from './format'
import { unitLabel, unitM } from './units'

import { t } from './i18n'
/**
 * Le dénivelé prévu, ouvert en pleine sortie.
 *
 * La question qu'on se pose en courant n'est pas « combien de dénivelé en
 * tout » — on l'a lu avant de partir — mais « est-ce que ça monte encore ? ».
 * D'où le repère de là où l'on est, et ce qui reste à grimper.
 */

const W = 350
const H = 128
// En haut, la place d'écrire le point culminant ; en bas, les kilomètres.
const PAD = { top: 30, right: 10, bottom: 24, left: 10 }

export default function ElevationSheet({ route, along, onClose }) {
  const model = useMemo(() => build(route?.elevation_profile), [route])
  if (!model) return null

  const here = Math.max(0, Math.min(model.total, along ?? 0))
  const hereX = x(model, here)
  const hereEle = eleAt(model, here)
  // Ramené au dénivelé annoncé : le total, lui, se calcule sur un profil lissé,
  // et « il reste 76 m à monter » sur un parcours de 71 m ne se lirait pas.
  const whole = climbAfter(model, 0)
  const left = route.ascent_m != null && whole > 0 ? (climbAfter(model, here) * route.ascent_m) / whole : climbAfter(model, here)

  const [top, topEle] = model.points.reduce((a, p) => (p[1] > a[1] ? p : a))
  const step = kmStep(model.total / unitM())
  const labels = Array.from({ length: Math.floor(model.total / unitM() / step) }, (_, i) => (i + 1) * step)
  const done = clip(model, 0, here)
  const ahead = clip(model, here, model.total)

  return (
    <RunSheet title={t('Encore à monter')} onClose={onClose}>
      <div className="figs">
        <p className="figs__big">
          <b>+{Math.round(left)}</b>
          <span>{t('mètres')}</span>
        </p>
        <div className="figs__small">
          <p>
            <b>{route.ascent_m != null ? `+${Math.round(route.ascent_m)} m` : '—'}</b>
            <span>{t('en tout')}</span>
          </p>
          <p>
            <b>{route.descent_m != null ? `−${Math.round(route.descent_m)} m` : '—'}</b>
            <span>{t('de descente')}</span>
          </p>
        </div>
      </div>
      <svg className="climbs" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('Profil altimétrique')}>
        <path d={`${ahead}V${H - PAD.bottom}H${hereX.toFixed(1)}Z`} className="climbs__fill" />
        <path d={done} className="climbs__line climbs__line--done" />
        <path d={ahead} className="climbs__line" />
        <text x={Math.min(W - 26, Math.max(26, x(model, top)))} y={y(model, topEle) - 12} textAnchor="middle" className="climbs__top">{Math.round(topEle)} m</text>
        <text x={0} y={H - 3} className="climbs__tick">{t('départ')}</text>
        {labels.map((n) => (
          <text key={n} x={x(model, n * unitM())} y={H - 3} textAnchor={x(model, n * unitM()) > W - 20 ? 'end' : 'middle'} className="climbs__tick">{n} {unitLabel()}</text>
        ))}
        <circle cx={hereX} cy={y(model, hereEle)} r="9" className="climbs__dot" />
        <circle cx={hereX} cy={y(model, hereEle)} r="4.5" className="climbs__here" />
      </svg>
    </RunSheet>
  )
}

/** Trois ou quatre bornes sous le profil, à des kilomètres ronds. */
const kmStep = (total) => [1, 2, 5, 10, 20, 50].find((s) => total / s <= 4) ?? 100

/** Le profil entre deux distances, en tracé SVG. */
function clip(model, from, to) {
  const inside = model.points.filter(([d]) => d > from && d < to)
  return `M${[[from, eleAt(model, from)], ...inside, [to, eleAt(model, to)]].map(([d, e]) => `${x(model, d).toFixed(1)},${y(model, e).toFixed(1)}`).join('L')}`
}

function build(profile) {
  if (!profile || profile.length < 2) return null
  const points = profile.map((p) => [p.dist_m, p.ele_m])
  const total = points[points.length - 1][0] || 1
  // Le même axe que la bande de parcours, avant le départ : la boucle ne doit
  // pas changer d'allure entre l'écran qui la propose et celui qui la suit.
  const [min, max] = profileRange(points.map((p) => p[1]))
  return { points, total, min, max }
}

const x = (m, d) => PAD.left + (d / m.total) * (W - PAD.left - PAD.right)
const y = (m, e) => PAD.top + (1 - (e - m.min) / (m.max - m.min)) * (H - PAD.top - PAD.bottom)

function eleAt(model, d) {
  const pts = model.points
  for (let i = 1; i < pts.length; i += 1) {
    if (pts[i][0] >= d) {
      const [d0, e0] = pts[i - 1]
      const [d1, e1] = pts[i]
      const t = d1 > d0 ? (d - d0) / (d1 - d0) : 0
      return e0 + (e1 - e0) * t
    }
  }
  return pts[pts.length - 1][1]
}

/** Les mètres de montée encore devant. */
function climbAfter(model, d) {
  let total = 0
  let previous = eleAt(model, d)
  for (const [dist, ele] of model.points) {
    if (dist <= d) continue
    if (ele > previous) total += ele - previous
    previous = ele
  }
  return total
}
