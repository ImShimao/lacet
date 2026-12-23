/**
 * La marque Lacet : un fil qui entre à gauche, fait sa boucle, passe par-dessus
 * lui-même et ressort à droite. Elle se dessine dans un carré de 64, et sert à
 * l'app, à son ouverture et aux icônes d'iOS (`scripts/make-icons.mjs`).
 */

import { LOGOS } from './logos'
import { isNative } from './platform'
import { load, save } from './storage'

// Le fil déborde du carré des deux côtés : l'ouverture le fait traverser l'écran.
export const IN = 'M-60 52.5H-10C20 52.5 47.5 46 47.5 27A15.5 15.5 0 0 0 32 11.5'
export const OUT = 'M34 11.63A15.5 15.5 0 0 0 16.5 27C16.5 46 44 52.5 74 52.5H124'
export const LOOP = 'M21 46C10 34 14 15 28 12C41 9 55 18 51 31C48 41 41 40 39 47C37 55 27 55 21 46'

/** Le logo choisi, ou celui de Lacet. */
export const getLogo = () => LOGOS.find((l) => l.key === load().logo) ?? LOGOS[0]

/** Met l'icône d'iOS au logo choisi : après un choix, une restauration, un effacement. */
export async function syncIcon() {
  if (!isNative()) return
  const { key } = getLogo()
  await (await import('./native')).setAppIcon(key === LOGOS[0].key ? null : `Logo-${key}`)
}

export function setLogo(key) {
  save({ logo: key })
  syncIcon()
}

/** Le dessin seul, sans son fond. */
export function Mark({ logo }) {
  const { ink, line } = logo
  if (logo.mark === 'boucle') {
    return (
      <g transform="translate(-1 -1.3) scale(1.02)" fill="none">
        <path className="mark__loop" d={LOOP} pathLength="1" stroke={line} strokeWidth="7.4" />
        <g className="mark__dot">
          <circle cx="21" cy="46" r="8.6" fill={ink} />
          <circle cx="21" cy="46" r="6.2" fill="#fff" />
        </g>
      </g>
    )
  }
  return (
    <g fill="none" stroke={line} strokeWidth="10.4">
      <path className="mark__in" d={IN} pathLength="1" />
      {/* Le filet qui sépare les deux brins, au croisement seulement : plus haut, il entaillerait la boucle. */}
      <svg x="-60" y="38.5" width="184" height="40" viewBox="-60 38.5 184 40">
        <path className="mark__out" d={OUT} pathLength="1" stroke={ink} strokeWidth="16" />
      </svg>
      <path className="mark__out" d={OUT} pathLength="1" />
    </g>
  )
}

/** Le logo dans son carré, comme sur l'écran d'accueil. */
export default function Logo({ size = 40, className = '', logo = getLogo() }) {
  return (
    <svg className={`logo ${className}`} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill={logo.ink} />
      <Mark logo={logo} />
    </svg>
  )
}
