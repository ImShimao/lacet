/**
 * La première ouverture, en deux pages : ce que fait Lacet, puis d'où l'on part.
 *
 * Elle en avait quatre, dont une de réglages : on lisait avant de courir. Il ne
 * reste que ce qui change la première boucle — le sport, le rythme, le départ — ;
 * la langue et les unités, déjà devinées d'après l'iPhone, se corrigent d'un
 * toucher en haut. Le reste est dans « Mon compte », et le détail des notes dans
 * « À propos ».
 *
 * L'iPhone ne pose sa question qu'une fois : après un refus, seuls les Réglages la
 * rouvrent. Elle arrive donc au toucher de « Ma position », là où l'on comprend
 * pourquoi, et jamais au lancement.
 */

import { useEffect, useState } from 'react'

import AskSheet from './AskSheet.jsx'
import { Segmented } from './Controls.jsx'
import { SPORTS } from './FiltersSheet.jsx'
import Icon from './Icon.jsx'
import { LANGUAGES, setLang, t, useLang } from './i18n'
import { setUnits } from './units'
import { GradesPic, LoopMap, PhonePic, RidePic, VoicePic } from './WelcomePics.jsx'

const KEY = 'lacet.accueil'

const SAYS = [
  [GradesPic, 'Notées A, B ou C', 'selon les voitures et les trottoirs'],
  [VoicePic, 'Guidées à la voix', 'même écran verrouillé'],
  [PhonePic, 'Sans compte', 'tout reste sur ton téléphone'],
]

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

/** La langue et les unités : l'iPhone s'est trompé, ou on préfère autre chose. */
function LanguageSheet({ unit, onUnit, onClose }) {
  const lang = useLang()
  return (
    <AskSheet title={t('Langue et unités')} onAct={onClose} onClose={onClose}>
      <Segmented options={UNITS} value={unit} onChange={onUnit} />
      <div className="langs welcome__langs" role="radiogroup" aria-label={t('Langue')}>
        {/* Chacune dans sa propre langue : on cherche la sienne. */}
        {LANGUAGES.map((l) => (
          <button key={l.key} role="radio" aria-checked={l.key === lang} onClick={() => setLang(l.key)}><b>{l.label}</b></button>
        ))}
      </div>
    </AskSheet>
  )
}

/**
 * `geo` : l'état de la position (`useGeolocation`). `onDone` reçoit la façon de
 * partir : `here`, `address` ou `map`.
 */
export default function Welcome({ onDone = () => {}, sport = 'run', onSport = () => {}, pace = null, onPace = null, geo = 'idle', onLocate = () => {} }) {
  const lang = useLang()
  const [page, setPage] = useState(0)
  const [unit, setUnit] = useState(() => guessUnits())
  const [picking, setPicking] = useState(false)
  const [asked, setAsked] = useState(false)
  const [done, setDone] = useState(seen)

  const finish = (how) => {
    // Les unités devinées valent aussi pour qui n'a pas ouvert ce choix.
    setUnits(unit)
    remember()
    setDone(true)
    onDone(how)
  }
  useEffect(() => {
    if (asked && !done && geo === 'ready') finish('here')
  })

  if (done) return null
  const looking = asked && geo === 'locating'
  const failed = asked && !['idle', 'locating', 'ready'].includes(geo)

  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <LoopMap />
      <header className="welcome__bar">
        {page === 0 ? (
          <button className="welcome__lang" onClick={() => setPicking(true)} aria-label={t('Langue et unités : {l}, {u}', { l: LANGUAGES.find((l) => l.key === lang)?.label, u: unit })}>
            <Icon name="globe" size={20} />{LANGUAGES.find((l) => l.key === lang)?.label}, {unit}
          </button>
        ) : (
          <button className="welcome__back" onClick={() => setPage(0)} aria-label={t('Retour')}><Icon name="chevronLeft" size={24} /></button>
        )}
      </header>

      {page === 0 ? (
        <main key="says" className="welcome__panel">
          <h2 id="welcome-title" className="welcome__title">{t('Des boucles qui reviennent à ta porte')}</h2>
          <ul className="welcome__says">
            {SAYS.map(([Pic, title, sub]) => (
              <li key={title}><Pic /><span><b>{t(title)}</b><small>{t(sub)}</small></span></li>
            ))}
          </ul>
          <button className="btn btn--primary btn--big welcome__next" onClick={() => setPage(1)}>{t('Commencer')}</button>
          <p className="welcome__fine">{t('La note est une estimation, pas une garantie.')}</p>
        </main>
      ) : (
        <main key="you" className="welcome__panel">
          <h2 id="welcome-title">{t('Tu cours ou tu roules ?')}</h2>
          <div className="welcome__rides" role="radiogroup" aria-labelledby="welcome-title">
            {SPORTS.map((o) => (
              <button key={o.key} role="radio" aria-checked={sport === o.key} onClick={() => onSport(o.key)}><RidePic sport={o.key} /><b>{t(o.label)}</b></button>
            ))}
          </div>
          {onPace && sport !== 'bike' && (
            <>
              <h2>{t('Tu cours souvent ?')}</h2>
              <Segmented options={OFTEN} value={pace} onChange={onPace} />
            </>
          )}
          <h2>{t('D’où pars-tu ?')}</h2>
          <button
            className="btn btn--primary btn--big"
            disabled={looking}
            onClick={() => {
              setAsked(true)
              onLocate()
            }}
          >
            <Icon name="locate" size={21} />{looking ? t('Je te cherche…') : t('Ma position')}
          </button>
          <div className="welcome__other">
            <button className="btn" onClick={() => finish('address')}><Icon name="search" size={19} />{t('Une adresse')}</button>
            <button className="btn" onClick={() => finish('map')}><Icon name="pin" size={19} />{t('Sur la carte')}</button>
          </div>
          <p className="welcome__fine" role="status">
            {!failed
              ? t('Ton iPhone te demandera l’accès à ta position.')
              : geo === 'denied'
                ? t('Position refusée. Pour changer d’avis : Réglages, puis Lacet. Sinon, choisis une adresse.')
                : t('Position introuvable. Réessaie dehors, ou choisis une adresse.')}
          </p>
        </main>
      )}
      {picking && <LanguageSheet unit={unit} onUnit={setUnit} onClose={() => setPicking(false)} />}
    </div>
  )
}
