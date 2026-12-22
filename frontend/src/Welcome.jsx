/**
 * La première ouverture : d'abord les réglages de base, puis trois pages, une
 * seule fois.
 *
 * Les réglages viennent en premier, déjà remplis d'après l'iPhone (sa langue,
 * les miles si sa région les utilise) : on corrige ce qui ne va pas plutôt que
 * d'aller chercher chaque option, une par une, dans « Mon compte ». Chaque
 * choix s'applique au toucher — la langue change la page sous le doigt.
 *
 * Les trois pages disent ce que fait
 * l'app (des boucles qui reviennent à la porte), ce que veut dire la note A, B
 * ou C — avec les vrais seuils du moteur, ceux de `docs/securite.md` —, et que
 * la voix guide écran verrouillé. On peut revenir en arrière ou tout passer.
 * Les autorisations (GPS, voix) ne sont pas demandées ici : elles viennent au
 * premier usage, là où l'on comprend pourquoi.
 */

import { useEffect, useState } from 'react'

import { ACCENTS, THEMES, setAppearance, useAppearance } from './appearance'
import { SPORTS } from './FiltersSheet.jsx'
import Icon from './Icon.jsx'
import { LANGUAGES, setLang, t, useLang } from './i18n'
import { PickRow, PrefsCard } from './Prefs.jsx'
import { setUnits, units } from './units'

const KEY = 'lacet.accueil'
// Le lancement animé dure 1,5 s puis s'efface en 0,35 s (`Launch.jsx`).
const SHOW_AFTER_MS = 1900

const PAGES = [
  { art: 'setup', title: 'Règle Lacet pour toi', text: 'Tout se change ensuite dans « Mon compte ».' },
  {
    art: 'loop',
    title: 'Des boucles qui reviennent à ta porte',
    text: 'Indique une distance ou une durée : Lacet trace des parcours qui partent de chez toi et y reviennent.',
  },
  {
    art: 'grades',
    title: 'Chaque boucle est notée',
    text: 'La note ne juge que la sécurité du tracé : ni sa beauté, ni sa longueur, ni son dénivelé.',
  },
  {
    art: 'voice',
    title: 'Guidé à la voix',
    text: 'Pendant la sortie, chaque virage est annoncé à voix haute, même écran verrouillé. Le téléphone peut rester en poche.',
  },
]

// Les seuils du moteur (`safety/gate`), dits sans jargon. À vélo, on roule sur la
// chaussée : la note y garde ses propres critères.
const GRADE_C = ['C', 'De longs passages. Montrée si tu acceptes toutes les notes, ou s’il n’y a rien de mieux.']
const GRADES = {
  run: [
    ['A', 'Presque rien à surveiller : au plus 5 % du parcours au bord d’une route passante, jamais plus de 300 m d’affilée.'],
    ['B', 'Quelques passages : au plus 15 %, jamais plus de 800 m d’affilée, ou plusieurs traversées non protégées.'],
    GRADE_C,
  ],
  bike: [
    ['A', 'Au plus 1 % du parcours au contact du trafic, et au plus une traversée non protégée.'],
    ['B', 'Au plus 3 % du parcours au contact du trafic, ou plusieurs traversées non protégées.'],
    GRADE_C,
  ],
}

export function seen() {
  try {
    return localStorage.getItem(KEY) === 'oui'
  } catch {
    // Sans stockage, l'accueil revient à chaque ouverture : rien ne casse.
    return false
  }
}

function remember() {
  try {
    localStorage.setItem(KEY, 'oui')
  } catch {
    // Même réponse : au pire, il revient à la prochaine ouverture.
  }
}

function LoopArt() {
  return (
    <svg className="welcome__loop" viewBox="0 0 200 160" aria-hidden="true">
      {/* Quelques rues en fond : la boucle se lit comme sur la carte. */}
      <path
        className="welcome__streets"
        d="M0 112 L200 100 M0 58 L200 44 M70 0 L54 160 M132 0 L150 160 M0 150 L90 0"
      />
      <path
        className="welcome__trace"
        pathLength="1"
        d="M100 130 C96 118 88 112 74 110 C52 106 40 90 44 70 C48 50 66 44 80 40 C96 36 102 22 122 24 C146 26 162 44 158 66 C155 84 140 88 136 100 C132 112 112 112 104 120 C101 123 100 127 100 130"
      />
      <circle className="welcome__home" cx="100" cy="128" r="9" />
    </svg>
  )
}

function GradesArt() {
  return (
    <div className="welcome__badges" aria-hidden="true">
      {['A', 'B', 'C'].map((g) => (
        <span key={g} className={`grade grade--${g}`}>
          {g}
        </span>
      ))}
    </div>
  )
}

// Le détail des seuils, sous le texte : on lit d'abord ce qu'est la note.
function GradeList({ sport }) {
  return (
    <ul className="welcome__grades">
      {GRADES[sport === 'bike' ? 'bike' : 'run'].map(([g, text]) => (
        <li key={g}>
          <span className={`grade grade--${g}`}>{g}</span>
          <span>{t(text)}</span>
        </li>
      ))}
    </ul>
  )
}

function VoiceArt() {
  return (
    <div className="welcome__voice" aria-hidden="true">
      <div className="welcome__bubble">
        <Icon name="volume" size={18} />
        <span>{t('Dans 150 m, à droite')}</span>
      </div>
      <div className="welcome__lock">
        <Icon name="lock" size={22} />
      </div>
    </div>
  )
}

// Les pays qui comptent en miles : la région de l'iPhone, pas sa langue (un
// Irlandais parle anglais et court en kilomètres).
const MILE_REGIONS = ['US', 'GB', 'LR', 'MM']

/** Kilomètres ou miles, d'après la région de l'iPhone. */
export function guessUnits(tag = typeof navigator !== 'undefined' ? navigator.language : '') {
  const region = String(tag || '').split(/[-_]/)[1]?.toUpperCase()
  return MILE_REGIONS.includes(region) ? 'mi' : 'km'
}

const UNITS = [
  { key: 'km', label: 'Kilomètres' },
  { key: 'mi', label: 'Miles' },
]

// L'allure de départ, en secondes par kilomètre, le temps que trois sorties
// disent la vraie (`learnedPace`, `effort.js`). « Parfois » est celle d'avant.
const OFTEN = [
  { key: 450, label: 'Je débute' },
  { key: 390, label: 'Parfois' },
  { key: 345, label: 'Souvent' },
]

/** Une ligne de la carte des réglages, son choix posé à droite. */
function Row({ icon, label, children }) {
  return (
    <div className="prow welcome__row" role="group" aria-label={label}>
      <Icon name={icon} size={19} className="prow__icon" />
      <span className="prow__text">
        <b>{label}</b>
      </span>
      {children}
    </div>
  )
}

function Seg({ options, value, onChange }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={value === o.key} onClick={() => onChange(o.key)}>
          {t(o.label)}
        </button>
      ))}
    </div>
  )
}

/**
 * Tout tient sur un écran d'iPhone, sans défiler : le sport en deux grandes
 * tuiles, le reste en lignes, comme dans « Mon compte ». En pastilles, les sept
 * langues prenaient trois rangées et les couleurs disparaissaient sous le bouton.
 */
function SetupForm({ sport, onSport, unit, onUnit, pace, onPace }) {
  const lang = useLang()
  const look = useAppearance()
  return (
    <div className="welcome__setup">
      <div className="welcome__sports" role="group" aria-label={t('Tu fais surtout')}>
        {SPORTS.map((o) => (
          <button key={o.key} type="button" className="welcome__sport" aria-pressed={sport === o.key} onClick={() => onSport(o.key)}>
            <Icon name={o.icon} size={30} />
            {t(o.label)}
          </button>
        ))}
      </div>
      <PrefsCard>
        {onPace && sport !== 'bike' && (
          <Row icon="run" label={t('Tu cours souvent ?')}>
            <Seg options={OFTEN} value={pace} onChange={onPace} />
          </Row>
        )}
        {/* Les langues s'écrivent dans leur propre langue : on cherche la sienne. */}
        <PickRow icon="language" label={t('Langue')} options={LANGUAGES} value={lang} onChange={setLang} />
        <Row icon="ruler" label={t('Unités')}>
          <Seg options={UNITS} value={unit} onChange={onUnit} />
        </Row>
        <Row icon="appearance" label={t('Thème')}>
          <Seg options={THEMES} value={look.theme} onChange={(theme) => setAppearance({ theme })} />
        </Row>
        <Row icon="palette" label={t('Couleur')}>
          <div className="welcome__swatches">
            {ACCENTS.map((o) => (
              <button
                key={o.key}
                type="button"
                aria-label={t(o.label)}
                aria-pressed={look.accent === o.key}
                onClick={() => setAppearance({ accent: o.key })}
              >
                <i data-accent={o.key} aria-hidden="true" />
              </button>
            ))}
          </div>
        </Row>
      </PrefsCard>
    </div>
  )
}

// Un nom entre guillemets reste d'un bloc : « ». » se retrouvait seul à la ligne.
const bound = (text) => text.replace(/« [^»]+ »/g, (name) => name.replace(/ /g, '\u00a0'))

const ART = { loop: LoopArt, grades: GradesArt, voice: VoiceArt }

export default function Welcome({ onDone = () => {}, sport = 'run', onSport = () => {}, pace = null, onPace = null, replay = false }) {
  const [step, setStep] = useState(0)
  // `replay` (« Revoir la visite ») : déjà vu, il se rouvre sans attendre le
  // lancement, et part des unités choisies — les deviner les aurait changées.
  const [unit, setUnit] = useState(() => (replay ? units() : guessUnits()))
  const [dir, setDir] = useState('fwd')
  const [open, setOpen] = useState(replay)
  const [done, setDone] = useState(() => !replay && seen())

  // Pas pendant le lancement animé : l'accueil arrive une fois la marque partie.
  useEffect(() => {
    if (done) return undefined
    const timer = setTimeout(() => setOpen(true), SHOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [done])

  if (done || !open) return null

  const page = PAGES[step]
  const Art = ART[page.art]
  const last = step === PAGES.length - 1
  const finish = () => {
    // Les unités devinées valent aussi pour qui passe l'accueil sans regarder.
    setUnits(unit)
    remember()
    setDone(true)
    // La visite guidée prend la suite (`Tour.jsx`).
    onDone()
  }
  const go = (next) => {
    setDir(next > step ? 'fwd' : 'back')
    setStep(next)
  }

  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <header className="welcome__bar">
        {/* Caché plutôt que retiré sur la première page : la barre ne bouge pas. */}
        <button
          className="welcome__back"
          onClick={() => go(step - 1)}
          style={{ visibility: step > 0 ? 'visible' : 'hidden' }}
        >
          <span aria-hidden="true">‹</span>
          {t('Retour')}
        </button>
        <button className="welcome__skip" onClick={finish}>
          {t('Passer')}
        </button>
      </header>

      {/* La clé rejoue l'entrée à chaque page, dans le sens du geste. */}
      <main key={step} className={`welcome__page welcome__page--${dir}`}>
        {Art && (
          <div className="welcome__art">
            <Art />
          </div>
        )}
        <h2 id="welcome-title" className="welcome__title">
          {t(page.title)}
        </h2>
        <p className="welcome__text">{bound(t(page.text))}</p>
        {page.art === 'setup' && <SetupForm sport={sport} onSport={onSport} unit={unit} onUnit={setUnit} pace={pace} onPace={replay ? null : onPace} />}
        {page.art === 'grades' && <GradeList sport={sport} />}
        {page.art === 'grades' && (
          <p className="welcome__note">
            {sport !== 'bike'
              ? t('« Route passante » : on y roule à plus de 30 km/h, et la carte ne confirme pas de trottoir. Autoroutes, voies rapides et tunnels sans trottoir sont écartés d’office.')
              : t('« Au contact du trafic » : une route à 80 km/h ou plus, sans trottoir ni accotement. Autoroutes, voies rapides et tunnels sans trottoir sont écartés d\'office.')}
          </p>
        )}
      </main>

      <footer className="welcome__foot">
        <div className="welcome__dots" aria-label={t('Page {n} sur {total}', { n: step + 1, total: PAGES.length })}>
          {PAGES.map((p, i) => (
            <span key={p.art} className={`welcome__dot ${i === step ? 'welcome__dot--on' : ''}`} />
          ))}
        </div>
        <button className="btn btn--primary welcome__next" onClick={last ? finish : () => go(step + 1)}>
          {last ? t('Commencer') : t('Continuer')}
        </button>
      </footer>
    </div>
  )
}
