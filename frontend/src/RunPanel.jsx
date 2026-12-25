// Le panneau du bas pendant une sortie : les chiffres, la ligne du parcours, le
// signalement, et les commandes à portée de pouce. Rien ici ne suit la course —
// `LiveRun.jsx` s'en charge — : ces composants ne font qu'afficher ce qu'on leur donne.

import { useMemo } from 'react'
import Icon from './Icon.jsx'
import SosButton from './SosButton.jsx'
import { RunSign } from './Pictos.jsx'
import { duration, km, pace, unitWords } from './format'
import { REPORT_KINDS } from './reports'
import { clockTime, minutes, speed } from './runFormat'
import { watchList } from './stretches'
import { speedLabel, unitLabel, unitM } from './units'

import { t, tn, dec } from './i18n'

/**
 * Les kilomètres en très grand, et deux chiffres à droite : c'est ce qu'on lit
 * à bout de bras, écran qui bouge.
 *
 * `tiles` : `{ mid, right }`, les deux chiffres choisis dans « Écran de
 * course » (`LIVE_TILES`), celui du haut et celui du bas ; absents ou `'auto'`,
 * le temps et l'allure — la vitesse à vélo.
 *
 * `left` : les secondes qu'il reste, ou `null` quand on ne peut pas le dire.
 * `remaining` : les mètres qu'il reste, ou `null` en course libre.
 * `split` : le kilomètre qu'on vient de boucler, le temps d'un regard.
 * `line` : la ligne du parcours, entre les chiffres et ce qu'il reste ; pendant
 * une séance (`drill`), sa frise.
 */
export function RunStats({ bike, state, moving, left, remaining, paused, laps, lap, split = null, fromStart = null, startedAt = null, arrived = false, oneWay = false, tiles = null, line = null, drill = null }) {
  const keys = tileKeys(tiles, { bike, remaining })
  const [top, bottom] = keys.map((key) => liveTile(key, { state, moving, remaining }))
  const hasClock = keys.includes('elapsed')
  const started = startedAt ? <span>{t('Départ')} <b>{clockTime(startedAt)}</b></span> : null
  return (
    <>
      <div className={`figs ${paused ? 'figs--paused' : ''}`}>
        <p className="figs__big">
          {/* À cent kilomètres, deux décimales ne tiendraient plus. */}
          <b>{km(state.distance, state.distance >= 100 * unitM() ? 1 : 2)}</b>
          <span>{unitWords()}</span>
        </p>
        <div>
          <p>
            <b>{top.value}</b>
            <span>{top.label}</span>
          </p>
          {split ? (
            <p className="figs__lit" role="status">
              <b>{bike ? (3600 / split.seconds).toFixed(1).replace('.', dec()) : pace(split.seconds)}</b>
              <span>km {split.km}</span>
            </p>
          ) : (
            <p>
              <b>{bottom.value}</b>
              <span>{bottom.label}</span>
            </p>
          )}
        </div>
      </div>
      {line}
      <p className="rest">
        {remaining === null ? (
          fromStart !== null && <span>{t('À {v1} du départ', { v1: `${km(fromStart, 1)} ${unitLabel()}` })}</span>
        ) : arrived ? (
          started
        ) : drill && drill.phase !== 'home' ? (
          drill.again ? <span>{t('Encore')} <b>{tn('{n} fois', '{n} fois', drill.again, { n: drill.again })}</b></span> : <span>{t('C’est la dernière')}</span>
        ) : (
          /* Sur un parcours à tours, les tours sont identiques : sans compteur,
             rien ne les distingue. */
          <span>
            {laps > 1 && <>{t('Tour')} <b>{lap} {t('sur')} {laps}</b>, </>}
            {laps > 1 ? t('encore') : t('Encore')} <b>{km(remaining, 1)} {unitLabel()}</b>
            {left !== null && <>, <b>{minutes(Math.round(left / 60))}</b></>}
          </span>
        )}
        {!hasClock ? (
          <span role="timer" aria-label={t('Temps de course')}>{t('Temps')} <b>{duration(state.elapsed)}</b></span>
        ) : remaining === null ? (
          started
        ) : (
          left !== null && <span>{oneWay ? t('Arrivée') : t('Retour à')} <b>{clockTime(Date.now() + (arrived ? 0 : left * 1000))}</b></span>
        )}
      </p>
    </>
  )
}

/**
 * Les chiffres à droite des kilomètres, au choix comme sur une montre de sport :
 * qui court au cardio veut l'allure moyenne, qui roule l'heure qu'il est.
 */
export const LIVE_TILES = [
  { key: 'auto', label: 'Auto' },
  { key: 'elapsed', label: 'Temps de course' },
  { key: 'pace', label: 'Allure du moment' },
  { key: 'avgPace', label: 'Allure moyenne' },
  { key: 'speed', label: 'Vitesse moyenne' },
  { key: 'remaining', label: 'Restant' },
  { key: 'time', label: 'Heure' },
]

/** Les deux chiffres montrés, du haut et du bas : jamais deux fois le même en « Auto ». */
export function tileKeys(tiles, { bike, remaining }) {
  const own = bike ? 'speed' : 'pace'
  // Une course libre n'a pas de restant.
  const [mid, right] = [tiles?.mid, tiles?.right].map((k) => (!k || k === 'auto' ? null : k === 'remaining' && remaining === null ? own : k))
  return [mid ?? (right === 'elapsed' ? own : 'elapsed'), right ?? (mid === own ? 'elapsed' : own)]
}

/** Un chiffre et son mot : `key` parmi `LIVE_TILES`. */
export function liveTile(key, { state, moving, remaining }) {
  const avg = state.distance >= 50 ? state.elapsed / (state.distance / 1000) : NaN
  switch (key) {
    case 'elapsed':
      return { value: duration(state.elapsed), label: t('temps') }
    case 'pace':
      return { value: pace(moving), label: t('par {unit}', { unit: unitLabel() }) }
    case 'avgPace':
      return { value: pace(avg), label: t('en moyenne') }
    case 'speed':
      return { value: speed(state.distance, state.elapsed), label: speedLabel() }
    case 'remaining':
      return { value: km(remaining, 1), label: t('{unit} restants', { unit: unitLabel() }) }
    default:
      return { value: clockTime(Date.now()), label: t('heure') }
  }
}

const pct = (part) => `${Math.min(100, Math.max(0, part * 100))}%`

/**
 * Le parcours déroulé : ce qui est fait, où l'on en est, et devant, les
 * passages le long d'une route — en jaune et en rouge, comme sur la carte. Sans
 * parcours, un cran par kilomètre couru.
 *
 * `along` : où l'on en est sur `route`, le tracé suivi, qui repart de zéro à
 * chaque recalcul ; `distance` compte toute la sortie.
 */
export function RouteLine({ route, sport = 'run', distance, along, remaining, laps = 1, stops = [] }) {
  const passages = useMemo(() => (route ? watchList(route, sport).passages : []), [route, sport])
  if (!route) {
    const done = Math.floor(distance / unitM())
    // Un cran par kilomètre ; au-delà de vingt, un sur cinq, sinon ils se touchent.
    const every = done > 20 ? 5 : 1
    return (
      <div className="track" aria-hidden="true">
        <i className="track__done" style={{ width: '100%' }} />
        {Array.from({ length: Math.floor(done / every) }, (_, i) => <i key={i} className="track__km" style={{ left: pct(((i + 1) * every * unitM()) / distance) }} />)}
        <i className="track__dot" style={{ left: '100%' }} />
      </div>
    )
  }
  const total = distance + remaining
  const at = (m) => (total > 0 ? (distance + m - along) / total : 0)
  return (
    <div className="track" aria-hidden="true">
      <i className="track__done" style={{ width: pct(at(along)) }} />
      {passages
        .filter((p) => p.from_m + p.length_m > along)
        .map((p) => {
          const from = Math.max(p.from_m, along)
          return <i key={p.from_m} className={`track__watch k-${p.kind}`} style={{ left: pct(at(from)), width: pct(at(p.from_m + p.length_m) - at(from)) }} />
        })}
      {Array.from({ length: laps - 1 }, (_, i) => <i key={i} className="track__gap" style={{ left: pct((i + 1) / laps) }} />)}
      <i className="track__end" />
      {stops.filter((s) => s.along > along).map((s) => <i key={`${s.kind}${s.along}`} className="track__stop" style={{ left: pct(at(s.along)) }} />)}
      <i className="track__dot" style={{ left: pct(at(along)) }} />
    </div>
  )
}

/** « Signaler », au-dessus du panneau : toujours là, sous le pouce gauche. */
export const ReportButton = ({ onOpen }) => (
  <button className="report" onClick={onOpen}>
    <RunSign name="report" size={30} />
    <span>{t('Signaler')}</span>
  </button>
)

/** Un volet ouvert en courant : il prend la place des chiffres, jamais celle de la carte. */
export function RunSheet({ title, caption = null, onClose, children }) {
  return (
    <section className="runsheet" aria-label={title} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <header>
        <p>
          <b>{title}</b>
          {caption && <span>{caption}</span>}
        </p>
        <button onClick={onClose} aria-label={t('Fermer')} autoFocus><Icon name="close" size={22} /></button>
      </header>
      {children}
    </section>
  )
}

/**
 * Ce que la carte ne sait pas, dit en passant devant.
 *
 * Deux appuis, sans rien à viser : on est devant l'obstacle, c'est la position
 * qui fait le signalement. Le second appui relance aussitôt le calcul d'un
 * autre chemin — voir `report` dans `LiveRun.jsx`.
 */
export const ReportSheet = ({ road, onReport, onClose }) => (
  <RunSheet title={t('Signaler ici')} caption={road} onClose={onClose}>
    <div className="kinds">
      {REPORT_KINDS.map((k) => (
        <button key={k.key} onClick={() => onReport(k.key)}>
          <RunSign name={k.key} size={58} />
          <b>{t(k.label)}</b>
        </button>
      ))}
    </div>
  </RunSheet>
)

/**
 * Collées au bas du panneau, à portée de pouce. En course : le profil, la
 * pause, le SOS. « Terminer » n'apparaît qu'en pause ou à l'arrivée : un bouton
 * d'arrêt touché par erreur en courant effaçait la fin de la sortie.
 *
 * `onHome` : « Rentrer au départ », proposé en pause — c'est là qu'on décide
 * d'abandonner, pas en courant. `onArrived` : on est au bout, et « Terminer la
 * sortie » passe seul devant. Ni petit « Terminer » en double, ni « Reprendre »
 * aussi gros que lui.
 */
export function RunControls({ paused, onFinish, onProfile, onTogglePause, onHome = null, homeBusy = false, free = false, onStopHome = null, onArrived = null, here, distance, elapsed }) {
  const go = paused && !onArrived
  return (
    <div className="live__controls">
      {onArrived ? (
        <button className="wide wide--go" onClick={onArrived}><Icon name="flag" size={22} />{t('Terminer la sortie')}</button>
      ) : (
        paused && onHome && (
          <button className="wide" onClick={onHome} disabled={homeBusy}><Icon name="home" size={21} />{homeBusy ? t('Calcul…') : t('Rentrer au départ')}</button>
        )
      )}
      <div className={`runctl ${!onArrived && (paused || onProfile || free) ? '' : 'runctl--two'}`}>
        {onArrived ? null : paused ? (
          <button className="runctl__side" onClick={onFinish}>
            <Icon name="stop" size={22} />
            <span>{t('Terminer')}</span>
          </button>
        ) : (
          free ? (
            <button className="runctl__side" onClick={onStopHome ?? onHome} disabled={homeBusy} aria-label={onStopHome ? t('Annuler le retour') : t('Rentrer au départ')}>
              <Icon name={onStopHome ? 'close' : 'home'} size={22} />
              <span>{onStopHome ? t('Annuler') : homeBusy ? t('Calcul…') : t('Rentrer')}</span>
            </button>
          ) : onProfile && (
            <button className="runctl__side" onClick={onProfile} aria-label={t('Voir le dénivelé prévu')}>
              <Icon name="mountain" size={22} />
              <span>{t('Dénivelé')}</span>
            </button>
          )
        )}
        <button className={`runctl__main ${go ? 'runctl__main--go' : ''}`} onClick={onTogglePause} aria-label={paused ? t('Reprendre') : t('Mettre en pause')}>
          <Icon name={paused ? 'play' : 'pause'} size={22} strokeWidth={2.4} />
          {paused ? t('Reprendre') : t('Pause')}
        </button>
        <SosButton position={here} distance={distance} elapsed={elapsed} />
      </div>
    </div>
  )
}
