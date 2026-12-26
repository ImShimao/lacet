/**
 * Explorer : le cœur de l'app — l'accueil, la recherche et son attente. Les
 * boucles trouvées sont dans `Results.jsx`.
 *
 * Séparé d'`App.jsx` pour une raison simple : `App` ne fait que tenir l'état et
 * distribuer les écrans, tandis que tout ce qui suit décide de ce qu'on montre
 * d'un itinéraire. Les mélanger obligeait à traverser huit cents lignes de
 * présentation pour retrouver la gestion du point de départ.
 */

import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import Home from './Home.jsx'
import Idea from './Idea.jsx'
import Results, { NothingFound } from './Results.jsx'
import { askLine } from './request'

import { t } from './i18n'

export default function Explore({
  progress = null,
  history = [],
  learned = null,
  start,
  busy,
  error,
  result,
  selected,
  params,
  onSearch,
  onSearchWith = null,
  onCancel = null,
  onOpenFilters,
  onQuickParams = null,
  onFreeRun,
  onOpenSaved,
  onTryDemo,
  goal = 'loop',
  onGoal = null,
  destination = null,
  placingDest = false,
  onStopPlacing = null,
  tripKind = 'oneway',
  onTripKind = null,
  workouts,
  onWorkout = null,
  onTuneWorkout = null,
  idea = null,
  folded = false,
  onUnfold = null,
  onMoveStart = null,
  onZones = null,
  locating = false,
  // Ce qui ne regarde que les résultats passe tel quel à `Results`.
  ...rest
}) {
  const journey = goal === 'journey'
  const workout = goal === 'workout'
  if (busy) {
    return (
      <div className="panel panel--wait">
        {/* Hors des archives, l'écran annonce lui-même jusqu'à une minute
            d'attente : il faut pouvoir en sortir sans fermer l'app. */}
        <SearchProgress progress={progress} title={busy === 'work' ? 'Ouverture du parcours' : journey ? 'Recherche de ton trajet' : workout ? 'Recherche du bon chemin' : 'Recherche des boucles'} onCancel={onCancel} />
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
        ) : workout && onTuneWorkout ? (
          // Pas de côte ici : la même demande rendrait la même réponse.
          <button className="btn btn--primary" onClick={onTuneWorkout}>{t('Changer la séance')}</button>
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
        <p><b>{t('Où vas-tu ?')}</b><span>{t('touche la carte là où tu veux arriver')}</span></p>
        <button className="btn" onClick={onStopPlacing}>{t('Annuler')}</button>
      </div>
    )
  }

  if (!result && folded && goal !== 'free') {
    return (
      <div className="panel panel--folded">
        <button className="folded__open" onClick={onUnfold} aria-expanded={false}>
          <Icon name="chevronUp" size={18} />
          <span>
            <b>{idea ? t('L’idée du jour') : workout ? t('Écris ta séance') : askLine(params, { journey, roundtrip: tripKind === 'round', stretched: tripKind === 'stretch' })}</b>
            <em>{idea ? t('touche pour la revoir') : workout ? t('comme tu la dirais') : t('touche pour rouvrir les réglages')}</em>
          </span>
        </button>
        {!workout && !idea && (!journey || destination) && (
          <button className="btn btn--primary" onClick={onSearch} disabled={!start && locating}>{t('Trouver')}</button>
        )}
      </div>
    )
  }

  if (!result && idea) return <Idea history={history} {...idea} />

  if (!result) {
    return <Home {...{ start, params, history, learned, goal, onGoal, destination, tripKind, onTripKind, onQuickParams, onOpenFilters, onSearch, onFreeRun, workouts, onWorkout, locating }} />
  }

  if (!result.routes.length) {
    return <NothingFound params={params} meta={result.meta} onSearchWith={onSearchWith} onOpenFilters={onOpenFilters} onMoveStart={onMoveStart} onZones={onZones} onFreeRun={onFreeRun} />
  }
  return <Results {...{ result, selected, params, history, onSearch, onSearchWith }} {...rest} />
}

const STAGES = {
  // Les rues déjà sur l'appareil — livrées avec l'app, ou gardées d'une
  // recherche précédente. Le moteur ne passe à `download` que s'il lui faut le
  // réseau : chez soi, l'écran annonçait à tort un téléchargement.
  data: 'Lecture des rues',
  download: 'Téléchargement des rues',
  graph: 'Assemblage des rues',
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

function SearchProgress({ progress, title, onCancel }) {
  const stage = progress?.stage ?? 'data'
  // Le pourcentage suit les tuiles téléchargées ; lues sur l'appareil, elles
  // arrivent toutes d'un coup.
  const fraction = stage === 'download' ? (progress?.fraction ?? 0) : null
  const [long, setLong] = useState(false)
  // Pendant la recherche même, l'étape redirait le titre.
  const step = stage === 'routing' ? 'Calcul en cours' : (STAGES[stage] ?? 'Calcul en cours')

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
        <span>
          <b>{t(title)}</b>
          <small>{t(step)}{fraction !== null && fraction > 0 && ` · ${Math.round(fraction * 100)} %`}</small>
        </span>
        {onCancel && (
          <button className="btn" onClick={onCancel}>{t('Annuler')}</button>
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
