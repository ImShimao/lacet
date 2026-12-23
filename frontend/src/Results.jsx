/**
 * Les boucles trouvées. Repliée, la feuille montre de quoi choisir : les
 * vignettes, puis la boucle qu'on regarde. Dépliée, c'est sa fiche : sur quoi
 * repose la note, l'effort, le relief, et ce qu'on peut en faire.
 */
import { useMemo, useState } from 'react'
import Icon, { SolidIcon } from './Icon.jsx'
import Compare from './Compare.jsx'
import EffortBars from './EffortBars.jsx'
import RouteCards from './RouteCards.jsx'
import RouteStrip, { MiniProfile } from './RouteStrip.jsx'
import SafetyPanel, { Grade, SafetyRow } from './SafetyPanel.jsx'
import { SendModal } from './SendSheet.jsx'
import { StopsList } from './Stops.jsx'
import { DEFAULTS, formatDistance } from './FiltersSheet.jsx'
import { downloadGpx } from './api'
import { EFFORTS, effortFor, energy, learnedPace, routeFactor } from './effort'
import { climbMismatch, nightfall, reliefMismatch, surfaceMismatch, weatherAdvice } from './explain'
import { km, percent } from './format'
import { alreadyRun } from './knownRoutes'
import { requirePlus } from './plus'
import PlusTag from './PlusTag.jsx'
import { capitalize, clockTime, minutes, turnIcon } from './runFormat'
import { routeName, stepText } from './stepText'
import { speedIn, speedLabel, unitLabel } from './units'
import { droppable, heldWishes, holdsRequest } from './wishes'

import { t, locale } from './i18n'

const time = (seconds) => minutes(Math.round((seconds || 0) / 60))

/**
 * Un avertissement, et la recherche qui y répond à portée de pouce : dire
 * « rien de plat d'ici » sans proposer « Vallonné » obligeait à rouvrir les
 * filtres pour faire le seul geste évident.
 */
function Notice({ warn = false, action = null, onAct = null, children }) {
  return (
    <div className={warn ? 'notice notice--warn' : 'notice'}>
      {children}
      {action && onAct && (
        <button className="notice__act" onClick={onAct}>
          {t(action)}
        </button>
      )}
    </div>
  )
}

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
  onReturnTrip = null,
  onFavorite,
  onStart = null,
  onFreeRun = null,
  onScrub,
  onShowStep,
  onOpenDetail,
  onCompare = null,
  onCloseCompare = null,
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
  // Un favori rouvert ou un fichier importé ne répond à aucune demande : lui
  // reprocher de « rater » les réglages du jour n'aurait pas de sens.
  const searched = Boolean(result.request) && !isJourney
  const known = useMemo(() => new Map(routes.map((r) => [r.id, alreadyRun(r, history)]).filter(([, found]) => found)), [routes, history])
  const held = useMemo(() => new Set(searched ? routes.filter((r) => holdsRequest(r, params)).map((r) => r.id) : []), [routes, params, searched])
  const effort = useMemo(() => effortFor(selected, history, sport), [selected, history, sport])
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
  const send = sharing && <SendModal onSend={exportGpx} busy={exporting} onClose={() => onSharing(false)} />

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
          <button className="btn btn--primary btn--big" onClick={onCloseCompare}>{t('Choisir celle-ci')}</button>
        </div>
      </div>
    )
  }

  const duration = <Figure value={time(selected.duration_s)} label={own ? t('à ton rythme') : t('estimée')} />
  const climb = <Figure value={selected.ascent_m == null ? '—' : `+${Math.round(selected.ascent_m)} m`} label={t('de montée')} />
  const notices = <Notices {...{ meta, params, routes, selected, freshImport, onSearch, onSearchWith, isJourney, searched, all: sheet === 'full' }} />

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
        {notices}
        {go}
        {send}
      </div>
    )
  }

  return (
    <div className="panel panel--results panel--sheet">
      <div className="sheet__head">
        <Grade grade={selected.safety?.grade} className="grade--big" />
        <h2>{routeName(selected.name)}</h2>
        {heart}
      </div>
      <div className="figures figures--sheet">
        <Figure value={km(selected.distance_m, 1)} unit={unitLabel()} label={t('distance')} />
        {duration}
        {climb}
      </div>
      {notices}
      {snapped && <Notice>{t('Le départ s\'est posé sur la rue, à {snapped} m du point demandé : la boucle part et revient là.', { snapped })}</Notice>}
      {known.has(selected.id) && <AlreadyRun found={known.get(selected.id)} />}
      <Laps route={selected} chosen={(params.form ?? 'auto') !== 'auto' || routes.some((r) => r.laps === 1)} />
      <SafetyPanel route={selected} sport={sport} onShow={onShowStep} />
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
          <button className="loopact" onClick={onRegenerate ?? onSearch}>
            <Icon name="shuffle" size={21} />
            <span>{t('Autres boucles')}</span>
          </button>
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
        {routes.length > 1 && onCompare && (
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

/**
 * Ce qui nuance les propositions. Repliée, seulement ce qui change le choix ;
 * dans la fiche (`all`), aussi ce que les pastilles disent déjà en deux mots,
 * avec la recherche qui y répond.
 */
function Notices({ meta, params, routes, selected, freshImport, onSearch, onSearchWith, isJourney, searched, all }) {
  // Un trajet va où l'on va : « pas de boucle plate d'ici » n'y aurait pas de sens.
  const relief = !all || !searched ? null : params.climb_m != null ? climbMismatch(params.climb_m, routes, params.climb_most) : reliefMismatch(params.elevation, routes)
  const ground = !all || !searched ? null : surfaceMismatch(params.surface, routes)
  // Partie maintenant, la boucle finit-elle de nuit ? Une rue sans éclairage ni
  // trottoir devient alors dangereuse : le dire avant de partir.
  const [lon, lat] = selected.geometry?.[0] ?? []
  const dusk = lat != null && selected.duration_s ? nightfall(lat, lon, selected.duration_s) : null
  const weather = weatherAdvice(meta.weather)
  return (
    <>
      {freshImport && (
        <div className="notice notice--import" role="status">
          <span className="notice__check">
            <Icon name="check" size={16} />
          </span>
          {selected.matched
            ? t('Parcours importé et analysé : note, voies, traversées et dénivelé.')
            : t('Parcours importé. Ses points ne suivent aucune rue connue : il reste sans note.')}
        </div>
      )}
      {(meta.relaxed || meta.heading_missed || meta.fewer) && <Notice warn>{t(meta.message)}</Notice>}
      {/* Une bordure de la zone n'est pas arrivée à temps : on a cherché avec le
          reste. Le dire évite de croire que le coin n'a rien de mieux à offrir. */}
      {meta.partial && (
        <Notice action="Relancer" onAct={onSearch}>{t('Le bord de la zone n\'est pas encore arrivé : ces boucles n\'utilisent que les rues déjà là.')}</Notice>
      )}
      {/* Sans altitude, la montée n'a pas pu servir au classement non plus. */}
      {meta.elevation_skipped && (
        <Notice action="Relancer" onAct={onSearch}>{t('Le relief n\'a pas répondu à temps : dénivelé inconnu, classement sans lui.')}</Notice>
      )}
      {relief && (
        <Notice
          action={relief.kind === 'climb' ? t('Viser {ascent} m', { ascent: relief.ascent }) : t('Chercher en Vallonné')}
          onAct={onSearchWith && (() => onSearchWith(relief.kind === 'climb' ? { climb_m: relief.ascent } : { elevation: 'rolling', climb_m: null, climb_most: false }))}
        >
          {relief.kind === 'climb'
            ? params.climb_most
              ? t('Tout monte plus de {climb_m} m ici : la boucle la plus douce monte de {ascent} m.', { climb_m: params.climb_m, ascent: relief.ascent })
              : t('Rien autour de {climb_m} m d\'ici : la boucle la plus proche monte de {ascent} m.', { climb_m: params.climb_m, ascent: relief.ascent })
            : relief.kind === 'hilly'
              ? t('Pas de côtes à portée d\'ici : la plus vallonnée ne monte que de {ascent} m. Pars plus près du relief pour en trouver.', { ascent: relief.ascent })
              : t('Pas de boucle plate d\'ici : la plus douce monte déjà de {ascent} m.', { ascent: relief.ascent })}
        </Notice>
      )}
      {ground && (
        <Notice action="Passer en Mixte" onAct={onSearchWith && (() => onSearchWith({ surface: 'mixed' }))}>
          {ground.kind === 'trail'
            ? t('Peu de chemins à portée d\'ici : la boucle la plus nature n\'en compte que {share} %.', { share: ground.share })
            : t('Pas de boucle toute goudronnée d\'ici : la plus roulante a encore {share} % de chemins.', { share: ground.share })}
        </Notice>
      )}
      {dusk && (
        <Notice warn>{t('La nuit tombe vers {v1}, avant ta fin estimée ({v2}) : frontale et gilet réfléchissant.', { v1: clockTime(dusk), v2: clockTime(Date.now() + selected.duration_s * 1000) })}</Notice>
      )}
      {all && weather?.advice && <Notice>{weather.text}</Notice>}
    </>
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

/** « Tu l'as déjà courue » : pour l'éviter, ou pour se comparer à soi-même. */
function AlreadyRun({ found: { run, share } }) {
  const quand = new Date(run.ranAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })
  const temps = run.actual_duration_s ? time(run.actual_duration_s) : null
  return (
    <Notice>
      {t('Déjà couru le {quand}{v2}', { quand, v2: temps ? t(' en {temps}', { temps }) : '' })}
      {share < 0.95 ? t(' — à {v1} % le même chemin.', { v1: Math.round(share * 100) }) : '.'}
    </Notice>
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
function Surfaces({ route: { surfaces: s, distance_m } }) {
  const parts = [
    [s?.paved_m, 'bitume'],
    [s?.gravel_m, 'chemin'],
    [s?.trail_m, 'sentier'],
    [s?.unknown_m, 'indéterminé'],
  ].filter(([m]) => m / distance_m >= 0.005)
  if (!parts.length) return null
  return (
    <p className="sheetrow">
      <Icon name="road" size={21} />
      <b>{t('Surface')}</b>
      <span>{parts.map(([m, name]) => `${percent(m / distance_m)} ${t(name)}`).join(' · ')}</span>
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
              aria-label={t('{text}, à {v2} {v3} — montrer sur la carte', { text: stepText(s.text), v2: km(s.dist_m, 1), v3: unitLabel() })}
            >
              <Icon name={turnIcon(s.turn)} size={17} />
              <em>{km(s.dist_m, 1)}</em>
              <span>{stepText(s.text)}</span>
            </button>
          </li>
        ))}
      </ol>
    </details>
  )
}

/** Aucune boucle : chaque filtre s'enlève d'un toucher, et la recherche repart. */
export function NothingFound({ params, meta, onSearchWith, onOpenFilters, onMoveStart, onFreeRun }) {
  const drops = meta.journey || !onSearchWith ? [] : droppable(params)
  // « À éviter » se retire motif par motif : les réunir d'un coup, c'est tout enlever.
  const all = { ...Object.assign({}, ...drops.map((d) => d.patch)), ...(params.avoid && { avoid: params.avoid.filter((k) => !drops.some((d) => d.key === k)) }) }
  return (
    <div className="panel panel--nothing">
      <h2>{t('Rien trouvé ici')}</h2>
      <p>{drops.length ? t('Enlève un filtre, ça repart :') : t(meta.message)}</p>
      {drops.length > 0 && (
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
