/**
 * Les dessins de « Mon compte » et de Lacet+ : ce que fait un réglage, montré.
 *
 * Comme `Pictos.jsx`, aux mêmes couleurs (`--pic-…`, `--sign-…`), une par thème.
 * Décoratifs pour un lecteur d'écran : le mot est toujours à côté. Les boucles
 * sont inventées : aucune n'est la sortie de quelqu'un.
 */
import { useId } from 'react'
import Logo from './Logo.jsx'
import { LOGOS } from './logos'
import { dec } from './i18n'

const LACE = 'var(--pic-lace)'
const SOFT = 'var(--pic-soft)'
const DOT = 'var(--pic-dot)'
const BLOCK = 'var(--pic-block)'
const round = { strokeLinecap: 'round', strokeLinejoin: 'round' }
const Wire = ({ d, c = LACE, w = 4.5, dots }) => <path d={d} fill="none" stroke={c} strokeWidth={w} strokeDasharray={dots} {...round} />
/** Toi, sur la carte : un point blanc, le bleu dedans. */
const Me = ({ x, y, r = 8 }) => (
  <>
    <circle cx={x} cy={y} r={r} fill={DOT} />
    <circle cx={x} cy={y} r={r * 0.55} fill={LACE} />
  </>
)
const HOUSE = 'M4 11.5 12 4.5l8 7M6 10v9.5h12V10M10 19.5V14h4v5.5'
const DROP = 'M12 3.5s6 6.7 6 10.7a6 6 0 0 1-12 0c0-4 6-10.7 6-10.7z'
const FLAG = 'M6 21V4M6 5h12l-2.5 4L18 13H6'

const WAVE = [15, 8, 20, 13, 21, 9, 16]
const RUN_TILES = {
  voice: (
    <>
      <path d="M17 2h54a15 15 0 0 1 0 30H29l-10 11V32h-2A15 15 0 0 1 17 2z" fill={BLOCK} />
      {WAVE.map((h, i) => <rect key={i} x={17 + i * 8} y={17 - h / 2} width="4.6" height={h} rx="2.3" fill={LACE} />)}
      <Wire d="M91 10a13 13 0 0 1 0 14" c="var(--pic-road)" w="3.5" />
    </>
  ),
  run: ['M8 6v12M16 6v12', 'M20 12a8 8 0 1 1-2.4-5.7M20 3.5V8h-4.5', FLAG].map((d, i) => (
    <g key={d}>
      <circle cx={20 + i * 28} cy="22" r="18" fill={BLOCK} stroke="var(--surface-2)" strokeWidth="4" />
      <g transform={`translate(${10 + i * 28} 12) scale(.833)`}><Wire d={d} c={SOFT} w="2.4" /></g>
    </g>
  )),
  safety: (
    <>
      <circle cx="22" cy="22" r="21" fill="var(--sign-red)" />
      <text x="22" y="28" textAnchor="middle" fontWeight="800" fontSize="16.5" fill="var(--sign-white)">SOS</text>
      <path d="M52 12h30a8 8 0 0 1 8 8v8a8 8 0 0 1-8 8H64l-8 8v-8h-4z" fill={BLOCK} />
      <Wire d="m64 24 5 5 10-10" c={SOFT} w="3.5" />
    </>
  ),
}

/** Les quatre images de « En course », sur le sommaire. */
export function RunTilePic({ name }) {
  return (
    <svg width="96" height="50" viewBox="0 0 96 50" aria-hidden="true">
      {name === 'screen' ? (
        <>
          <text x="0" y="27" fontWeight="800" fontSize="31" letterSpacing="-1.7" fill={DOT}>{`9${dec()}8`}</text>
          <g fill={SOFT}><rect x="61" y="5" width="33" height="7.5" rx="3.7" /><rect x="61" y="19" width="24" height="7.5" rx="3.7" /></g>
          <Wire d="M3 42h88" c={BLOCK} w="6" />
          <Wire d="M3 42h52" w="6" />
          <circle cx="57" cy="42" r="6" fill={DOT} />
        </>
      ) : RUN_TILES[name]}
    </svg>
  )
}

/** Le disque rouge du SOS. */
export const SosPic = () => (
  <svg width="92" height="92" viewBox="0 0 92 92" aria-hidden="true">
    <circle cx="46" cy="46" r="45" fill="var(--sign-red)" />
    <text x="46" y="57" textAnchor="middle" fontWeight="800" fontSize="31" letterSpacing="-.5" fill="var(--sign-white)">SOS</text>
  </svg>
)

const AUTO = {
  // Hors de la boucle : l'ancien chemin en pointillés, le nouveau en bleu.
  reroute: (
    <>
      <Wire d="M4 50C18 50 22 16 46 16S72 40 78 44" c="var(--text-3)" w="5" dots=".1 9" />
      <Wire d="M22 40C30 66 58 66 78 44S94 26 100 20" w="5.5" />
      <Me x="22" y="40" />
    </>
  ),
  pause: (
    <>
      <rect x="16" y="8" width="26" height="56" rx="10" fill="var(--sign-ink)" />
      <circle cx="29" cy="21" r="7" fill="var(--sign-red)" />
      <circle cx="29" cy="36.5" r="6" fill="var(--sign-off)" />
      <circle cx="29" cy="51.5" r="6" fill="var(--sign-off)" />
      <Wire d="M64 22v28M82 22v28" c={DOT} w="9" />
    </>
  ),
  finish: (
    <>
      <Wire d="M4 58C24 58 26 34 48 34h8" w="5.5" />
      <circle cx="74" cy="34" r="20" fill={DOT} />
      <g transform="translate(60 20) scale(1.17)"><Wire d={HOUSE} c="var(--surface-2)" w="2.3" /></g>
    </>
  ),
  water: (
    <>
      <Wire d="M4 58C30 58 40 50 100 50" w="5.5" />
      <circle cx="60" cy="28" r="20" fill="var(--sign-blue)" />
      <g transform="translate(45 13) scale(1.25)"><Wire d={DROP} c="var(--sign-white)" w="2.2" /></g>
    </>
  ),
}

/** Ce que Lacet fait tout seul : la situation, pas une icône. */
export const AutoPic = ({ name }) => <svg width="96" height="66" viewBox="0 0 104 72" aria-hidden="true">{AUTO[name]}</svg>

// Le ciel et la rue ne changent pas avec le thème : il fait jour, ou nuit.
const Day = () => (
  <>
    <rect width="110" height="78" fill="#7fb4e8" />
    <circle cx="80" cy="24" r="11" fill="#ffe08a" />
    <path d="M0 62h110v16H0z" fill="#8fa39a" />
    <path d="M42 78 52 62h8l10 16z" fill="#e8edf0" />
  </>
)
const Night = () => (
  <>
    <rect width="110" height="78" fill="#141c33" />
    <path d="M88 15a11 11 0 1 0 8 17 9 9 0 0 1-8-17z" fill="#dfe8ff" />
    <path d="M0 62h110v16H0z" fill="#1d2836" />
    <path d="M42 78 52 62h8l10 16z" fill="#5d6b7a" />
    <path d="M26 78V31a6 6 0 0 1 12 0v3" fill="none" stroke="#7b8896" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M32 36h12l12 42H20z" fill="#ffd97a" fillOpacity=".32" />
    <circle cx="38" cy="36" r="4.5" fill="#ffe7a6" />
  </>
)

/** Deux images coupées en biais : « Auto », le jour et la nuit, le clair et le sombre. */
function Split({ w, h, first, second }) {
  const id = useId()
  return (
    <>
      {first}
      <clipPath id={id}><path d={`M${w} 0V${h}H0z`} /></clipPath>
      <g clipPath={`url(#${id})`}>{second}</g>
      <path d={`M${w} 0 0 ${h}`} stroke="var(--surface-2)" strokeWidth="3" />
    </>
  )
}
const Scene = ({ w = 110, h = 78, children }) => <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">{children}</svg>

/** Le moment de la sortie : `auto`, `day`, `night`. */
export const SkyPic = ({ kind }) => <Scene>{kind === 'day' ? <Day /> : kind === 'night' ? <Night /> : <Split w={110} h={78} first={<Day />} second={<Night />} />}</Scene>

const Car = ({ x, y, down }) => (
  <g transform={`translate(${x} ${y})${down ? '' : ' rotate(180 8 15)'}`}>
    <rect width="16" height="30" rx="5" fill="#ff7a74" />
    <path d="M4.5 17h7a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2zM4.5 4h7a2 2 0 0 1 2 2v.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="#3a1412" />
    <path d="M2 31.5h4M10 31.5h4" stroke="#ffe7a6" strokeWidth="3" strokeLinecap="round" />
  </g>
)
const Runner = ({ x, y }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M0-13 6-3H-6z" fill="#fff" />
    <circle r="7.5" fill="#fff" />
    <circle r="4.5" fill="#2f6df2" />
  </g>
)

/** Le côté de la route, vu du dessus : à gauche la voiture vient de face, à droite elle arrive dans le dos. */
export const RoadSidePic = ({ side }) => (
  <Scene>
    <rect width="110" height="78" fill="var(--pic-wood)" />
    <rect x="28" y="-2" width="54" height="82" fill="#4b5865" />
    <path d="M55-2v82" stroke="#c6d0da" strokeWidth="2" strokeDasharray="9 7" />
    {side === 'any' ? <><Runner x={34} y={48} /><Runner x={76} y={48} /></>
      : side === 'left' ? <><Car x={35} y={6} down /><Runner x={33} y={59} /></>
        : <><Car x={59} y={44} /><Runner x={77} y={25} /></>}
  </Scene>
)

/** La pente à ne pas dépasser, en pour cent ; 0 : libre, en pointillés. */
export function SlopePic({ grade }) {
  const top = 30 - (grade ? grade * 2.1 : 26)
  return (
    <svg width="66" height="34" viewBox="0 0 66 34" aria-hidden="true">
      <path d={`M5 30H61V${top}Z`} fill={LACE} fillOpacity=".2" />
      <Wire d={`M5 30 61 ${top}`} w="4" dots={grade ? undefined : '.1 8'} />
    </svg>
  )
}

const PHONE = {
  dark: { map: '#1c252d', road: '#3f4d59', panel: '#0f1215', bar: '#f5f7f9', soft: '#3a4550', lace: '#4c87ff' },
  light: { map: '#e9ecea', road: '#ffffff', panel: '#ffffff', bar: '#14181d', soft: '#c9d0d6', lace: '#1f63ea' },
}
const Phone = ({ look }) => {
  const c = PHONE[look]
  return (
    <>
      <rect width="104" height="86" fill={c.map} />
      <path d="M-4 22 40 16l30 12 40-10M58-4 48 60" stroke={c.road} strokeWidth="6" fill="none" />
      <path d="M22 34c-6-14 10-24 24-20s34-2 34 12-14 22-30 18-22 4-28-10z" fill="none" stroke={c.lace} strokeWidth="4.5" />
      <path d="M0 62a12 12 0 0 1 12-12h80a12 12 0 0 1 12 12v24H0z" fill={c.panel} />
      <rect x="12" y="58" width="26" height="7" rx="3.5" fill={c.bar} />
      <rect x="66" y="58" width="26" height="7" rx="3.5" fill={c.soft} />
      <rect x="12" y="70" width="80" height="11" rx="5.5" fill="var(--accent)" />
    </>
  )
}

/** L'app en petit, en sombre, en clair, ou les deux. */
export const ThemePic = ({ theme }) => (
  <Scene w={104} h={86}>
    {theme === 'auto' ? <Split w={104} h={86} first={<Phone look="light" />} second={<Phone look="dark" />} /> : <Phone look={theme} />}
  </Scene>
)

/** Un bout de lacet à la couleur de l'accent. `data-accent` y pose les couleurs de cet accent-là. */
export const AccentPic = ({ accent }) => (
  <svg width="58" height="40" viewBox="0 0 58 40" data-accent={accent} aria-hidden="true">
    <Wire d="M2 34C24 35 41 30 41 17A12 12 0 0 0 17 17C17 30 34 35 56 34" c="var(--accent)" w="7" />
  </svg>
)

/** Les raccourcis de l'accueil, en trois touches. */
export const PresetsPic = () => (
  <svg width="44" height="28" viewBox="0 0 44 28" aria-hidden="true">
    {[1, 16, 31].map((x, i) => <rect key={x} x={x} y="6" width="12" height="16" rx="5" fill={i === 2 ? LACE : SOFT} />)}
  </svg>
)

const Check = ({ x, y }) => <path d={`m${x + 5} ${y + 9.5} 3 3 5.5-6`} fill="none" stroke="var(--sign-white)" strokeWidth="2.6" {...round} />

/** Une zone gardée : les carrés à télécharger, sur la carte. */
export const ZonePic = () => (
  <svg width="86" height="66" viewBox="0 0 86 66" aria-hidden="true">
    <rect width="86" height="66" rx="16" fill="var(--pic-ground)" />
    <path d="M-2 46C18 40 24 20 44 22s26-8 46-12M30 68C34 44 50 40 54-2" fill="none" stroke="var(--pic-street)" strokeWidth="4" />
    {[[13, 7], [41, 7], [13, 35]].map(([x, y]) => <rect key={`${x},${y}`} x={x} y={y} width="26" height="26" rx="5" fill="var(--sign-blue)" stroke="var(--pic-ground)" strokeWidth="2.5" />)}
  </svg>
)

/** Du téléphone vers un fichier (`out`), ou d'un fichier vers le téléphone. */
export const BackupPic = ({ out = false }) => (
  <svg width="104" height="60" viewBox="0 0 104 60" aria-hidden="true">
    <rect x="4" y="6" width="30" height="50" rx="8" fill={BLOCK} />
    <rect x="10" y="13" width="18" height="30" rx="3" fill="var(--pic-road)" />
    <path d="M70 8h17l11 11v35H70z" fill={SOFT} />
    <path d="M87 8v11h11" fill={LACE} />
    <Wire d={out ? 'M42 31h18M53 24l7 7-7 7' : 'M60 31H42M49 24l-7 7 7 7'} c={DOT} w="4" />
  </svg>
)

// Cinq boucles depuis la même porte.
const BUNDLE = ['M42 38C30 38 8 34 10 24s22-6 32 14z', 'M42 38C28 30 18 12 28 6s18 14 14 32z', 'M42 38C40 22 44 4 54 5s2 20-12 33z', 'M42 38C48 24 62 10 70 16s-10 20-28 22z', 'M42 38c12-6 32-10 34-3s-20 6-34 3z']
const squares = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]]
const clouds = 'M20 36 44 12M27 39 51 15M34 42 58 18M40 45 64 21M14 32 38 8'

function ZonesGain() {
  const id = useId()
  return (
    <>
      <clipPath id={id}><circle cx="42" cy="24" r="12" /></clipPath>
      <circle cx="42" cy="24" r="12" fill="var(--sign-red)" fillOpacity=".3" />
      <g clipPath={`url(#${id})`}><Wire d={clouds} c="var(--sign-red)" w="2.6" /></g>
      <circle cx="42" cy="24" r="12" fill="none" stroke="var(--sign-red)" strokeWidth="2.6" />
      <Wire d="M3 28C18 28 18 5 42 5s24 23 39 23" />
    </>
  )
}

const GAINS = {
  count: <>{BUNDLE.map((d, i) => <Wire key={d} d={d} c={i % 2 ? SOFT : LACE} w="2.8" />)}<circle cx="42" cy="38" r="4" fill={DOT} /></>,
  journey: (
    <>
      <Wire d="M12 32C16 8 32 6 38 20S50 34 72 10" />
      <circle cx="12" cy="32" r="5.5" fill={DOT} />
      <circle cx="72" cy="10" r="4.8" fill="var(--surface-2)" stroke={DOT} strokeWidth="3.4" />
    </>
  ),
  workout: [0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} x={7 + i * 10.4} y={i % 2 ? 27 : 4} width="7.6" height={i % 2 ? 12 : 35} rx="3" fill={i % 2 ? SOFT : LACE} />),
  via: <><Wire d="M4 36C22 36 26 14 42 14s20 22 38 22" /><Me x="42" y="14" /></>,
  zones: <ZonesGain />,
  offline: squares.map(([x, y]) => {
    const kept = x + y < 2 || (x === 1 && y === 1)
    return (
      <g key={`${x},${y}`} transform="translate(12 1)">
        <rect x={x * 20.5} y={y * 20.5} width="18.5" height="18.5" rx="5" fill={kept ? 'var(--sign-blue)' : BLOCK} />
        {kept && <Check x={x * 20.5} y={y * 20.5} />}
      </g>
    )
  }),
  flyover: (
    <>
      <path d="M2 41 24 9l12 16 9-10 37 26z" fill="var(--pic-tree)" />
      <path d="m24 9 12 16-7-1-5 6-6-3-5 3z" fill="var(--pic-leaf)" />
      <Wire d="M8 38c10-4 20 2 28-5s-4-9 5-12 10 6 20 5 8 8 16 10" w="4" />
    </>
  ),
  compare: <><Wire d="M22 36C8 35 5 20 12 12s22-7 25 2-2 23-15 22z" /><Wire d="M62 36c-12-2-15-14-8-22s20-9 22 1-2 23-14 21z" c={SOFT} /></>,
  // Vus d'avion : des champs, un bois, une route ; et la carte Nature, ses courbes et ses sentiers.
  styles: (
    <>
      <rect x="2" y="2" width="38" height="38" rx="11" fill="#5d7a4a" />
      <path d="M2 24c10-3 16 4 26-1l12-4v10a11 11 0 0 1-11 11H13A11 11 0 0 1 2 29z" fill="#31502f" />
      <path d="M20 2h9a11 11 0 0 1 11 11v3l-16 4z" fill="#a69a6b" />
      <path d="M2 17c14 3 22 0 38 4" stroke="#d9d3bf" strokeWidth="2.6" fill="none" />
      <rect x="45" y="2" width="38" height="38" rx="11" fill="#d7e7c8" />
      <path d="M49 34c4-14 12-22 30-24M55 39c4-14 10-19 27-20M64 40c3-8 8-11 18-12" stroke="#a9c491" strokeWidth="1.8" fill="none" />
      <path d="M47 12c12 0 14 14 34 16" stroke="#c4622d" strokeWidth="2.6" strokeDasharray="4 3" fill="none" />
    </>
  ),
}

/** Ce qu'ajoute Lacet+, une image par fonction. */
export function GainPic({ name }) {
  if (name === 'logos') {
    return <span className="gains__logos" aria-hidden="true">{[1, 7, 5].map((i) => <Logo key={LOGOS[i].key} logo={LOGOS[i]} size={34} />)}</span>
  }
  return <svg width="84" height="42" viewBox="0 0 84 42" aria-hidden="true">{GAINS[name]}</svg>
}
