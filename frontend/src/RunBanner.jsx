import Icon from './Icon.jsx'
import { RunSign, WaySign } from './Pictos.jsx'
import { roundedDistance, turnIcon } from './runFormat'
import { asksEnd } from './arrival'

import { t } from './i18n'
import { km } from './format'
import { unitLabel } from './units'
import { turnPlace } from './stepText'

/** Le petit dessin à droite : le feu d'abord, puis ce sur quoi on va courir. */
const signOf = ({ mark }) => (mark?.light ? 'light' : mark?.along ? 'beside' : mark?.street ? null : WAY_SIGNS[mark?.way] ?? null)
const WAY_SIGNS = { cycleway: 'cycleway', track: 'track', path: 'path', steps: 'steps' }

// En dessous, le GPS ne sait plus compter : « 0 m » ne dit rien.
const NOW_M = 8
// Un détour qui ne change presque rien à la distance ne se chiffre pas.
const SAME_LENGTH_M = 25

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

/** La partie en cours d'une séance : quoi faire, et combien de temps encore. */
const Drill = ({ tone, word, next, index, count, timer, share }) => (
  <div className="runbar__drill" data-tone={tone}>
    <p><b>{word}</b><span>{tone === 'fast' ? t('{i} sur {n}', { i: index, n: count }) : t('{i} sur {n} faite', { i: index, n: count })}</span></p>
    <p><b role="timer">{timer}</b><span>{next}</span></p>
    <i aria-hidden="true"><u style={{ width: `${share * 100}%` }} /></i>
  </div>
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
 * une pause oubliée. `road` : la route passante qui arrive, et `onAvoid` quand un
 * chemin plus calme existe. `avoided` : les mètres que ce chemin vient d'ajouter.
 *
 * `guided` : faux en course libre, où seuls le GPS, la pause et un signalement
 * ont quelque chose à dire. `drill` : la séance en cours (`workoutRun.js`). `note` : pourquoi « Rentrer » n'a rien changé.
 */
export default function RunBanner({
  guided = true, step, offRoute, over = null, turnBack, onBlocked, rerouting, rerouteIn, onReroute, hasGuidance,
  waiting = false, lost = false, missed = false, about = false, running = null, paused = null, note = null, homeward = null, alert = null, stop = null, noted = false, onUndo,
  road = null, onAvoid, avoided = null, drill = null,
}) {
  const now = step && (step.imminent || step.remaining < NOW_M)
  const main = () => {
    if (rerouting) {
      return (
        <Strip art={<span className="runbar__spin" aria-hidden="true" />} title={rerouting === 'home' ? t('On rentre') : t('Nouveau chemin')} line={t('continue, il arrive')} />
      )
    }
    if (asksEnd(paused)) return <Strip tone="blue" art={<Disc icon="flag" />} title={t('Tu as fini ?')} line={t('Le chrono est en pause')} />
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
    if (drill?.phase === 'work') return <Drill {...drill} />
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
    if (!step && drill?.phase === 'warm') {
      return <Strip tone="blue" art={<Disc icon="clock" />} title={roundedDistance(drill.startsIn)} line={t('avant de commencer')} />
    }
    if (!step) {
      return <Strip art={<Disc icon="routes" />} title={t('Suis la ligne bleue')} line={hasGuidance ? null : t('ce parcours n’a pas d’indications')} />
    }
    return (
      <div className="runbar__turn">
        <Icon name={turnIcon(step.step.turn)} size={74} strokeWidth={2.7} />
        <div>
          <b className={`runbar__big ${now ? 'runbar__big--word' : ''}`}>{now ? (about ? t('Par ici') : t('Maintenant')) : <>{about && <small className="runbar__about">{t('environ')} </small>}<Distance metres={step.remaining} /></>}</b>
          <span className="runbar__road">{turnPlace(step.step)}</span>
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
          <RunSign name={noted} size={44} />
          <p><b>{t('Noté')}</b><span>{t('évité la prochaine fois')}</span></p>
          <button onClick={onUndo}>{t('Annuler')}</button>
        </div>
      )
    }
    if (paused || over || offRoute || rerouting) return null
    if (drill?.phase === 'work') {
      if (drill.turnIn != null) return <div className="runbar__row"><Icon name="uturn" size={30} strokeWidth={2.4} /><span>{t('Demi-tour dans {v1}', { v1: roundedDistance(Math.max(10, drill.turnIn)) })}</span></div>
      if (lost) return <div className="runbar__row"><Disc icon="satOff" /><span>{t('GPS perdu, le chrono continue')}</span></div>
    }
    if (homeward) {
      return (
        <div className="runbar__row runbar__row--blue">
          {homeward.grade ? <span className={`grade grade--${homeward.grade}`}>{homeward.grade}</span> : <Icon name="home" size={26} />}
          <b>{t('Vers le départ')}</b>
          <span>{`${km(homeward.metres, 1)} ${unitLabel()}`}</span>
        </div>
      )
    }
    if (note) return <div className="runbar__row"><Icon name="home" size={26} /><p><b>{note}</b></p></div>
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
    if (avoided != null) {
      const diff = Math.abs(avoided) < SAME_LENGTH_M ? null : roundedDistance(Math.abs(avoided))
      return (
        <div className="runbar__row runbar__row--blue">
          <Icon name="check" size={26} strokeWidth={2.6} />
          <b>{t('Route évitée')}</b>
          <span>{!diff ? t('même distance') : avoided < 0 ? t('{m} de moins', { m: diff }) : t('{m} de plus', { m: diff })}</span>
        </div>
      )
    }
    if (road) {
      // « sur 800 m » : le nombre en grand, les mots autour en petit, dans l'ordre de chaque langue.
      const [before, after] = t('sur {m}').split('{m}')
      return (
        <div className="runbar__row runbar__row--warn runbar__row--road" role="alert">
          <RunSign name="road" size={50} />
          <b>{before && <small>{before}</small>}<Distance metres={road.length_m} />{after}</b>
          {onAvoid ? <button onClick={onAvoid}>{t('Contourner')}</button> : <span>{t('route passante')}</span>}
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
