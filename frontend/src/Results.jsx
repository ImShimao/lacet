/**
 * Les boucles trouvées. Repliée, la feuille montre de quoi choisir : les
 * vignettes, puis la boucle qu'on regarde. Dépliée, c'est sa fiche : sur quoi
 * repose la note, l'effort, le relief, et ce qu'on peut en faire.
 */
import { useMemo, useState } from 'react'
import Icon, { SolidIcon } from './Icon.jsx'
import Compare from './Compare.jsx'
import EffortBars from './EffortBars.jsx'
import Frieze from './Frieze.jsx'
import RouteCards from './RouteCards.jsx'
import RouteStrip, { MiniProfile } from './RouteStrip.jsx'
import SafetyPanel, { Dodged, Grade, SafetyRow, metres } from './SafetyPanel.jsx'
import { SendModal } from './SendSheet.jsx'
import { StopsList } from './Stops.jsx'
import { DEFAULTS, formatDistance } from './FiltersSheet.jsx'
import { downloadGpx } from './api'
import { EFFORTS, effortFor, energy, learnedPace, routeFactor } from './effort'
import { km, wholeShares } from './format'
import { alreadyRun } from './knownRoutes'
import Messages from './Messages.jsx'
import { resultMessages } from './messages'
import { requirePlus } from './plus'
import PlusTag from './PlusTag.jsx'
import { capitalize, clockTime, minutes, turnIcon } from './runFormat'
import { routeName, stepWords } from './stepText'
import { speedIn, speedLabel, unitLabel } from './units'
import { droppable, heldWishes, holdsRequest } from './wishes'
import { friezeOfRoute, partWords } from './workouts'

import { t, tn } from './i18n'

const time = (seconds) => minutes(Math.round((seconds || 0) / 60))

/** Un chiffre et ce qu'il veut dire. */
function Figure({ value, unit = null, label, main = false }) {
  return (
    <p className={main ? 'figure figure--main' : 'figure'}>
      <b>
        {value}
        {unit && <small>{unit}</small>}
      </b>
      {label && <span>{label}</span>}
    </p>
  )
}

/**
 * Le chemin trouvé pour une séance : ce qu'il tient, ses chiffres, et la séance
 * dessinée avec ses vrais temps d'aller et de retour. Ce que Lacet ne sait pas
 * — un relief qui n'a pas répondu — se dit, au lieu de passer pour du plat.
 */
function WorkoutFound({ route, onNext, heart }) {
  const { workout: w } = route
  const hill = w.kind === 'hill'
  const m = metres(w.to_m - w.from_m)
  const where = hill
    ? t('{n} montées de {m}', { n: w.count, m })
    : w.turns ? tn('{m}, {n} demi-tour', '{m}, {n} demi-tours', w.turns, { m, n: w.turns }) : t('{m}, sans demi-tour', { m })
  const holds = [
    hill && t('Ça monte à {n} %', { n: Math.round(w.grade * 100) }),
    w.carfree ? t('Sans voitures') : t('Rue calme'),
    w.flat && t('Plat'),
    w.clear && t('Rien à traverser'),
  ].filter(Boolean)
  return (
    <>
      <div className="loop__title">
        <h2>{routeName(route.name)}</h2>
        {onNext && <button className="heart" onClick={onNext} aria-label={t('Un autre chemin')}><Icon name="shuffle" size={23} /></button>}
        {heart}
      </div>
      <p className="loop__why">{w.beside ? t('sur le chemin à côté : {what}', { what: where }) : where}</p>
      <ul className="wishes">
        {holds.map((label) => <li key={label}><i><Icon name="check" size={13} /></i><b>{label}</b></li>)}
        {!hill && w.flat === null && <li className="wishes--miss"><i>?</i><b>{t('Relief inconnu')}</b></li>}
      </ul>
      <div className="figures">
        <Figure main value={km(route.distance_m, 1)} unit={unitLabel()} />
        <Figure value={time(route.duration_s)} label={t('en tout')} />
        {hill ? (
          <Figure value={route.ascent_m == null ? '—' : `+${Math.round(route.ascent_m)} m`} label={t('de montée')} />
        ) : (
          <Figure value={t('{a} sur {b}', { a: w.quiet, b: w.count })} label={w.flat === false ? t('à plat') : t('au calme')} />
        )}
      </div>
      <div className="friezed">
        <Frieze bars={friezeOfRoute(w)} />
        <p>
          <span>{t('aller')} <b>{time(w.warm_s)}</b></span>
          {/* Une pyramide n'a pas de nom court : ses barres le disent. */}
          <span>{w.parts.every((p) => !p.fast || partWords(p) === partWords(w.parts[0])) ? `${w.count} × ${partWords(w.parts[0])}` : t('{n} fois', { n: w.count })}</span>
          <span>{t('retour')} <b>{time(w.home_s)}</b></span>
        </p>
      </div>
    </>
  )
}

export default function Results({
  result,
  selected,
  sheet = 'peek',
  params,
  history = [],
  snapped = null,
  freshImport = false,
  isFavorite,
  onSelect,
  onSearch,
  onSearchWith = null,
  onRegenerate = null,
  onReverse = null,
  reversing = false,
  detour = null,
  onReturnTrip = null,
  onFavorite,
  onStart = null,
  onFreeRun = null,
  onScrub,
  onShowStep,
  onOpenDetail,
  onCompare = null,
  onPeek = null,
  onFlyover = null,
  sharing = false,
  onSharing = null,
  stops = { stops: [], loading: false, complete: true },
  poiPrefs = null,
}) {
  const [exporting, setExporting] = useState(false)
  const { routes, meta } = result
  const { sport } = params
  const isJourney = Boolean(meta.journey)
  const workout = Boolean(selected.workout)
  // Un favori rouvert ou un fichier importé ne répond à aucune demande : lui
  // reprocher de « rater » les réglages du jour n'aurait pas de sens.
  const searched = Boolean(result.request) && !isJourney && !workout
  const known = useMemo(() => new Map(routes.map((r) => [r.id, alreadyRun(r, history)]).filter(([, found]) => found)), [routes, history])
  const held = useMemo(() => new Set(searched ? routes.filter((r) => holdsRequest(r, params)).map((r) => r.id) : []), [routes, params, searched])
  // Une séance est plus dure que ses kilomètres : « facile » y mentirait.
  const effort = useMemo(() => (workout ? null : effortFor(selected, history, sport)), [selected, workout, history, sport])
  // Sur un réglage d'origine jamais touché, ce n'est encore l'allure de personne.
  const own = sport === 'run' && (params.pace_sec_per_km !== DEFAULTS.pace_sec_per_km || learnedPace(history) !== null)

  const exportGpx = async () => {
    setExporting(true)
    try {
      await downloadGpx(selected.name, selected.geometry, selected.elevation_profile?.map((p) => p.ele_m) || null, sport)
    } finally {
      setExporting(false)
    }
  }
  const send = sharing && <SendModal route={selected} sport={sport} onSend={exportGpx} busy={exporting} onClose={() => onSharing(false)} />

  const next = routes.length > 1 ? () => onSelect(routes[(routes.findIndex((r) => r.id === selected.id) + 1) % routes.length]) : null
  const heart = (
    <button
      className={`heart ${isFavorite ? 'heart--on' : ''}`}
      onClick={onFavorite}
      aria-label={isFavorite ? t('Retirer des favoris') : t('Enregistrer en favori')}
      aria-pressed={Boolean(isFavorite)}
    >
      {isFavorite ? <SolidIcon name="heart" size={25} /> : <Icon name="heart" size={25} />}
    </button>
  )
  const go = (
    <div className="actionbar">
      {onStart ? (
        <button className="btn btn--primary btn--big" onClick={onStart}>
          <SolidIcon name="play" size={18} />{t('Démarrer')}</button>
      ) : (
        <button className="btn btn--primary btn--big" onClick={() => onSharing?.(true)}>
          <Icon name="share" size={18} />{t('Exporter en GPX')}</button>
      )}
    </div>
  )

  if (sheet === 'compare') {
    return (
      <div className="panel panel--results panel--compare">
        <Compare routes={routes} selected={selected} params={params} onSelect={onSelect} />
        <div className="actionbar">
          <button className="btn btn--primary btn--big" onClick={onPeek}>{t('Choisir celle-ci')}</button>
        </div>
      </div>
    )
  }

  const duration = <Figure value={time(selected.duration_s)} label={own ? t('à ton rythme') : t('estimée')} />
  const climb = <Figure value={selected.ascent_m == null ? '—' : `+${Math.round(selected.ascent_m)} m`} label={t('de montée')} />
  const message = <Messages list={resultMessages({ meta, params, routes, selected, snapped, known: known.get(selected.id), freshImport, searched, all: sheet === 'full', onSearch, onSearchWith })} />

  if (sheet !== 'full' && workout) {
    return (
      <div className="panel panel--results">
        <WorkoutFound route={selected} onNext={next} heart={heart} />
        <SafetyRow route={selected} sport={sport} onOpen={onOpenDetail} />
        {message}
        {go}
        {send}
      </div>
    )
  }

  if (sheet !== 'full') {
    const wishes = searched ? heldWishes(selected, params) : []
    const far = searched && params.mode === 'distance' && Math.abs(selected.distance_m / (params.distance_km * 1000) - 1) > 0.1
    const lobes = lapsText(selected)
    return (
      <div className="panel panel--results">
        <RouteCards {...{ routes, selected, onSelect, onOpenDetail, known, held }}>
          {routes.length > 1 && onCompare && (
            <button className="rcard rcard--compare" onClick={() => requirePlus('compare') && onCompare()}>
              <Icon name="chart" size={21} />
              <span>{t('Comparer')}</span>
              <PlusTag />
            </button>
          )}
        </RouteCards>
        <div className="loop__title">
          <h2>{routeName(selected.name)}</h2>
          {heart}
        </div>
        {(far || lobes) && (
          <p className="loop__why">
            {[lobes, far && t('La plus proche de tes {km} {unit}', { km: formatDistance(params.distance_km), unit: unitLabel() })].filter(Boolean).join(' · ')}
          </p>
        )}
        {wishes.length > 0 && (
          <ul className="wishes">
            {wishes.map((w) => (
              <li key={w.key} className={w.ok ? '' : 'wishes--miss'}>
                <i>{w.ok ? <Icon name="check" size={13} /> : '≠'}</i>
                <b>{w.label}</b>
                {w.note && <span>{w.note}</span>}
              </li>
            ))}
          </ul>
        )}
        <div className="figures">
          <Figure main value={km(selected.distance_m, 1)} unit={unitLabel()} />
          {duration}
          {effort ? <Figure value={capitalize(t(EFFORTS[effort.level]))} label={t('pour toi')} /> : climb}
        </div>
        <MiniProfile route={selected} sport={sport} />
        <SafetyRow route={selected} sport={sport} onOpen={onOpenDetail} />
        {message}
        {go}
        {send}
      </div>
    )
  }

  return (
    <div className="panel panel--results panel--sheet">
      <div className="sheet__head">
        <button className="sheet__back" onClick={onPeek} aria-label={t('Revenir aux boucles')}><Icon name="chevronLeft" size={22} /></button>
        <Grade grade={selected.safety?.grade} className="grade--big" />
        <h2>{routeName(selected.name)}</h2>
        {heart}
      </div>
      <div className="figures figures--sheet">
        <Figure value={km(selected.distance_m, 1)} unit={unitLabel()} label={t('distance')} />
        {duration}
        {climb}
      </div>
      {message}
      <Laps route={selected} chosen={(params.form ?? 'auto') !== 'auto' || routes.some((r) => r.laps === 1)} />
      {detour?.before && <Dodged before={detour.before} route={selected} sport={sport} onUndo={detour.undo} />}
      <SafetyPanel route={selected} sport={sport} onShow={onShowStep} detour={workout ? null : detour} />
      {effort && <EffortBars effort={effort} />}
      <RouteStrip route={selected} onScrub={onScrub} sport={sport} />

      <div className="loopacts" role="group" aria-label={t('Ce parcours')}>
        {/* Le sens décide des côtes qu'on prend en montant, du vent qu'on a dans
            le dos à la fin, et de chaque consigne de virage. */}
        {onReverse && (
          <button className={`loopact ${selected.reversed ? 'loopact--on' : ''}`} onClick={onReverse} disabled={reversing} aria-pressed={Boolean(selected.reversed)}>
            <Icon name="uturn" size={21} />
            <span>{t('Autre sens')}</span>
          </button>
        )}
        {onFlyover && (
          <button className="loopact" onClick={onFlyover}>
            <b>3D</b>
            <span>{t('Survol')}<PlusTag /></span>
          </button>
        )}
        {/* Un trajet ne se régénère pas — ses trois chemins sont déjà là —, mais
            il a un retour, avec ses propres sens uniques et parfois une autre note. */}
        {isJourney ? (
          onReturnTrip && (
            <button className="loopact" onClick={onReturnTrip}>
              <Icon name="uturn" size={21} />
              <span>{t('Trajet retour')}</span>
            </button>
          )
        ) : (
          (!workout || next) && (
            <button className="loopact" onClick={workout ? next : (onRegenerate ?? onSearch)}>
              <Icon name="shuffle" size={21} />
              <span>{workout ? t('Un autre chemin') : t('Autres boucles')}</span>
            </button>
          )
        )}
      </div>

      <BeforeGoing meta={meta} duration={selected.duration_s} />

      <div className="sheetrows">
        <Surfaces route={selected} />
        {sport === 'run' && params.weight_kg > 0 && (
          <p className="sheetrow">
            <Icon name="flame" size={21} />
            <b>{t('Énergie')}</b>
            <span>{t('≈ {v1} kcal', { v1: Math.round(energy(selected.distance_m, params.weight_kg, sport, routeFactor(selected.elevation_profile))) })}</span>
          </p>
        )}
        <StopsList {...stops} prefs={poiPrefs} distance={selected.distance_m} />
        {selected.instructions?.length > 2 && <RouteSteps steps={selected.instructions} onShow={onShowStep} />}
        {routes.length > 1 && onCompare && !workout && (
          <button className="sheetrow" onClick={() => requirePlus('compare') && onCompare()}>
            <Icon name="chart" size={21} />
            <b>{t('Comparer les {length} boucles', { length: routes.length })}<PlusTag /></b>
            <Icon name="chevronRight" size={18} />
          </button>
        )}
        {onFreeRun && (
          <button className="sheetrow" onClick={onFreeRun}>
            <Icon name="run" size={21} />
            <b>{t('Courir sans itinéraire')}</b>
            <Icon name="chevronRight" size={18} />
          </button>
        )}
      </div>
      {go}
      {send}
    </div>
  )
}

/** « 5,1 + 4,8 km » pour un « 8 », « 5,0 km × 2 » pour des tours ; rien sinon. */
function lapsText(r) {
  if (r.figure_eight) return `${r.lap_distances_m.map((m) => km(m, 1)).join(' + ')} ${unitLabel()}`
  return r.laps > 1 ? `${km(r.lap_distance_m, 1)} ${unitLabel()} × ${r.laps}` : null
}

function Laps({ route, chosen }) {
  const text = lapsText(route)
  if (!text) return null
  return (
    <p className="sheetrow">
      <Icon name="repeat" size={21} />
      <b>{text}</b>
      <span>
        {route.figure_eight
          ? route.laps === 3 ? t('Trois boucles différentes, tu repasses au départ') : t('Deux boucles différentes, tu repasses au départ')
          : // Ne l'affirmer que quand c'est vrai : la liste peut mêler des boucles
            // entières et des tours, et quand on les a demandés, c'est un choix.
            chosen ? t('le même tour, à parcourir {laps} fois', { laps: route.laps }) : t('le même tour, à parcourir {laps} fois : aucune boucle entière ne convient ici', { laps: route.laps })}
      </span>
    </p>
  )
}

const WINDS = ['vent du nord', 'vent du nord-est', 'vent d’est', 'vent du sud-est', 'vent du sud', 'vent du sud-ouest', 'vent d’ouest', 'vent du nord-ouest']

/** L'heure du retour, le temps qu'il fait, et le vent s'il se sent en courant. */
function BeforeGoing({ meta: { weather, wind }, duration }) {
  if (!(duration > 0) && !weather && !wind) return null
  return (
    <section>
      <h3 className="sheet__h">{t('Avant de partir')}</h3>
      <div className="figures figures--sheet">
        {duration > 0 && <Figure value={clockTime(Date.now() + duration * 1000)} label={t('retour prévu')} />}
        {Number.isFinite(weather?.temp_c) && <Figure value={`${Math.round(weather.temp_c)}°`} label={weather.rain_mm >= 0.2 ? t('pluie') : t('temps sec')} />}
        {/* Le cap annoncé est celui d'où le vent vient, comme dans la météo. */}
        {wind && <Figure value={Math.round(speedIn(wind.speed_kmh))} unit={speedLabel()} label={t(WINDS[Math.round(((wind.bearing + 180) % 360) / 45) % 8])} />}
      </div>
    </section>
  )
}

/** « 80 % bitume · 20 % chemin ». */
function Surfaces({ route: { surfaces: s, distance_m, workout } }) {
  // Une séance refait plusieurs fois le même bout : les parts se comptent sur le chemin.
  const total = workout?.path_m ?? distance_m
  const parts = [
    [s?.paved_m, 'bitume'],
    [s?.gravel_m, 'chemin'],
    [s?.trail_m, 'sentier'],
    [s?.unknown_m, 'indéterminé'],
  ].filter(([m]) => m / total >= 0.005)
  if (!parts.length) return null
  const shares = wholeShares(parts.map(([m]) => m))
  return (
    <p className="sheetrow">
      <Icon name="road" size={21} />
      <b>{t('Surface')}</b>
      {/* Des espaces insécables : « 1 % » finissait une ligne, « sentier » ouvrait la suivante. */}
      <span>{parts.map(([, name], i) => `${shares[i]}\u00a0%\u00a0${t(name)}`).join(' · ')}</span>
    </p>
  )
}

/**
 * La feuille de route : chaque consigne, à son kilomètre. On la lit avant de
 * partir — repérer le virage qui piège, la rue qu'on ne connaît pas — et un
 * toucher montre l'endroit sur la carte. Repliée : la voix la dira en courant.
 */
function RouteSteps({ steps, onShow }) {
  return (
    <details className="more steps">
      <summary>
        <Icon name="list" size={21} />
        <b>{t('Feuille de route')}</b>
        <span>{t('{length} consignes', { length: steps.length })}</span>
        <Icon name="chevronDown" size={18} />
      </summary>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>
            <button
              onClick={() => s.lon != null && onShow?.([s.lon, s.lat])}
              aria-label={t('{text}, à {v2} {v3} — montrer sur la carte', { text: stepWords(s), v2: km(s.dist_m, 1), v3: unitLabel() })}
            >
              <Icon name={turnIcon(s.turn)} size={17} />
              <em>{km(s.dist_m, 1)}</em>
              <span>{stepWords(s)}</span>
            </button>
          </li>
        ))}
      </ol>
    </details>
  )
}

/** Aucune boucle : chaque filtre s'enlève d'un toucher, et la recherche repart. */
export function NothingFound({ params, meta, onSearchWith, onOpenFilters, onMoveStart, onZones, onFreeRun }) {
  const drops = meta.journey || !onSearchWith ? [] : droppable(params)
  // « À éviter » se retire motif par motif : les réunir d'un coup, c'est tout enlever.
  const all = { ...Object.assign({}, ...drops.map((d) => d.patch)), ...(params.avoid && { avoid: params.avoid.filter((k) => !drops.some((d) => d.key === k)) }) }
  return (
    <div className="panel panel--nothing">
      <h2>{t('Rien trouvé ici')}</h2>
      <p>{drops.length || meta.zoned ? t('Enlève un filtre, ça repart :') : t(meta.message)}</p>
      {(drops.length > 0 || meta.zoned) && (
        <ul className="wishes">
          {drops.map((d) => (
            <li key={d.key}>
              <button onClick={() => onSearchWith(d.patch)} aria-label={t('Enlever « {label} »', { label: d.label })}>
                <Icon name={d.icon} size={20} />
                <b>{d.label}</b>
                <i><Icon name="close" size={14} /></i>
              </button>
            </li>
          ))}
          {meta.zoned && (
            <li>
              <button onClick={onZones}>
                <Icon name="zone" size={20} />
                <b>{t('Mes zones')}</b>
                <i><Icon name="chevronRight" size={14} /></i>
              </button>
            </li>
          )}
        </ul>
      )}
      {drops.length ? (
        <button className="btn btn--primary btn--big" onClick={() => onSearchWith(all)}>{t('Chercher sans filtre')}</button>
      ) : (
        <button className="btn btn--primary btn--big" onClick={onOpenFilters}>{t('Modifier les filtres')}</button>
      )}
      <div className="loopacts loopacts--row">
        {onMoveStart && (
          <button className="loopact" onClick={onMoveStart}>
            <Icon name="pin" size={20} />
            <span>{t('Autre départ')}</span>
          </button>
        )}
        {onFreeRun && (
          <button className="loopact" onClick={onFreeRun}>
            <Icon name="run" size={20} />
            <span>{t('Course libre')}</span>
          </button>
        )}
      </div>
    </div>
  )
}
