/**
 * Les dessins des choix : ce qu'on aura sous les pieds, combien ça monte, la
 * forme de la boucle, ce qu'on évite. Un dessin se lit plus vite qu'une phrase,
 * et sans la traduire. Décoratifs pour un lecteur d'écran : le mot est à côté.
 *
 * Les couleurs sont dans `28-ask.css` (`--pic-…`), une par thème.
 */
import { Fragment } from 'react'

const LACE = 'var(--pic-lace)'
const SOFT = 'var(--pic-soft)'
const DOT = 'var(--pic-dot)'
const round = { strokeLinecap: 'round', strokeLinejoin: 'round' }

const Lace = ({ d, dots = false }) => <path d={d} fill="none" stroke={LACE} strokeWidth="4.5" strokeDasharray={dots ? '.1 8.5' : undefined} {...round} />
const Trees = ({ at }) =>
  at.map(([x, y, r]) => (
    <Fragment key={`${x},${y}`}>
      <circle cx={x} cy={y} r={r} fill="var(--pic-tree)" />
      <circle cx={x - r * 0.25} cy={y - r * 0.3} r={r * 0.5} fill="var(--pic-leaf)" />
    </Fragment>
  ))
const Blocks = ({ at }) => (
  <g fill="var(--pic-block)">
    {at.map(([x, y, w, h]) => <rect key={`${x},${y}`} x={x} y={y} width={w} height={h} rx="2" />)}
  </g>
)

const GROUNDS = {
  road: (
    <>
      <path d="M30-4v74M82-4v74" stroke="var(--pic-street)" strokeWidth="6" />
      <Blocks at={[[5, 5, 18, 17], [38, 4, 15, 15], [58, 6, 16, 12], [90, 4, 15, 15], [5, 50, 18, 14], [38, 47, 14, 16], [58, 48, 16, 14], [90, 44, 15, 19]]} />
      <path d="M-6 37C24 37 34 32 56 31s36-2 62-7" fill="none" stroke="var(--pic-road)" strokeWidth="14" />
      <Lace d="M-6 37C24 37 34 32 56 31s36-2 62-7" />
    </>
  ),
  mixed: (
    <>
      <path d="M57-2c-9 20 7 44-5 72h60V-2z" fill="var(--pic-wood)" />
      <path d="M26-4v74" stroke="var(--pic-street)" strokeWidth="6" />
      <Blocks at={[[4, 6, 15, 17], [33, 5, 14, 15], [4, 48, 15, 15], [33, 48, 13, 14]]} />
      <Trees at={[[70, 11, 7], [84, 17, 5.5], [100, 9, 8], [69, 57, 6.5], [87, 58, 8], [102, 52, 6]]} />
      <path d="M-6 38C16 38 30 36 53 35" fill="none" stroke="var(--pic-road)" strokeWidth="14" />
      <Lace d="M-6 38C16 38 30 36 54 35" />
      <Lace d="M63 34.5C78 32 88 40 116 31" dots />
    </>
  ),
  trail: (
    <>
      <rect width="110" height="68" fill="var(--pic-wood)" />
      <path d="M-4 14C20 4 34 24 58 13S96 4 116 14M-4 62c24-10 44 6 66-3s36-7 54-1" fill="none" stroke="var(--pic-path)" strokeWidth="2" />
      <Trees at={[[12, 12, 7.5], [32, 7, 5.5], [56, 10, 7], [98, 13, 8], [13, 58, 7], [40, 61, 6], [71, 59, 7.5], [100, 55, 6.5], [79, 8, 5]]} />
      <Lace d="M-6 45C10 45 14 27 28 27s10 20 25 20 12-21 27-21 14 17 36 15" dots />
    </>
  ),
}

/** Route, mixte, sentier : une rue entre des maisons, ou des pointillés sous les arbres. */
export const GroundPic = ({ surface }) => (
  <svg viewBox="0 0 110 68" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="110" height="68" fill="var(--pic-ground)" />
    {GROUNDS[surface] ?? GROUNDS.mixed}
  </svg>
)

const CURVES = {
  flat: 'M0 36C20 35 38 37.5 58 35.5S94 37 110 35.5',
  rolling: 'M0 36C12 36 16 22 28 22s16 13 27 11 17-17 29-16 15 15 26 14',
  hilly: 'M0 41C10 40 17 11 29 9s13 24 23 22S66 5 79 4s17 32 31 33',
}

/** Plat, vallonné, côtes : le profil qu'on aura. */
export const ReliefPic = ({ relief }) => (
  <svg viewBox="0 0 110 48" preserveAspectRatio="none" aria-hidden="true">
    <path d={`${CURVES[relief]} V48 H0Z`} fill={LACE} fillOpacity=".16" />
    <path d={CURVES[relief]} fill="none" stroke={LACE} strokeWidth="3.5" vectorEffect="non-scaling-stroke" />
  </svg>
)

const TRIPS = {
  oneway: <path d="M12 32 64 12" />,
  stretch: <path d="M12 32c4-28 22-32 26-14s-4 24 8 22S52 14 64 12" />,
  round: (
    <>
      <path d="M12 32C22 12 44 4 64 12" />
      <path d="M64 12C58 32 34 42 12 32" stroke={SOFT} />
    </>
  ),
}

/** Au plus court, plus long, aller-retour. */
export const TripPic = ({ kind }) => (
  <svg width="76" height="44" viewBox="0 0 76 44" aria-hidden="true">
    <g fill="none" stroke={LACE} strokeWidth="5" {...round}>{TRIPS[kind]}</g>
    <circle cx="12" cy="32" r="6" fill={DOT} />
    <circle cx="64" cy="12" r="5" fill="var(--surface-2)" stroke={DOT} strokeWidth="3.5" />
  </svg>
)

const RING = 'M32 53C14 52 8 32 17 19s27-11 34 2 1 33-19 32z'
const SHAPES = {
  auto: { paths: ['M32 52C12 50 8 28 20 17s30-6 33 9-4 27-21 26z'], at: [32, 52], text: ['?', 40, 22], dots: true },
  loop: { paths: [RING], at: [32, 53] },
  stretched: { paths: ['M12 53c-5-9 6-17 13-25S44 6 52 11s-1 16-8 24-26 27-32 18z'], at: [12, 53] },
  eight: { paths: ['M32 32C24 14 8 10 7 22s14 14 25 10z', 'M32 32c8 18 24 22 25 10S43 28 32 32z'], at: [32, 32] },
  clover: { paths: ['M32 36C22 26 22 8 32 8s10 18 0 28z', 'M32 36c13-4 27 5 24 14s-19 0-24-14z', 'M32 36c-5 14-21 23-24 14s11-18 24-14z'], at: [32, 36] },
  laps: { paths: [RING], at: [32, 53], text: ['×2', 39.5, 19] },
}

/** La forme de la boucle, depuis le départ (le point). `laps` : le nombre écrit au milieu. */
export function ShapePic({ form, laps = 2, size = 58 }) {
  const { paths, at, text, dots } = SHAPES[form] ?? SHAPES.auto
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      {paths.map((d, i) => <path key={d} d={d} fill="none" stroke={i ? SOFT : LACE} strokeWidth="5" strokeDasharray={dots ? '.1 9' : undefined} {...round} />)}
      {text && (
        <text x="32" y={text[1]} textAnchor="middle" fontWeight="750" fontSize={text[2]} fill={DOT}>{form === 'laps' ? `×${laps}` : text[0]}</text>
      )}
      <circle cx={at[0]} cy={at[1]} r="5.5" fill={DOT} />
    </svg>
  )
}

const FORBIDDEN = {
  steps: <path d="M3 20h5v-4h5v-4h5V8h3" />,
  unlit: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  known: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3.5 3.5V8H8" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
}

/** Ce qu'on refuse, en panneau d'interdiction : rouge et barré quand on l'évite, gris sinon. */
export function ForbidSign({ name, on = false, size = 62 }) {
  const ink = on ? 'var(--sign-ink)' : 'var(--sign-off-ink)'
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill={on ? 'var(--sign-red)' : 'var(--sign-off)'} />
      <circle cx="32" cy="32" r="22.5" fill={on ? 'var(--sign-white)' : 'var(--sign-off-face)'} />
      {name !== 'lights' && (
        <g transform="translate(16.5 16.5) scale(1.29)" fill="none" stroke={ink} strokeWidth="2.3" {...round}>{FORBIDDEN[name]}</g>
      )}
      {on && <path d="m15.5 15.5 33 33" stroke="var(--sign-red)" strokeWidth="5.5" />}
      {/* Le feu passe devant la barre : dessous, ses trois lampes ne se voyaient plus. */}
      {name === 'lights' && (
        <>
          <rect x="22" y="12.5" width="20" height="39" rx="7" fill={ink} stroke={on ? 'var(--sign-white)' : 'var(--sign-off-face)'} strokeWidth="3" />
          {['--risk-vivid', '--caution-vivid', '--safe-vivid'].map((c, i) => <circle key={c} cx="32" cy={21 + i * 11} r="4.2" fill={on ? `var(${c})` : 'var(--sign-off-face)'} />)}
        </>
      )}
    </svg>
  )
}

/** Le panneau bleu des piétons : les voies sans voitures. */
export const WalkSign = ({ size = 38 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="29" fill="var(--sign-blue)" />
    <path d="M32.5 26v12M32.5 38 26 51.5M32.5 38l7 13M24 35.5l8.5-9.5 8 8.5" fill="none" stroke="var(--sign-white)" strokeWidth="5.2" {...round} />
    <circle cx="33" cy="15.5" r="5" fill="var(--sign-white)" />
  </svg>
)

/** Le panneau « 80 » : ce que juge la note. */
export const SpeedSign = ({ size = 38 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="29" fill="var(--sign-red)" />
    <circle cx="32" cy="32" r="22" fill="var(--sign-white)" />
    <text x="32" y="41" textAnchor="middle" fontWeight="800" fontSize="25" letterSpacing="-1.5" fill="var(--sign-ink)">80</text>
  </svg>
)

/** Le côté où part la boucle : un quartier bleu, ou le cercle entier sans choix. `deg` : le cap. */
export function SidePic({ deg = null, size = 44 }) {
  const at = (a) => `${(22 + 18 * Math.sin((a * Math.PI) / 180)).toFixed(1)} ${(22 - 18 * Math.cos((a * Math.PI) / 180)).toFixed(1)}`
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r="18" fill="none" stroke={deg == null ? LACE : 'var(--sign-off)'} strokeWidth="3.5" />
      {deg != null && <path d={`M22 22 ${at(deg - 45)}A18 18 0 0 1 ${at(deg + 45)}z`} fill={LACE} />}
      <circle cx="22" cy="22" r="4.5" fill={DOT} />
    </svg>
  )
}

const RUN_SIGNS = {
  // Un passage fermé : le sens interdit, qu'on lit sans lire.
  closed: (
    <>
      <circle cx="32" cy="32" r="29" fill="var(--sign-red)" />
      <rect x="14" y="26.5" width="36" height="11" rx="2.5" fill="var(--sign-white)" />
    </>
  ),
  works: (
    <>
      <path d="M28.2 6h7.6a3 3 0 0 1 2.9 2.2L49.5 49h-35L25.3 8.2A3 3 0 0 1 28.2 6z" fill="var(--sign-cone)" />
      <path d="M22.7 18h18.6l2.4 9H20.3zM18.4 34.5h27.2l2.2 8.5H16.2z" fill="var(--sign-white)" />
      <rect x="6" y="48" width="52" height="9.5" rx="3.5" fill="var(--sign-cone)" />
    </>
  ),
  danger: (
    <>
      <path d="M32 9 57 53H7z" fill="var(--sign-white)" stroke="var(--sign-red)" strokeWidth="8" strokeLinejoin="round" />
      <rect x="29" y="23.5" width="6" height="16" rx="3" fill="var(--sign-ink)" />
      <circle cx="32" cy="45.5" r="3.5" fill="var(--sign-ink)" />
    </>
  ),
  private: (
    <>
      <rect x="3" y="3" width="58" height="58" rx="15" fill="var(--sign-plate)" />
      <path d="M22.5 30v-6.5a9.5 9.5 0 0 1 19 0V30" fill="none" stroke="var(--sign-ink)" strokeWidth="5.5" />
      <rect x="15.5" y="28.5" width="33" height="23.5" rx="5.5" fill="var(--sign-ink)" />
      <circle cx="32" cy="38" r="3.7" fill="var(--sign-plate)" />
      <rect x="30.2" y="39" width="3.6" height="7.5" rx="1.8" fill="var(--sign-plate)" />
    </>
  ),
  // Une chaussure au-dessus de l'eau et de la boue.
  impassable: (
    <>
      <rect x="3" y="3" width="58" height="58" rx="15" fill="var(--sign-mud)" />
      <path d="M12.5 13.5c3 2.3 7.3 2.5 11 .6l1.3-.7c1 2.4 2.5 4.4 4.7 5.9l5.5 3.9c2.7 1.9 5.7 2.9 9 3.2 5 .5 8.3 2.7 8.3 7.1v2.5a2.5 2.5 0 0 1-2.5 2.5H13.5a2.5 2.5 0 0 1-2.5-2.5V15.5z" fill="var(--sign-white)" />
      <path d="m27 25.5 3.2-3.5M32 29l3.2-3.5" stroke="var(--sign-mud)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M10 49.5c3.7-4.3 7.3-4.3 11 0s7.3 4.3 11 0 7.3-4.3 11 0 7.3 4.3 11 0" fill="none" stroke="var(--sign-white)" strokeWidth="4.8" {...round} />
    </>
  ),
  // Un coureur au bord, une voiture en face : on va longer une route.
  road: (
    <>
      <rect x="3" y="3" width="58" height="58" rx="15" fill="var(--sign-yellow)" />
      <g fill="var(--sign-yellow-ink)">
        <circle cx="16.5" cy="17.5" r="4" />
        <path d="M35 27.5 37.3 21a3.4 3.4 0 0 1 3.2-2.2h8a3.4 3.4 0 0 1 3.2 2.2L54 27.5a4.6 4.6 0 0 1 2.5 4.1V42a2 2 0 0 1-2 2h-20a2 2 0 0 1-2-2V31.6a4.6 4.6 0 0 1 2.5-4.1z" />
        <rect x="34" y="41" width="5.5" height="7" rx="2" />
        <rect x="49.5" y="41" width="5.5" height="7" rx="2" />
      </g>
      <g fill="var(--sign-yellow)">
        <path d="m38.6 27 1.7-4.4a1.2 1.2 0 0 1 1.1-.8h6.2a1.2 1.2 0 0 1 1.1.8l1.7 4.4z" />
        <circle cx="37.3" cy="35" r="2.2" />
        <circle cx="51.7" cy="35" r="2.2" />
      </g>
      <path d="M16.5 26.5V36M16.5 36 12 47M16.5 36l5 10.5M10.5 32.5l6-6 5.5 5.5" fill="none" stroke="var(--sign-yellow-ink)" strokeWidth="4.6" {...round} />
    </>
  ),
  report: (
    <>
      <path d="M32 10.5 57.5 54h-51z" fill="var(--sign-yellow)" stroke="var(--sign-yellow)" strokeWidth="9" strokeLinejoin="round" />
      <rect x="28.6" y="23" width="6.8" height="17" rx="3.4" fill="var(--sign-yellow-ink)" />
      <circle cx="32" cy="47.5" r="4" fill="var(--sign-yellow-ink)" />
    </>
  ),
  // Hors parcours : la ligne bleue, et le point du coureur à côté, comme sur la carte.
  stray: (
    <>
      <path d="M17 59V43c0-8.5 5-11 5-19.5V5" fill="none" stroke="var(--pic-lace)" strokeWidth="10" strokeLinecap="round" />
      <path d="M31 32h4" stroke="var(--text)" strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="50" cy="32" r="12" fill="var(--sign-white)" stroke="var(--line)" strokeWidth="1.5" />
      <circle cx="50" cy="32" r="7.3" fill="var(--sign-blue)" />
    </>
  ),
  // Traverser : le triangle quand rien ne protège, le carré bleu quand il y a un passage piéton.
  crossing: (
    <>
      <path d="M32 9.5 56.5 52.5h-49z" fill="var(--sign-white)" stroke="var(--sign-red)" strokeWidth="7" strokeLinejoin="round" />
      <circle cx="33" cy="23.5" r="3.3" fill="var(--sign-ink)" />
      <path d="M32.5 29v8M32.5 37 28 46M32.5 37l5 8.5M27 34l5.5-5 5 4.5" fill="none" stroke="var(--sign-ink)" strokeWidth="3.7" {...round} />
    </>
  ),
  zebra: (
    <>
      <rect x="3" y="3" width="58" height="58" rx="15" fill="var(--sign-blue)" />
      <circle cx="34" cy="13.5" r="4.5" fill="var(--sign-white)" />
      <path d="M33 21.5v11M33 32.5 26.5 43M33 32.5l6.5 10M25 29.5l8-8 7.5 6.5" fill="none" stroke="var(--sign-white)" strokeWidth="5" {...round} />
      <path d="M11 50h8M24 50h8M37 50h8M50 50h4" stroke="var(--sign-white)" strokeWidth="6" />
    </>
  ),
}

/** Les panneaux de la course : la forme et la couleur suffisent, on n'a pas à lire. */
export const RunSign = ({ name, size = 54 }) => (
  <svg className="sign" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">{RUN_SIGNS[name]}</svg>
)

// Pas de trottoir : le même danger, vu sur place.
RUN_SIGNS.nowalk = RUN_SIGNS.road
RUN_SIGNS.avoid = RUN_SIGNS.closed

const tree = (
  <>
    <path d="M49 9 58.5 26h-19zM49 20l11.5 18.5h-23z" fill="var(--sign-white)" />
    <path d="M49 37.5V47" stroke="var(--sign-white)" strokeWidth="5" {...round} />
  </>
)
const WAY_SIGNS = {
  light: (
    <>
      <rect x="20" y="8" width="24" height="48" rx="9" fill="var(--sign-ink)" />
      <circle cx="32" cy="18.5" r="5.6" fill="var(--sign-red)" />
      <circle cx="32" cy="32" r="5.6" fill="var(--sign-yellow)" />
      <circle cx="32" cy="45.5" r="5.6" fill="var(--sign-green)" />
    </>
  ),
  cycleway: (
    <g fill="none" stroke="var(--sign-white)" strokeWidth="4.2" {...round}>
      <circle cx="18" cy="41" r="9.5" />
      <circle cx="46" cy="41" r="9.5" />
      <path d="M18 41l8-15.5h14L46 41M26 25.5 32.5 41H18M32.5 41 40 25.5M22 22.5h7.5M40 25.5l-2.3-7h6.8" />
    </g>
  ),
  track: (
    <>
      <path d="M9 57C12 44 15 30 13.5 14M31 57C29 44 27 30 24.5 14" fill="none" stroke="var(--sign-white)" strokeWidth="5.5" {...round} />
      {tree}
    </>
  ),
  path: (
    <>
      <path d="M12 57c0-11 15-10 15-20.5C27 27 13 27 14.5 13" fill="none" stroke="var(--sign-white)" strokeWidth="5.8" strokeDasharray="5 9.6" {...round} />
      {tree}
    </>
  ),
  steps: <path d="M9 54h12V42h12V30h12V18h11" fill="none" stroke="var(--sign-white)" strokeWidth="6.5" {...round} />,
  // Un marcheur à côté d'une route : on longe la rue, on n'est pas dessus.
  beside: (
    <>
      <path d="M37 7h20v50H37z" fill="var(--sign-ink)" opacity=".55" />
      <path d="M37 7v50" stroke="var(--sign-white)" strokeWidth="4" />
      <path d="M48 12v8M48 28v8M48 44v8" stroke="var(--sign-white)" strokeWidth="3.6" {...round} />
      <circle cx="21" cy="14" r="4.8" fill="var(--sign-white)" />
      <path d="M20 23v13M20 36l-6 13M20 36l6.5 12M12.5 32l7.5-8 7 6" fill="none" stroke="var(--sign-white)" strokeWidth="4.8" {...round} />
    </>
  ),
}

/** Où mène le virage, en un dessin : posé dans le bandeau, à droite. */
export const WaySign = ({ name, size = 62 }) => (
  <svg className="way" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">{WAY_SIGNS[name]}</svg>
)
