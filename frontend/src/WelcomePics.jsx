/**
 * Les dessins de la première ouverture. Dessinés et non chargés : sans réseau, la
 * première chose qu'on voit de l'app serait un écran vide. Les couleurs sont dans
 * `28-ask.css` (`--pic-…`), une par thème.
 */
import Icon from './Icon.jsx'

const LACE = 'var(--pic-lace)'
const round = { strokeLinecap: 'round', strokeLinejoin: 'round' }

/** Une carte, et une boucle qui part d'une porte et y revient. */
export const LoopMap = () => (
  <svg className="welcome__map" viewBox="0 0 390 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="390" height="420" fill="var(--pic-ground)" />
    <path d="M-10 60C60 30 120 70 150 20L150-10H-10zM250 150c40-30 90-20 150-60v170c-50 30-110 10-140-30-20-30-30-60-10-80zM-10 330c50-20 90 10 110 50l10 60H-10z" fill="var(--pic-wood)" />
    <path d="M-10 215C60 200 90 250 160 240s90 60 240 40" fill="none" stroke="var(--pic-water)" strokeWidth="9" />
    <path d="M40-10 70 130 30 260l40 170M130-10l20 120-30 110 30 210M225-10l-5 130 30 120-20 190M330-10l-30 150 20 130-10 170M-10 110l160 0 70 10 180-30M-10 300l130-25 130 5 150-20M-10 380l160-20 80 10 170-25" fill="none" stroke="var(--pic-street)" strokeWidth="4" />
    <path d="M195 330C180 300 128 300 112 262S62 214 70 160 104 88 150 98s60-34 108-24 66 62 54 104-6 60-30 84-72 24-87 68z" fill="none" stroke="var(--pic-ground)" strokeWidth="14" {...round} />
    <path className="welcome__trace" pathLength="1" d="M195 330C180 300 128 300 112 262S62 214 70 160 104 88 150 98s60-34 108-24 66 62 54 104-6 60-30 84-72 24-87 68z" fill="none" stroke={LACE} strokeWidth="8" {...round} />
    <circle cx="195" cy="330" r="24" fill="#fff" />
    <path d="M184 330l11-10 11 10M187 328v12h16v-12" fill="none" stroke="#14181d" strokeWidth="2.6" {...round} />
  </svg>
)

const Row = ({ children }) => <svg width="74" height="50" viewBox="0 0 74 50" aria-hidden="true">{children}</svg>

/** Les trois notes, l'une sur l'autre : la A devant. */
export const GradesPic = () => (
  <Row>
    <g fontWeight="800" fontSize="16" textAnchor="middle" stroke="var(--surface)" strokeWidth="3">
      <rect x="42" y="12" width="26" height="26" rx="8.5" fill="#ff5c57" stroke="none" />
      <text x="57" y="31" fill="#330705" stroke="none">C</text>
      <rect x="22" y="9.5" width="31" height="31" rx="10" fill="#ffd426" />
      <text x="39.500" y="31" fill="#2a2100" stroke="none">B</text>
      <rect x="1.500" y="6.500" width="37" height="37" rx="12" fill="#2ed38a" />
      <text x="20" y="32.500" fontSize="21" fill="#04261a" stroke="none">A</text>
    </g>
  </Row>
)

const WAVES = [14, 22, 12, 19, 22, 9, 17]
/** Une voix qui parle. */
export const VoicePic = () => (
  <Row>
    <path d="M17 4h40a15 15 0 0 1 0 30H30L19 45V34h-2A15 15 0 0 1 17 4z" fill="var(--pic-on-2)" />
    {WAVES.map((h, i) => <rect key={i} x={14 + i * 7} y={19 - h / 2} width="4.200" height={h} rx="2.100" fill={LACE} />)}
  </Row>
)

/** Un téléphone fermé à clé : rien n'en sort. */
export const PhonePic = () => (
  <Row>
    <rect x="22" y="1" width="29" height="48" rx="8" fill="var(--pic-on-2)" />
    <path d="M31.500 23v-3a5 5 0 0 1 10 0v3" fill="none" stroke={LACE} strokeWidth="3" />
    <rect x="28.500" y="22.500" width="16" height="12.500" rx="3.500" fill={LACE} />
  </Row>
)

/** Le sport : quelqu'un qui court sur le lacet, ou qui pédale dessus. */
export const RidePic = ({ sport }) => (
  <svg width="112" height="66" viewBox="0 0 112 66" aria-hidden="true">
    {sport === 'bike' ? (
      <>
        <path d="M-4 58H31A15 15 0 1 0 16 43C16 53 26 58 40 58H81A15 15 0 1 0 66 43C66 53 78 58 92 58H118" fill="none" stroke={LACE} strokeWidth="5" {...round} />
        <path d="M56 43V32L45 23l13-10 7 10h8" fill="none" stroke="var(--pic-dot)" strokeWidth="4" {...round} />
        <circle cx="68" cy="7" r="4.600" fill="var(--pic-dot)" />
      </>
    ) : (
      <>
        <path d="M-4 58H36C62 58 78 52 78 38A11.500 11.500 0 0 0 55 38C55 52 72 58 98 58H118" fill="none" stroke={LACE} strokeWidth="5" {...round} />
        <g transform="translate(14 2)" color="var(--pic-dot)"><Icon name="run" size={48} strokeWidth={2} /></g>
      </>
    )}
  </svg>
)
