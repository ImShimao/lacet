import Icon from './Icon.jsx'
import { RunSign, WaySign } from './Pictos.jsx'
import { roundedDistance, turnIcon } from './runFormat'

import { t } from './i18n'
import { stepWords, whereTo } from './stepText'

// Une consigne simple se dit par sa flèche et le nom de la rue. Un rond-point,
// deux virages de suite, un retour sur le parcours : la phrase entière, la rue
// seule y perdrait la sortie à prendre.
const SIMPLE = /^(Tourne|Serre|Continue)\b(?!.*( puis | pour | : ))/

/** Ce qu'on écrit sous la distance. */
const place = (step) => {
  const { turn, text, road, mark } = step
  if (turn === 'finish') return t('Arrivée')
  const street = road || mark?.street
  // La phrase entière, sinon ; sans « Au feu » : son dessin le dit déjà.
  if (!SIMPLE.test(text)) return stepWords({ ...step, mark: { ...mark, light: false } })
  return street || whereTo(step).trim() || stepWords({ ...step, mark: null })
}

/** Le petit dessin à droite : le feu d'abord, puis ce sur quoi on va courir. */
const signOf = ({ mark }) => (mark?.light ? 'light' : mark?.along ? 'beside' : mark?.street ? null : WAY_SIGNS[mark?.way] ?? null)
const WAY_SIGNS = { cycleway: 'cycleway', track: 'track', path: 'path', steps: 'steps' }

// En dessous, le GPS ne sait plus compter : « 0 m » ne dit rien.
const NOW_M = 8

/** « 120 m » : le nombre en très grand, l'unité en petit à côté. */
function Distance({ metres }) {
  const [value, unit] = roundedDistance(metres).split(' ')
  return <>{value} <small>{unit}</small></>
}

/** Un message : un dessin, deux ou trois mots en grand, une ligne dessous. */
const Strip = ({ art, title, line, tone = 'dark', children }) => (
  <div className={`runbar__strip runbar__strip--${tone}`}>
    {art}
    <p>
      <b>{title}</b>
      {line && <span>{line}</span>}
    </p>
    {children}
  </div>
)
const Disc = ({ icon, blue = false }) => (
  <i className={`runbar__disc ${blue ? 'runbar__disc--blue' : ''}`} aria-hidden="true"><Icon name={icon} size={28} strokeWidth={2.1} /></i>
)

/** Les secondes avant un nouveau chemin, sur un cadran qui se vide. */
const Dial = ({ n, of = 10 }) => (
  <i className="dial" aria-hidden="true">
    <svg viewBox="0 0 50 50">
      <circle cx="25" cy="25" r="21" pathLength="1" opacity=".2" />
      <circle cx="25" cy="25" r="21" pathLength="1" strokeDasharray={`${Math.min(1, n / of)} 1`} transform="rotate(-90 25 25)" />
    </svg>
    {n}
  </i>
)

/**
 * La consigne du moment, en bandeau sur la carte — c'est ce qu'on regarde en
 * courant. Un seul message à la fois, le plus urgent : la flèche, la distance
 * en très grand, la rue. La phrase entière, c'est la voix qui la dit.
 *
 * Ce qui s'ajoute sans remplacer la consigne — une traversée, un point d'eau,
 * un signalement noté — tient en une ligne dessous.
 *
 * `about` : la place est supposée, faute de GPS : « environ », et une ligne le dit.
 * `missed` : le virage raté est juste derrière. `running` : les mètres rendus par
 * une pause oubliée.
 *
 * `guided` : faux en course libre, où seuls le GPS, la pause et un signalement
 * ont quelque chose à dire. `note` : pourquoi « Rentrer » n'a rien changé.
 */
export default function RunBanner({
  guided = true, step, offRoute, over = null, turnBack, onBlocked, rerouting, rerouteIn, onReroute, hasGuidance,
  waiting = false, lost = false, missed = false, about = false, running = null, paused = null, note = null, alert = null, stop = null, noted = false, onUndo,
}) {
  const now = step && (step.imminent || step.remaining < NOW_M)
  const main = () => {
    if (rerouting) {
      return (
        <Strip art={<span className="runbar__spin" aria-hidden="true" />} title={rerouting === 'home' ? t('On rentre') : t('Nouveau chemin')} line={t('continue, il arrive')} />
      )
    }
    if (paused) {
      return (
        <Strip art={<Disc icon="pause" />} title={paused === 'auto' ? t('Pause automatique') : t('En pause')} line={note ?? (paused === 'auto' ? t('ça repart avec toi') : null)} />
      )
    }
    if (over) {
      return over === 'passed' ? (
        <Strip tone="blue" art={<Disc icon="flag" />} title={t('C’était là')} line={t('Le chrono tourne encore')} />
      ) : (
        <Strip tone="blue" art={<Disc icon="flag" />} title={over === 'home' ? t('Retour au départ') : t('Arrivée')} line={t('Le chrono tourne encore')} />
      )
    }
    if (running != null) {
      return <Strip art={<Disc icon="play" blue />} title={t('C’est reparti')} line={t('tes {distance} comptent', { distance: roundedDistance(running) })} />
    }
    if (waiting) return <Strip art={<Disc icon="locate" />} title="GPS…" line={t('je cherche ta position')} />
    if (lost && !about) return <Strip art={<Disc icon="locate" />} title={t('GPS perdu')} line={guided ? t('le guidage reprendra seul') : t('la distance reprendra seule')} />
    if (offRoute && missed) {
      return (
        <>
          <Strip tone="warn" art={<Icon name="uturn" size={62} strokeWidth={2.7} />} title={t('Demi-tour')} line={t('ton virage est juste derrière')} />
          {(rerouteIn != null || onReroute) && (
            <div className="runbar__row">
              <Disc icon="routes" />
              {rerouteIn != null ? <span>{t('ou continue, je m’adapte')}</span> : <button onClick={onReroute}>{t('Recalculer')}</button>}
            </div>
          )}
        </>
      )
    }
    if (offRoute) {
      return (
        <>
          <Strip art={<RunSign name="stray" />} title={t('Hors parcours')} />
          <div className="runbar__row runbar__row--warn">
            {rerouteIn != null && <Dial n={rerouteIn} />}
            <b>{rerouteIn != null ? t('Nouveau chemin') : t('Reviens sur la ligne bleue')}</b>
            {onReroute && <button onClick={onReroute}>{t('Recalculer')}</button>}
          </div>
        </>
      )
    }
    if (turnBack) {
      if (turnBack.reported) return noted ? null : <Strip art={<RunSign name="closed" />} title={t('Passage noté')} line={t('il sera évité')} />
      return (
        <Strip art={<RunSign name="closed" />} title={t('Demi-tour ?')}>
          {onBlocked && <button onClick={onBlocked}>{t('Passage fermé')}</button>}
        </Strip>
      )
    }
    if (!guided) return null
    if (!step) {
      return <Strip art={<Disc icon="routes" />} title={t('Suis la ligne bleue')} line={hasGuidance ? null : t('ce parcours n’a pas d’indications')} />
    }
    return (
      <div className="runbar__turn">
        <Icon name={turnIcon(step.step.turn)} size={74} strokeWidth={2.7} />
        <div>
          <b className={`runbar__big ${now ? 'runbar__big--word' : ''}`}>{now ? (about ? t('Par ici') : t('Maintenant')) : <>{about && <small className="runbar__about">{t('environ')} </small>}<Distance metres={step.remaining} /></>}</b>
          <span className="runbar__road">{place(step.step)}</span>
          {/* La manœuvre d'après, quand elle suit de si près qu'on ne la verrait
              qu'une fois celle-ci passée — trop tard pour se placer. */}
          {step.then && <span className="runbar__then">{step.then}</span>}
        </div>
        {signOf(step.step) && <WaySign name={signOf(step.step)} />}
      </div>
    )
  }

  const row = () => {
    if (noted) {
      return (
        <div className="runbar__row">
          <Disc icon="check" />
          <p><b>{t('Noté')}</b><span>{t('évité la prochaine fois')}</span></p>
          <button onClick={onUndo}>{t('Annuler')}</button>
        </div>
      )
    }
    if (paused || over || offRoute || rerouting) return null
    if (alert || (step?.step.caution && (!lost || about) && !turnBack)) {
      const safe = alert?.protected
      return (
        <div className={`runbar__row ${safe ? '' : 'runbar__row--warn'}`} role="alert">
          <RunSign name={safe ? 'zebra' : 'crossing'} size={44} />
          {alert && <b><Distance metres={Math.max(10, alert.d)} /></b>}
          <span>{safe ? t('passage piéton') : t('sans passage piéton')}</span>
        </div>
      )
    }
    if (about) {
      return (
        <div className="runbar__row">
          <Disc icon="satOff" />
          <span>{t('GPS perdu, je te guide quand même')}</span>
        </div>
      )
    }
    if (stop) {
      return (
        <div className="runbar__row">
          <Disc icon="water" blue />
          <b><Distance metres={Math.max(10, stop.metres)} /></b>
          <span>{t(stop.label).toLowerCase()}</span>
        </div>
      )
    }
    return null
  }

  const [top, below] = [main(), row()]
  if (!top && !below) return null
  return (
    <div className="runbar" role="status">
      {top}
      {below}
    </div>
  )
}
