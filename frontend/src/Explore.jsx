/**
 * Explorer : le cœur de l'app — l'accueil, la recherche et son attente. Les
 * boucles trouvées sont dans `Results.jsx`.
 *
 * Séparé d'`App.jsx` pour une raison simple : `App` ne fait que tenir l'état et
 * distribuer les écrans, tandis que tout ce qui suit décide de ce qu'on montre
 * d'un itinéraire. Les mélanger obligeait à traverser huit cents lignes de
 * présentation pour retrouver la gestion du point de départ.
 */

import { useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import Results, { NothingFound } from './Results.jsx'
import { formatKm } from './FiltersSheet.jsx'
import { Segmented } from './Controls.jsx'
import { haptic } from './platform'
import { fromKm, toKm, unitLabel, units } from './units'
import { presets } from './presets'

import { t, dec } from './i18n'
import { requirePlus } from './plus'
import PlusTag from './PlusTag.jsx'
// Ce que règle la règle de l'accueil, selon le sport et le mode : bornes, pas,
// et une grande graduation tous les `major` pas.
const QUICK = {
  run: { min: 1, max: 42, step: 0.5, major: 10 },
  bike: { min: 5, max: 200, step: 5, major: 5 },
  duration: { min: 10, max: 300, step: 5, major: 6 },
}
// L'écart entre deux graduations, en pixels.
const TICK = 12

/**
 * La question de l'accueil : combien aujourd'hui. Le chiffre en grand, et sous
 * lui une règle graduée qu'on fait défiler au pouce, l'aiguille fixe au milieu.
 * Un curseur d'un bout à l'autre de l'écran ne laissait que 7 px par kilomètre :
 * la règle en donne 24, et chaque cran se sent.
 */
function QuickLength({ params, onQuickParams }) {
  const duration = params.mode === 'duration'
  const key = duration ? 'duration_min' : 'distance_km'
  const cfg = duration ? QUICK.duration : params.sport === 'bike' ? QUICK.bike : QUICK.run
  const value = params[key]
  const unit = duration ? 'min' : unitLabel()
  // shortcut: en miles, la règle garde ses crans d'un demi-kilomètre ; seul le chiffre est converti.
  const shown = duration ? value : units() === 'mi' ? formatKm(Math.round(fromKm(value) * 10) / 10) : formatKm(value)
  const ref = useRef(null)

  const clampStep = (v) => Math.min(cfg.max, Math.max(cfg.min, cfg.min + Math.round((v - cfg.min) / cfg.step) * cfg.step))
  const set = (v) => {
    const next = Math.round(clampStep(v) * 1000) / 1000
    if (next === value) return
    haptic('tickHaptic')
    onQuickParams({ [key]: next, mode: duration ? 'duration' : 'distance' })
  }

  // La règle suit la valeur quand elle change d'ailleurs (filtres, sport,
  // changement de mode). Un défilement au doigt ne la contredit pas : il
  // tombe déjà à moins d'un demi-cran de la valeur qu'il vient de poser.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const target = ((clampStep(value) - cfg.min) / cfg.step) * TICK
    if (Math.abs(el.scrollLeft - target) > TICK / 2) el.scrollLeft = target
  })

  return (
    <div className="dist">
      <Segmented
        options={[
          { key: 'distance', label: t('Distance') },
          { key: 'duration', label: t('Durée') },
        ]}
        value={params.mode}
        onChange={(mode) => onQuickParams({ mode })}
      />
      <div className="dist__value" aria-hidden="true">
        {/* La clé relance le petit battement à chaque cran. */}
        <b key={value}>{shown}</b>
        <small>{unit}</small>
      </div>
      <div className="ruler">
        <div
          ref={ref}
          className="ruler__track"
          role="slider"
          tabIndex={0}
          aria-label={duration ? t('Durée de la sortie') : t('Distance de la boucle')}
          aria-valuemin={cfg.min}
          aria-valuemax={cfg.max}
          aria-valuenow={value}
          aria-valuetext={`${shown} ${unit}`}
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
          <span
            className="ruler__ticks"
            style={{
              width: ((cfg.max - cfg.min) / cfg.step) * TICK + 1,
              '--major': `${cfg.major * TICK}px`,
              // Les grandes graduations tombent sur les nombres ronds (5, 10, 15 km).
              '--offset': `${((Math.ceil(cfg.min / (cfg.major * cfg.step)) * cfg.major * cfg.step - cfg.min) / cfg.step) * TICK}px`,
            }}
          />
          <span className="ruler__pad" />
        </div>
        <span className="ruler__needle" aria-hidden="true" />
      </div>
      {!params.hiddenFilters?.includes('presets') && <div className="presets">
        {presets(duration ? 'duration' : params.sport === 'bike' ? 'bike' : 'run').map((p) => {
          const target = duration ? p : toKm(p)
          return (
            <button
              key={p}
              className={Math.abs(target - value) < 0.01 ? 'chip chip--on' : 'chip'}
              onClick={() => {
                haptic('tickHaptic')
                onQuickParams({ [key]: Math.round(target * 1000) / 1000, mode: duration ? 'duration' : 'distance' })
              }}
            >
              {String(p).replace('.', dec())} {unit}
            </button>
          )
        })}
      </div>}
    </div>
  )
}

/** Le nom d'un bout du parcours : touché, il le montre sur la carte. */
function PointText({ onShow, children }) {
  return onShow ? (
    <button className="origin__text" onClick={onShow}>
      {children}
    </button>
  ) : (
    <div>{children}</div>
  )
}

/**
 * L'arrivée d'un trajet : cherchée en haut de l'écran, posée d'un toucher sur
 * la carte, ou glissée. Tant qu'elle manque, la carte dit quoi faire.
 */
function Destination({ destination, placing, onPlace, onClear, onShow }) {
  return (
    <div className="origin origin--dest">
      <span className="origin__pin">
        <Icon name="flag" size={18} />
      </span>
      <PointText onShow={destination && onShow ? () => onShow(destination) : null}>
        <b>{destination ? destination.label || t('Point d\'arrivée') : t('Où vas-tu ?')}</b>
        <em>
          {destination
            ? t('arrivée — touche pour la voir')
            : placing
              ? t('touche la carte là où tu veux arriver')
              : t('cherche une adresse en haut, ou pose-la sur la carte')}
        </em>
      </PointText>
      {destination ? (
        <button className="origin__act" onClick={onClear} aria-label={t('Effacer l\'arrivée')}>
          <Icon name="close" size={15} />
        </button>
      ) : (
        onPlace && (
          <button className={`origin__act ${placing ? 'origin__act--on' : ''}`} onClick={onPlace} aria-pressed={placing}>
            <Icon name="pin" size={15} />{t('Carte')}</button>
        )
      )}
    </div>
  )
}

export default function Explore({
  progress = null,
  history = [],
  start,
  startLabel,
  geo,
  busy,
  error,
  result,
  selected,
  params,
  streetsReady = false,
  streetsLoading = false,
  onSearch,
  onSearchWith = null,
  onCancel = null,
  onOpenFilters,
  onQuickParams = null,
  onFreeRun,
  onOpenSaved,
  onTryDemo,
  journey = false,
  onGoal = null,
  destination = null,
  placingDest = false,
  onPlaceDestination = null,
  onClearDestination = null,
  tripKind = 'oneway',
  onTripKind = null,
  onSwapEnds = null,
  folded = false,
  onUnfold = null,
  onShowPoint = null,
  onMoveStart = null,
  // Ce qui ne regarde que les résultats passe tel quel à `Results`.
  ...rest
}) {
  if (busy) {
    return (
      <div className="panel">
        {/* Hors des archives, l'écran annonce lui-même jusqu'à une minute
            d'attente : il faut pouvoir en sortir sans fermer l'app. */}
        <SearchProgress progress={progress} onCancel={onCancel} />
      </div>
    )
  }

  if (error) {
    return (
      <div className="panel">
        <div className="notice notice--error">{t(error.message)}</div>
        {error.outsideZone && onTryDemo ? (
          <button className="btn btn--primary" onClick={onTryDemo}>{t('Essayer à Annecy')}</button>
        ) : error.offline ? (
          <button className="btn btn--primary" onClick={onOpenSaved}>
            <Icon name="routes" size={17} />{t('Voir mes parcours enregistrés')}</button>
        ) : (
          <button className="btn btn--primary" onClick={onSearch}>{t('Réessayer')}</button>
        )}
      </div>
    )
  }

  if (!result && journey && placingDest) {
    // Poser l'arrivée se fait sur la carte : le panneau entier la couvrait, et
    // l'on touchait la feuille au lieu de la rue. Il ne reste que la consigne.
    return (
      <div className="panel panel--placing">
        <Destination destination={destination} placing={placingDest} onPlace={onPlaceDestination} onClear={onClearDestination} />
      </div>
    )
  }

  // Un trajet sans arrivée n'a qu'une question : où aller. La longueur, les
  // filtres et la course libre attendent qu'elle soit posée.
  const bare = journey && !destination

  if (!result && folded) {
    return (
      <div className="panel panel--folded">
        <button className="folded__open" onClick={onUnfold} aria-expanded={false}>
          <Icon name="chevronUp" size={18} />
          <span>
            <b>
              {journey
                ? destination
                  ? destination.label || t('Point d\'arrivée')
                  : t('Où vas-tu ?')
                : startLabel || (start ? t('Point choisi') : t('Localisation…'))}
            </b>
            <em>{t('touche pour rouvrir les réglages')}</em>
          </span>
        </button>
        {!bare && (
          <button className="btn btn--primary" onClick={onSearch} disabled={!start}>
            <Icon name="search" size={17} />
            {t('Trouver')}
          </button>
        )}
      </div>
    )
  }

  if (!result) {
    return (
      <div className="panel panel--home">
        {/* Revenir à sa porte, ou aller quelque part : la première question, en
            tête. Le trajet garde tout le reste — note, voix, relief. */}
        {onGoal && (
          <Segmented
            options={[
              { key: 'loop', label: t('Boucle') },
              { key: 'journey', label: <>{t('Aller à…')}<PlusTag /></> },
            ]}
            value={journey ? 'journey' : 'loop'}
            onChange={(goal) => (goal === 'journey' && !requirePlus('journey') ? null : onGoal(goal))}
          />
        )}
        {/* Départ et arrivée d'un même bloc, reliés comme sur un plan : séparés
            par le choix Boucle / Aller à…, ils ne se lisaient pas comme un trajet. */}
        <div className={journey ? 'itinerary' : undefined}>
          <div className="origin">
            <span className="origin__pin">
              <Icon name="pin" size={18} />
            </span>
            <PointText onShow={start && onShowPoint ? () => onShowPoint(start) : null}>
              <b>{startLabel || (start ? t('Point choisi') : t('Localisation…'))}</b>
              <em>
                {geo.accuracy && geo.status === 'ready'
                  ? t('précision ± {v1} m', { v1: Math.round(geo.accuracy) })
                  : journey
                    ? t('départ du trajet')
                    : t('départ de la boucle')}
              </em>
            </PointText>
          </div>
          {journey && (
            <Destination destination={destination} placing={placingDest} onPlace={onPlaceDestination} onClear={onClearDestination} onShow={onShowPoint} />
          )}
          {journey && destination && start && onSwapEnds && (
            <button className="itinerary__swap" onClick={onSwapEnds} aria-label={t('Inverser départ et arrivée')} title={t('Inverser départ et arrivée')}>
              <Icon name="updown" size={16} />
            </button>
          )}
        </div>
        {journey ? (
          <>
            {/* Une précision du trajet, pas une seconde grande question : des
                pastilles, pas un deuxième sélecteur pleine largeur. */}
            {onTripKind && (
              <div className="chips chips--trip" role="radiogroup" aria-label={t('Type de trajet')}>
                {[
                  ['oneway', t('Au plus court')],
                  ['stretch', t('Plus long')],
                  ['round', t('Aller-retour')],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    role="radio"
                    aria-checked={tripKind === key}
                    className={`chip ${tripKind === key ? 'chip--on' : ''}`}
                    onClick={() => onTripKind(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {tripKind === 'stretch' && !bare && onQuickParams && <QuickLength params={params} onQuickParams={onQuickParams} />}
          </>
        ) : (
          onQuickParams && <QuickLength params={params} onQuickParams={onQuickParams} />
        )}
        <button className="btn btn--primary btn--big" onClick={onSearch} disabled={!start}>
          <Icon name="search" size={18} />
          {journey ? (destination ? t('Trouver mon trajet') : t('Choisir l\'arrivée')) : t('Trouver ma boucle')}
        </button>
        {/* Les rues se préparent en fond dès que le départ est connu : le dire
            explique pourquoi la recherche est soudain instantanée — et qu'elle
            le restera, même sans réseau. */}
        {streetsReady ? (
          <p className="ready small">
            <Icon name="check" size={14} />{t('Rues du coin prêtes, même sans réseau.')}</p>
        ) : (
          streetsLoading && (
            <p className="ready ready--busy small">
              <Icon name="spinner" size={14} />{t('Préparation des rues de ce coin…')}</p>
          )
        )}
      </div>
    )
  }

  if (!result.routes.length) {
    return <NothingFound params={params} meta={result.meta} onSearchWith={onSearchWith} onOpenFilters={onOpenFilters} onMoveStart={onMoveStart} onFreeRun={onFreeRun} />
  }
  return <Results {...{ result, selected, params, history, onSearch, onSearchWith, onFreeRun }} {...rest} />
}

const STAGES = {
  // Les rues déjà sur l'appareil — livrées avec l'app, ou gardées d'une
  // recherche précédente. Le moteur ne passe à `download` que s'il lui faut le
  // réseau : chez soi, l'écran annonçait à tort un téléchargement.
  data: 'Lecture des rues',
  download: 'Téléchargement des rues',
  graph: 'Assemblage des rues',
  routing: 'Recherche des boucles',
  elevation: 'Calcul du relief',
}

/**
 * Où en est le calcul.
 *
 * Tout se passe sur l'appareil, et la première recherche dans une zone commence
 * par télécharger ses rues — quelques secondes dans une petite ville, bien
 * plus en plein Paris. Une animation muette laissait croire à une app figée ;
 * nommer l'étape dit ce qui prend du temps, et pourquoi la suivante sera rapide.
 */
// Au-delà de ce délai sans que la barre bouge, on le dit. Les serveurs
// d'OpenStreetMap sont publics et gratuits, et une requête y prend parfois vingt
// secondes : une barre figée à 17 % pendant ce temps donne une app plantée, et
// on la ferme juste avant qu'elle aboutisse.
const PATIENCE_MS = 12_000

function SearchProgress({ progress, onCancel }) {
  const stage = progress?.stage ?? 'data'
  // Le pourcentage suit les tuiles téléchargées ; lues sur l'appareil, elles
  // arrivent toutes d'un coup.
  const fraction = stage === 'download' ? (progress?.fraction ?? 0) : null
  const [long, setLong] = useState(false)

  // Le compteur repart à chaque avancée réelle : c'est l'absence de mouvement
  // qui inquiète, pas la durée totale.
  useEffect(() => {
    setLong(false)
    const timer = setTimeout(() => setLong(true), PATIENCE_MS)
    return () => clearTimeout(timer)
  }, [stage, fraction])

  return (
    <div className="progress" role="status">
      <div className="progress__label">
        <span>{t(STAGES[stage] ?? 'Calcul en cours')}…</span>
        {fraction !== null && fraction > 0 && <b>{Math.round(fraction * 100)} %</b>}
        {onCancel && (
          <button className="progress__cancel" onClick={onCancel}>{t('Annuler')}</button>
        )}
      </div>
      {/* Tant qu'aucune tuile n'est arrivée, la barre défile au lieu de rester à
          zéro : une petite zone part en une seule requête, et vingt secondes de
          barre immobile se lisent comme une app figée — on la ferme juste avant
          qu'elle aboutisse. */}
      <div className={`progress__bar ${fraction ? '' : 'progress__bar--busy'}`}>
        <i style={fraction ? { transform: `scaleX(${Math.max(0.04, fraction)})` } : undefined} />
      </div>
      {/* Les archives couvrent la France et ses voisins ; ailleurs, il faut
          interroger OpenStreetMap en direct, et c'est là que ça traîne. */}
      {long && stage === 'download' && (
        <p className="muted small">{t('Hors des archives : OpenStreetMap répond lentement, moins d\'une minute en général.')}</p>
      )}
    </div>
  )
}
