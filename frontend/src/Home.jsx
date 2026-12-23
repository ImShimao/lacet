/**
 * L'accueil : ce qu'on veut courir aujourd'hui, en un grand chiffre.
 *
 * Quatre façons de partir — une boucle, une séance, un trajet, ou libre —, la
 * longueur à la règle ou au clavier, et le temps qu'elle prendra à cette
 * personne-là. Le départ est dans la barre du haut, où il se cherche ; ici, il ne
 * reste que la demande.
 */
import { useEffect, useRef, useState } from 'react'
import { Segmented } from './Controls.jsx'
import { EFFORTS, LEARN_RUNS, effortFor, monthRuns } from './effort'
import { RELIEFS, TERRAINS, expectedKm, expectedMinutes, formatDistance, formatKm, secondsPerKm } from './FiltersSheet.jsx'
import { pace } from './format'
import Frieze, { HillPic } from './Frieze.jsx'
import Icon, { SolidIcon } from './Icon.jsx'
import NumberSheet from './NumberSheet.jsx'
import PaceSheet from './PaceSheet.jsx'
import { TripPic } from './Pictos.jsx'
import { haptic } from './platform'
import { requirePlus } from './plus'
import PlusTag from './PlusTag.jsx'
import { presets } from './presets'
import { filterCount } from './request'
import { minutes } from './runFormat'
import { fromKm, speedIn, speedLabel, toKm, unitLabel, units } from './units'
import { KINDS, friezeOf, workoutLine, workoutName, workoutOf } from './workouts'
import { dec, lang, t, tn } from './i18n'

// Ce que règle la règle de l'accueil, selon le sport et le mode : bornes, pas,
// et une grande graduation tous les `major` pas.
export const QUICK = {
  run: { min: 1, max: 42, step: 0.5, major: 10 },
  bike: { min: 5, max: 200, step: 5, major: 5 },
  duration: { min: 10, max: 300, step: 5, major: 6 },
}
// L'écart entre deux graduations, en pixels.
const TICK = 12

/** La règle graduée : elle défile sous le pouce, l'aiguille reste au milieu. */
export function Ruler({ value, cfg, label, text, onSet }) {
  const ref = useRef(null)
  const clampStep = (v) => Math.min(cfg.max, Math.max(cfg.min, cfg.min + Math.round((v - cfg.min) / cfg.step) * cfg.step))
  const set = (v) => {
    const next = Math.round(clampStep(v) * 1000) / 1000
    // Au-delà du bout de la règle (60 km tapés au clavier), son défilement n'est pas un choix.
    if (next === value || next === Math.round(clampStep(value) * 1000) / 1000) return
    haptic('tickHaptic')
    onSet(next)
  }

  // La règle suit la valeur quand elle change d'ailleurs (clavier, sport,
  // changement de mode). Un défilement au doigt ne la contredit pas : il
  // tombe déjà à moins d'un demi-cran de la valeur qu'il vient de poser.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const target = ((clampStep(value) - cfg.min) / cfg.step) * TICK
    if (Math.abs(el.scrollLeft - target) > TICK / 2) el.scrollLeft = target
  })

  const width = ((cfg.max - cfg.min) / cfg.step) * TICK + 1
  const shape = {
    width,
    '--major': `${cfg.major * TICK}px`,
    // Les grandes graduations tombent sur les nombres ronds (5, 10, 15 km).
    '--offset': `${((Math.ceil(cfg.min / (cfg.major * cfg.step)) * cfg.major * cfg.step - cfg.min) / cfg.step) * TICK}px`,
  }
  return (
    <div className="ruler">
      <div
        ref={ref}
        className="ruler__track"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={cfg.min}
        aria-valuemax={cfg.max}
        aria-valuenow={value}
        aria-valuetext={text}
        onScroll={(e) => set(cfg.min + Math.round(e.currentTarget.scrollLeft / TICK) * cfg.step)}
        // Au doigt, la bande défile d'elle-même. À la souris (l'aperçu sur
        // ordinateur), il faut la tirer, ou tourner la molette.
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse') return
          const el = e.currentTarget
          const x0 = e.clientX
          const s0 = el.scrollLeft
          const move = (ev) => (el.scrollLeft = s0 - (ev.clientX - x0))
          const up = () => {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', up)
        }}
        onWheel={(e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
        }}
        onKeyDown={(e) => {
          const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
          if (!d) return
          e.preventDefault()
          set(value + d * cfg.step)
        }}
      >
        <span className="ruler__pad" />
        <span className="ruler__ticks" style={shape}>
          {/* Le chemin déjà dans la demande, en bleu jusqu'à l'aiguille. */}
          <i style={{ width: ((clampStep(value) - cfg.min) / cfg.step) * TICK }} />
        </span>
        <span className="ruler__pad" />
      </div>
      <span className="ruler__needle" aria-hidden="true" />
    </div>
  )
}

/** Ce que ces réglages demandent à cette personne : le mot d'`effortFor`, montée attendue comprise. */
function effortWord(params, history) {
  const flatKm = (expectedMinutes(params) * 60) / secondsPerKm(params)
  const effort = effortFor({ distance_m: flatKm * 1000 }, history, params.sport)
  return effort && EFFORTS[effort.level]
}

/**
 * Le grand chiffre, ce qu'il donne à côté, la règle et les raccourcis.
 * `compact` : une seule ligne, pour le trajet « plus long ».
 */
function QuickLength({ params, history, learned, onQuickParams, compact = false }) {
  const [sheet, setSheet] = useState(null)
  const duration = params.mode === 'duration'
  const bike = params.sport === 'bike'
  const key = duration ? 'duration_min' : 'distance_km'
  const cfg = duration ? QUICK.duration : bike ? QUICK.bike : QUICK.run
  const value = params[key]
  // shortcut: en miles, la règle garde ses crans d'un demi-kilomètre ; seul le chiffre est converti.
  const distance = (km) => (units() === 'mi' ? formatKm(Math.round(fromKm(km) * 10) / 10) : formatDistance(km))
  const shown = duration
    ? minutes(value)
    : params.range_km
      ? params.range_km.map(distance).join('–')
      : distance(Math.round(value * 10) / 10)
  const set = (next) => onQuickParams({ [key]: next, mode: duration ? 'duration' : 'distance', ...(duration ? {} : { range_km: null }) })

  const km = expectedKm(params)
  const time = minutes(Math.round(expectedMinutes(params)))
  const perKm = (expectedMinutes(params) * 60) / km
  const speed = bike || params.speedUnit === 'speed'
  const rhythm = speed ? formatKm(Math.round(speedIn(3600 / perKm) * 10) / 10) : pace(perKm)
  const rhythmLabel = speed ? speedLabel() : units() === 'mi' ? t('par mile') : t('par km')
  const other = duration ? [distance(Math.round(km * 10) / 10), t('{unit} environ', { unit: unitLabel() })] : [time, t('temps')]

  const quick = presets(duration ? 'duration' : bike ? 'bike' : 'run').map((p) => {
    const target = duration ? p : Math.round(toKm(p) * 1000) / 1000
    return { p, target, word: effortWord({ ...params, mode: duration ? 'duration' : 'distance', [key]: target }, history) }
  })
  const runs = monthRuns(history, params.sport).length
  const visible = !params.hiddenFilters?.includes('presets')

  return (
    <div className="dist">
      <div className={compact ? 'num num--row' : 'num'}>
        <div className="num__big">
          <button className="num__value" onClick={() => setSheet('number')} aria-label={duration ? t('Taper la durée, {v}', { v: shown }) : t('Taper la distance, {v}', { v: `${shown} ${unitLabel()}` })}>
            {/* La clé relance le petit battement à chaque cran. */}
            <b key={shown} data-long={shown.length > 4 || undefined}>{shown}</b>
          </button>
          <button className="num__unit" onClick={() => onQuickParams({ mode: duration ? 'distance' : 'duration' })} aria-label={duration ? t('Choisir une distance') : t('Choisir une durée')}>
            {duration ? t('durée') : units() === 'mi' ? t('miles') : t('kilomètres')}
            <Icon name="updown" size={16} />
          </button>
        </div>
        <button className="num__side" onClick={() => setSheet('pace')} aria-label={t('Ton rythme : {a} {b}, {c} {d}', { a: other[0], b: other[1], c: rhythm, d: rhythmLabel })}>
          <span><b>{other[0]}</b><small>{other[1]}</small></span>
          <span><b>{rhythm}</b><small>{rhythmLabel}</small></span>
        </button>
      </div>
      <Ruler value={value} cfg={cfg} label={duration ? t('Durée de la sortie') : t('Distance de la boucle')} text={duration ? shown : `${shown} ${unitLabel()}`} onSet={set} />
      {visible && !compact && (
        <>
          <div className="quick">
            {quick.map(({ p, target, word }) => (
              <button
                key={p}
                aria-pressed={!params.range_km && Math.abs(target - value) < 0.01}
                onClick={() => {
                  haptic('tickHaptic')
                  set(target)
                }}
              >
                <span>{duration ? minutes(p) : <>{String(p).replace('.', dec())}<small> {unitLabel()}</small></>}</span>
                {word && <em>{t(word)}</em>}
              </button>
            ))}
          </div>
          {/* D'où viennent ces mots : sans la ligne, « facile » passe pour un avis général. */}
          {runs >= LEARN_RUNS ? (
            <p className="quick__who">{t('pour toi, d’après tes {n} sorties du mois', { n: runs })}</p>
          ) : (
            runs > 0 && <p className="quick__who">{tn('Encore {n} sortie pour savoir ce qui est facile pour toi', 'Encore {n} sorties pour savoir ce qui est facile pour toi', LEARN_RUNS - runs, { n: LEARN_RUNS - runs })}</p>
          )}
        </>
      )}
      {sheet === 'number' && (
        <NumberSheet params={params} onClose={() => setSheet(null)} onChange={(patch) => { onQuickParams(patch); setSheet(null) }} />
      )}
      {sheet === 'pace' && (
        <PaceSheet params={params} history={history} learned={learned} onClose={() => setSheet(null)} onChange={(patch) => { onQuickParams(patch); setSheet(null) }} />
      )}
    </div>
  )
}

const TRIPS = [
  ['oneway', 'Au plus court'],
  ['stretch', 'Plus long'],
  ['round', 'Aller-retour'],
]

/** Les séances : un dessin, un nom, et le dernier réglage de chacune. */
function Workouts({ workouts: { last, kept }, easy, onWorkout }) {
  return (
    <>
      <div className="works">
        {Object.keys(KINDS).map((kind) => {
          const w = workoutOf(kind, last)
          const { label, sub } = KINDS[kind]
          return (
            <button key={kind} onClick={() => onWorkout(w)}>
              {/* Quelques barres suffisent à la reconnaître ; l'aller et le retour n'y disent rien. */}
              {kind === 'hill' ? <HillPic /> : <Frieze bars={friezeOf({ ...w, n: Math.min(w.n, 5) }, easy).slice(1, -1)} />}
              <b>{t(label)}</b>
              {/* « pour commencer », tant qu'on n'y a pas touché : c'est la porte d'entrée. */}
              <small>{sub && !last[kind] ? t(sub) : workoutName(w)}</small>
            </button>
          )
        })}
        {/* Milo ne lit que le français. */}
        {lang() === 'fr' && (
          <button onClick={() => onWorkout(last.mine ?? { text: '' })}>
            <span className="works__write">5 fois 400 m<i /></span>
            <b>{t('La mienne')}</b>
            <small>{last.mine?.name ?? 'je l’écris'}</small>
          </button>
        )}
      </div>
      {kept.length > 0 && (
        <div className="works__kept" role="group" aria-label={t('Séances gardées')}>
          {kept.map((w) => (
            <button key={JSON.stringify(w)} onClick={() => onWorkout(w)} aria-label={workoutLine(w)}><SolidIcon name="heart" size={16} />{workoutName(w)}</button>
          ))}
        </div>
      )}
    </>
  )
}

export default function Home({
  start,
  params,
  history = [],
  learned = null,
  goal = 'loop',
  onGoal,
  destination = null,
  tripKind = 'oneway',
  onTripKind,
  onQuickParams,
  onOpenFilters,
  onSearch,
  onFreeRun = null,
  workouts = { last: {}, kept: [] },
  onWorkout = null,
  locating = false,
}) {
  const bike = params.sport === 'bike'
  const terrain = (TERRAINS[params.sport] ?? TERRAINS.run).find((x) => x.key === params.surface)
  const relief = RELIEFS.find((r) => r.key === params.elevation)
  const count = filterCount(params)
  const journey = goal === 'journey'
  // Un filtre caché dans « Mon compte › Accueil » n'a plus son bouton ici non plus.
  const hidden = (key) => params.hiddenFilters?.includes(key)
  return (
    <div className="panel panel--home">
      <Segmented
        options={[
          { key: 'loop', label: t('Boucle') },
          ...(onWorkout && !bike ? [{ key: 'workout', label: <>{t('Séance')}<PlusTag /></> }] : []),
          { key: 'journey', label: <>{t('Aller à…')}<PlusTag /></> },
          ...(onFreeRun ? [{ key: 'free', label: t('Libre') }] : []),
        ]}
        value={goal}
        onChange={(next) => (['journey', 'workout'].includes(next) && !requirePlus(next) ? null : onGoal(next))}
      />
      {goal === 'workout' ? (
        <Workouts {...{ workouts, onWorkout }} easy={secondsPerKm(params)} />
      ) : goal === 'free' ? (
        <>
          <div className="num" aria-hidden="true">
            <div className="num__big"><span className="num__value"><b>{`0${dec()}0`}</b></span><span className="num__unit">{units() === 'mi' ? t('miles') : t('kilomètres')}</span></div>
            <div className="num__side">
              <span><b>0:00</b><small>{t('temps')}</small></span>
              <span><b>–</b><small>{bike ? speedLabel() : units() === 'mi' ? t('par mile') : t('par km')}</small></span>
            </div>
          </div>
          <p className="home__say">{bike ? t('Sans parcours : roule où tu veux, Lacet mesure.') : t('Sans parcours : cours où tu veux, Lacet mesure.')}</p>
          <button className="btn btn--primary btn--big" onClick={onFreeRun}><Icon name="play" size={19} />{t('Démarrer')}</button>
        </>
      ) : (
        <>
          {journey ? (
            <>
              <div className="trips" role="radiogroup" aria-label={t('Type de trajet')}>
                {TRIPS.map(([key, label]) => (
                  <button key={key} role="radio" aria-checked={tripKind === key} onClick={() => onTripKind(key)}><TripPic kind={key} /><b>{t(label)}</b></button>
                ))}
              </div>
              {tripKind === 'stretch' && <QuickLength compact {...{ params, history, learned, onQuickParams }} />}
            </>
          ) : (
            <QuickLength {...{ params, history, learned, onQuickParams }} />
          )}
          {/* Ce qui est réglé, et la porte des filtres : les trois ouvrent la même page. */}
          <div className="looks" data-bike={bike || undefined}>
            {bike && <button className="looks__on" onClick={onOpenFilters} aria-label={t('À vélo')}><Icon name="bike" size={23} /></button>}
            {!hidden('terrain') && <button onClick={onOpenFilters}><Icon name={terrain?.icon} size={20} /><span>{t(terrain?.label)}</span></button>}
            {!journey && !hidden('relief') && (
              <button onClick={onOpenFilters}>
                <Icon name={params.climb_m != null ? 'trendUp' : relief?.icon} size={20} /><span>{params.climb_m != null ? `${params.climb_most ? '≤ ' : ''}${params.climb_m} m` : t(relief?.label)}</span>
              </button>
            )}
            <button onClick={onOpenFilters} aria-label={count ? tn('Filtres, {n} choix', 'Filtres, {n} choix', count, { n: count }) : t('Filtres')}>
              <Icon name="sliders" size={20} />{!bike && <span>{t('Filtres')}</span>}{count > 0 && <em>{count}</em>}
            </button>
          </div>
          <button className="btn btn--primary btn--big" onClick={onSearch} disabled={!start && locating}>
            {journey ? (destination ? t('Trouver mon trajet') : t('Choisir l\'arrivée')) : t('Trouver ma boucle')}
          </button>
        </>
      )}
    </div>
  )
}
