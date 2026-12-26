import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import Countdown from './Countdown.jsx'
import MapView from './MapView.jsx'
import { haversineM } from './engine/geo'
import FreeSpace from './FreeSpace.jsx'
import MiloSheet from './MiloSheet.jsx'
import { phraseOf } from './milo'
import OldRuns from './OldRuns.jsx'
import FiltersSheet, { DEFAULTS, SPORTS, asSport, directionOf, estimateKm, expectedKm, followsRuns, secondsPerKm } from './FiltersSheet.jsx'
import SearchBar from './SearchBar.jsx'
import StartBar from './StartBar.jsx'
import { SidePanel, SpotPanel, StopsPanel } from './MapPanels.jsx'
import { MAX_STOPS } from './engine/stops'
import { patchOf } from './phrase'
import LiveRun from './LiveRun.jsx'
import PlaceSheet from './PlaceSheet.jsx'
import Explore from './Explore.jsx'
import ResultBar from './ResultBar.jsx'
import Library from './Library.jsx'
import { ideaParams, useIdea } from './Idea.jsx'
import { dayKey } from './idea'
import MonthReport from './MonthReport.jsx'
import { lapTime } from './format'
import RunDetail from './RunDetail.jsx'
import { fastestSpot, paceBands } from './runTrace'
import { parentOf, sectionTitle } from './accountSections.js'
import MapStyleSheet from './MapStyleSheet.jsx'
import Launch from './Launch.jsx'
import Welcome, { seen as welcomeSeen } from './Welcome.jsx'
import Tour, { forgetTour, toured } from './Tour.jsx'
import TabBar from './TabBar.jsx'
import { MapTools, RunTools, ZoneDraft } from './MapTools.jsx'
import Messages from './Messages.jsx'
import { appMessages } from './messages'
import ResumePanel from './ResumePanel.jsx'
import { SheetGrabber, useSheetCover, useSheetDrag } from './Sheet.jsx'
import useLibrary from './useLibrary'
import useRunSession from './useRunSession'
import useSearch, { usePrefetch } from './useSearch'
import useGeolocation from './useGeolocation'
import useStart, { PARIS } from './useStart'
import useOnline from './useOnline'
import usePois from './usePois'
import { askLine, askedOf, placeOf, requestFor, runEntry, toRequest, wayBackRequest } from './request'
import { activeReports, fieldNotes } from './reports'
import { questionsAfter } from './questions'
import useDodge from './useDodge'
import { ZONE_RADIUS, addZone, listZones, ringOf } from './zones'
import { DEFAULT_STYLE, LIGHT_STYLE, offlineStyleFor, styleByKey } from './mapStyles'
import { startAppearance, useAppearance } from './appearance'
import { syncIcon } from './Logo.jsx'
import { startLang, t, tn, useLang } from './i18n'
import { whole } from './vault'
import { forgetSearch, keepSearch, load, rememberShown, save, savedSearches, shownFrom } from './storage'
import { ranFrom } from './knownRoutes'
import { haptic, isNative } from './platform'
import { closeOverlay, onBackButton } from './android'
import { describePlace, searchPlaces } from './api'
import { locateOnce } from './position'
import { startHere } from './restart'
import { announceDeparture, announcing } from './contact'
import * as offline from './offlineMaps'
import { clearEngineData, matchOnDevice, reverseOnDevice, tryWishesOnDevice } from './engine/client'
import { routesSpeech } from './explain'
import { watchList } from './stretches'
import { keyOf } from './offlineMaps'
import { oldGrade, regrade } from './regrade'
import { learnedPace } from './effort'
import { keptWorkouts, toggleKept, warmMetres, workoutAsk, workoutLine } from './workouts'
import { WORKOUT_ZONE_KM } from './engine/workoutParts'
import { DEMO_START } from './zone'
import Paywall from './Paywall.jsx'
import { plusActive, requirePlus, usePlus } from './plus'

// « Mon compte » ne s'ouvre pas au lancement : son code n'est chargé qu'à l'ouverture.
const Progress = lazy(() => import('./Progress.jsx'))
const Account = lazy(() => import('./Account.jsx'))
// Chargé seulement quand une boucle traverse des carrés pas encore gardés.
const ZoneSheet = lazy(() => import('./ZoneSheet.jsx'))

// Une étape reste un point de passage (`via`) ; à partir de deux, le moteur en cherche l'ordre.
const stagesAsked = (stages) => {
  const points = stages.map(({ lat, lon }) => ({ lat, lon }))
  return points.length > 1 ? { stops: points } : points.length ? { via: points[0] } : {}
}

// L'écran d'attente d'un import, au moins le temps d'un dessin et d'une lueur.
const IMPORT_SHOWN_MS = 2600

/** Une sortie courue, telle que la carte la dessine : l'allure en bleus, et son kilomètre le plus rapide. */
const ranRoute = (entry) => {
  const spot = fastestSpot(entry)
  return {
    ...entry,
    geometry: entry.track ?? entry.geometry ?? [],
    segments: [],
    crossings: [],
    paces: paceBands(entry.track, entry.track_t),
    fastest: spot && { at: spot.at, time: lapTime(spot.seconds), name: t('km {n}', { n: spot.km }) },
  }
}

/** Ce que l'écran tient du magasin : lu au lancement, relu après « Tout effacer » ou une restauration. */
const screenOf = (stored) => {
  // Au lancement : la boucle ou le trajet choisis dans « Parcours » (`launchGoal`),
  // sinon le dernier utilisé.
  const goal = ['loop', 'journey'].includes(stored.launchGoal) ? stored.launchGoal : stored.goal
  return {
    params: { ...DEFAULTS, ...stored.params },
    // Un fond retiré depuis ne compte plus comme un choix : le thème décide.
    mapStyle: styleByKey(stored.mapStyle).key === stored.mapStyle ? stored.mapStyle : null,
    cycleways: Boolean(stored.cycleways),
    // Les points d'eau à montrer le long des boucles — voir `pois.js`.
    pois: stored.pois || { water: false },
    speaking: stored.speaking !== false,
    runView: stored.runView === 'north' ? 'north' : 'heading',
    goal: goal === 'journey' ? 'journey' : 'loop',
    tripKind: ['stretch', 'round'].includes(stored.tripKind) ? stored.tripKind : 'oneway',
    workouts: keptWorkouts(stored.workouts),
    ideaDay: stored.ideaDay ?? null,
  }
}

// Un widget touché il y a une minute n'est plus ce qu'on attend de l'app.
const SHORTCUT_WAIT_MS = 60_000

export default function App() {
  const stored = useMemo(() => load(), [])
  const initial = useMemo(() => screenOf(stored), [stored])

  const [params, setParams] = useState(initial.params)
  // Le fond choisi ; tant qu'on n'en a pas choisi, celui qui va avec le thème —
  // clair sur le thème clair, « Nuit » sur le sombre.
  const look = useAppearance()
  useLang() // Un changement de langue redessine toute l'app, sans la recharger.
  const [chosenMap, setMapStyle] = useState(initial.mapStyle)
  // Un fond Lacet+ gardé après la fin de l'abonnement retombe sur le fond par défaut.
  const plus = usePlus()
  const kept = chosenMap && (plus.active || !styleByKey(chosenMap)?.plus) ? chosenMap : null
  const mapStyle = kept || (look.resolved === 'light' ? LIGHT_STYLE : DEFAULT_STYLE)
  const [cycleways, setCycleways] = useState(initial.cycleways)
  const [poiPrefs, setPoiPrefs] = useState(initial.pois)

  const [tab, setTab] = useState('explore')
  // La première ouverture finie, ou déjà vue.
  const [welcomed, setWelcomed] = useState(welcomeSeen)
  // Les conseils du premier lancement, tant qu'ils ne sont ni lus ni passés.
  const [touring, setTouring] = useState(() => !toured())
  // Le tout premier départ n'est pas encore posé.
  const first = useRef(!welcomed)
  const online = useOnline()
  // La page ouverte dans « Mon compte », ou `null` pour son sommaire. Tenue
  // ici parce que c'est l'en-tête de l'app qui porte le retour.
  const [accountPage, setAccountPage] = useState(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [stylesOpen, setStylesOpen] = useState(false)
  // Le panneau des boucles trouvées : replié (`peek`), la fiche de celle qu'on
  // regarde (`full`), ou toutes côte à côte (`compare`).
  const [sheet, setSheet] = useState('peek')
  // La fiche qu'on fait défiler monte et couvre la carte ; revenue en haut, elle
  // la rend.
  const [raised, setRaised] = useState(false)
  // « Envoyer la boucle », ouvert depuis la barre du haut.
  const [sharing, setSharing] = useState(false)
  // L'accueil replié en une barre : ouvert, il couvrait les deux tiers de la
  // carte, et l'on ne voyait ni où tombait l'arrivée ni où la glisser
  // (2026-12-03). Une main sur la carte le replie, un toucher le rouvre.
  const [folded, setFolded] = useState(false)
  const shellRef = useRef(null)
  useSheetCover(shellRef)

  // La recherche et ce qu'elle produit : jeton, élargissement, repère qui
  // rejoint la rue — voir `useSearch.js`.
  const found = useSearch()
  const { result, selected, busy, progress, error, snapped, scrub } = found
  const setSelected = found.setSelected
  const setScrub = found.setScrub
  // Numéro de « Régénérer » depuis la dernière recherche ordinaire, et la
  // demande de la dernière recherche — pour reconnaître qu'on la refait.
  const variation = useRef(0)
  const lastAsked = useRef(null)

  // Le départ, et la position qui le pose — voir `useStart.js`.
  const geo = useGeolocation()
  const { start, startLabel, placing, setPlacing, focus, applyStart, ...here } = useStart(geo, {
    onMoved: () => found.forget(),
    ask: !first.current && stored.locate !== false,
    still: Boolean(found.result),
  })
  // Une fois posé, on montre l'accueil entier : c'est la première fois qu'on le voit.
  useEffect(() => {
    if (!first.current || !start) return
    first.current = false
    setFolded(false)
  }, [start])

  // Les favoris, les sorties et les départs nommés : trois listes qui partagent
  // une contrainte de place, et les plafonds qui en découlent — voir
  // `useLibrary.js`.
  const library = useLibrary(stored)
  const { saved, history, places } = library

  // La sortie, du premier appui au bilan : une machine, et non neuf états
  // indépendants — voir `useRunSession.js`. Les noms locaux restent ceux que
  // tout l'écran emploie.
  const run = useRunSession({
    toEntry: (stats, how) => runEntry(stats, how, params),
    remember: (e) => library.remember(e),
  })
  const {
    running,
    starting,
    freeRun,
    pending,
    resume,
    summary,
    position: livePosition,
    heading: liveHeading,
    route: liveRoute,
  } = run
  // La sortie passée qu'on regarde, ouverte depuis l'historique. Distincte de
  // `summary` — celle qu'on vient de terminer — parce qu'on n'y fait pas les
  // mêmes gestes : l'une se referme, l'autre se rejoue ou se supprime.
  const [viewing, setViewing] = useState(null)
  const shownRun = viewing ?? summary
  // Ce qu'on demande au retour : trottoirs vus, rues à ne plus prendre.
  const [questions, setQuestions] = useState([])
  const [runSharing, setRunSharing] = useState(false)
  useEffect(() => setRunSharing(false), [shownRun?.ranAt])
  // Les listes sont légères : la trace, les consignes se relisent à l'ouverture.
  // Une sortie s'ouvre en haut de sa page, et la liste se retrouve où on l'avait laissée.
  const listAt = useRef(0)
  const openRun = async (entry) => {
    const full = await whole(entry)
    listAt.current = shellRef.current?.querySelector('.side__body')?.scrollTop ?? 0
    setViewing(full)
  }
  const shownAt = shownRun?.ranAt ?? null
  const wasShown = useRef(null)
  useLayoutEffect(() => {
    const body = shellRef.current?.querySelector('.side__body')
    if (body && wasShown.current !== shownAt) body.scrollTop = shownAt ? 0 : listAt.current
    wasShown.current = shownAt
  }, [shownAt])
  // Une page par-dessus tout : `old`, les anciennes sorties ; `space`, faire de la place.
  const [over, setOver] = useState(null)
  // Le mois dont on lit le bilan, « 2026-12 », ou rien.
  const [report, setReport] = useState(null)
  // La vue où s'ouvre « Mes parcours » quand un avis y mène (`messages.js`).
  const [routesView, setRoutesView] = useState(null)
  const [geoNoticeOpen, setGeoNoticeOpen] = useState(true)

  // Les commandes de la carte en course : la voix, l'orientation — dans le sens
  // de la course, ou nord en haut — et la vue d'ensemble du parcours.
  // La voix coupée le reste d'une sortie à l'autre : on la coupe parce qu'on
  // court avec un podcast, et c'est vrai aussi la fois suivante.
  const [speaking, setSpeaking] = useState(initial.speaking)
  const [runView, setRunView] = useState(initial.runView)
  const [overviewAt, setOverviewAt] = useState(0)
  const [northAt, setNorthAt] = useState(0)
  const [naming, setNaming] = useState(false)
  // Le survol 3D de la boucle choisie (`MapView`) : tant qu'il tourne, le
  // panneau s'efface pour laisser toute la carte.
  const [flying, setFlying] = useState(false)
  // Les étapes par lesquelles toutes les boucles passent, trois au plus
  // (`engine/stops.js`), et le panneau qui les range.
  const [stages, setStages] = useState([])
  const [stagesOpen, setStagesOpen] = useState(false)
  // Le lieu qu'un appui long vient de toucher, et ce qu'on peut en faire.
  const [spot, setSpot] = useState(null)
  // Le côté où partir se choisit sur la carte.
  const [siding, setSiding] = useState(false)
  // La recherche d'un lieu, en pleine page : `start`, `to` ou `stop`.
  const [finding, setFinding] = useState(null)
  const [searches, setSearches] = useState(savedSearches)
  // Les réglages qu'on est en train de nommer pour les garder.
  const [keeping, setKeeping] = useState(null)
  // Les zones à éviter, gardées dans le stockage, et celle qu'on pose — `null`
  // hors du geste, `{ radius_m, name }` puis le centre une fois la carte touchée.
  const [zones, setZones] = useState(listZones)
  const [zoneDraft, setZoneDraft] = useState(null)
  // Boucle ou trajet : revenir à sa porte, ou aller quelque part (`engine/journey.js`).
  // Le choix reste d'une ouverture à l'autre ; l'arrivée, non : c'est celle d'un jour.
  const [wanted, setGoal] = useState(initial.goal)
  // Pas de séance à vélo : l'accueil revient à la boucle.
  const goal = wanted === 'workout' && params.sport === 'bike' ? 'loop' : wanted
  // Les séances : les derniers réglages de chacune, celles qu'on garde ; celle qu'on
  // règle en pleine page, et celle dont on a demandé le chemin.
  const [workouts, setWorkouts] = useState(initial.workouts)
  const [tuned, setTuned] = useState(null)
  // Le jour où l'on a vu ou écarté l'idée : elle ne revient que le lendemain.
  const [ideaDay, setIdeaDay] = useState(initial.ideaDay)
  const [workout, setWorkout] = useState(null)
  const [destination, setDestination] = useState(null)
  const [placingDest, setPlacingDest] = useState(false)
  // Au plus court, plus long (à la distance ou la durée des réglages), ou
  // aller-retour par d'autres rues : un choix d'habitude, gardé.
  const [tripKind, setTripKind] = useState(initial.tripKind)
  const journey = goal === 'journey'
  const session = goal === 'workout'
  // Les étapes, le côté et le reste des filtres ne servent qu'aux boucles.
  const looping = goal === 'loop'
  // Il s'arrête de lui-même dès qu'on change d'écran ou de boucle : laissé
  // allumé, il serait reparti au retour sur la carte.
  useEffect(() => setFlying(false), [running, tab, viewing, summary, selected?.id])
  const stageRef = useRef(null)
  const compassRef = useRef(null)

  // Laissés tels quels, ces réglages restaient à l'écran, et le prochain `save` les
  // réécrivait dans le magasin vidé.
  const reread = () => {
    const kept = screenOf(load())
    library.reload()
    startAppearance()
    startLang()
    syncIcon()
    setParams(kept.params)
    setMapStyle(kept.mapStyle)
    setCycleways(kept.cycleways)
    setPoiPrefs(kept.pois)
    setSpeaking(kept.speaking)
    setRunView(kept.runView)
    setGoal(kept.goal)
    setTripKind(kept.tripKind)
    setWorkouts(kept.workouts)
    setIdeaDay(kept.ideaDay)
    setSearches(savedSearches())
    setZones(listZones())
  }

  const keepPlace = (name) => {
    const from = naming === true ? start : naming
    if (!from) return
    // Le point choisi, et non le seuil de la rue où le repère s'est posé : c'est
    // de lui que se déduit, à chaque recherche, le côté par où sortir.
    const { lat, lon, street } = askedOf(from)
    library.keepPlace({ id: `p${Date.now()}`, name, lat, lon, ...(street ? { street } : {}) })
    setNaming(false)
  }

  // --- génération -----------------------------------------------------------
  // Ce qui reste ici : traduire les réglages en demande, et ce que l'écran doit
  // faire autour — ranger les filtres, revenir à l'onglet, replier la feuille.
  // Le calcul, son jeton et son élargissement sont dans `useSearch.js`.
  const search = useCallback(
    // `trip` dit de quoi il s'agit : qui le donne ne demande pas la séance d'avant, que
    // `session` garde encore jusqu'au prochain rendu.
    async (next, { regenerate = false, keep = true, through = stages, from = start, to = destination, trip, kind = tripKind, drill = session && trip === undefined ? workout : null } = {}) => {
      const active = next || params
      if (next) {
        setParams(next)
        // L'idée du jour a sa distance à elle : l'habituelle attend la prochaine ouverture.
        if (keep) save({ params: next })
      }
      setFiltersOpen(false)
      if (!from) {
        setFinding('start')
        return
      }
      // Un trajet sans arrivée : il n'y a rien à calculer, on demande où aller.
      const going = trip ?? journey
      if (going && !to) {
        setPlacing(false)
        setFinding('to')
        return
      }

      // Une recherche ordinaire repart de zéro ; « Régénérer » tourne les polygones
      // d'un cran de plus et s'écarte des directions qu'on vient de montrer. La
      // même demande relancée sur ses propres propositions — les filtres
      // rouverts et validés sans rien changer — en est une aussi : refaite à
      // l'identique, elle rendait exactement les mêmes boucles.
      const request = drill
        ? { ...toRequest(active, from), workout: workoutAsk(drill) }
        : going
        ? {
            ...toRequest(active, from),
            to: { lat: to.lat, lon: to.lon, ...(to.label ? { label: to.label } : {}) },
            ...(kind === 'round' ? { roundtrip: true } : kind === 'stretch' ? { stretch: true } : {}),
          }
        : { ...toRequest(active, from), ...stagesAsked(through) }
      const key = JSON.stringify(request)
      const again = regenerate || (Boolean(result?.request && result.routes.length) && key === lastAsked.current)
      lastAsked.current = key
      variation.current = again ? variation.current + 1 : 0
      const avoid = again ? (result?.routes ?? []).map((r) => r.bearing) : []

      setTab('explore')
      setSheet('peek')
      // Les signalements sont lus au moment du départ de la recherche, pas
      // gardés en mémoire : celui qu'on vient de faire en courant doit compter
      // dès la boucle suivante.
      //
      // Le repère se pose ensuite sur la rue, là où la boucle commence ; la
      // demande, elle, repart toujours du point choisi — la maison, pas le
      // trottoir —, pour que chaque recherche sorte du même côté.
      const asked = askedOf(from)
      // Ce qu'on a déjà vu d'ici — et déjà couru, quand on demande à l'éviter —
      // recule au choix, et une graine neuve fait varier chaque recherche : la
      // même demande, relancée un autre jour, rendait la même liste dans le
      // même ordre (`seed`, `familiar`, `engine/service.js`).
      const targetM = (request.distance_km ?? estimateKm(active)) * 1000
      const familiar = [
        ...shownFrom(asked),
        ...((active.avoid ?? []).includes('known') ? ranFrom(history, asked, targetM) : []),
      ]
      const shown = await found.run(
        {
          ...request,
          variation: variation.current,
          avoid_bearings: avoid,
          seed: 1 + Math.floor(Math.random() * (2 ** 32 - 1)),
          familiar,
          ...fieldNotes(),
        },
        {
          from: asked,
          onStart: (point) => here.setPoint({ ...point, asked }),
        },
      )
      if (shown?.routes.length && !drill) rememberShown(asked, shown.routes)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [params, start, result, stages, history, goal, destination, tripKind, workout],
  )

  // L'arrivée posée ou cherchée. Un point touché sur la carte n'a pas de nom :
  // on le demande, comme pour le départ, pour le favori et la carte du panneau.
  const pickDestination = async (point, label) => {
    setPlacingDest(false)
    setFolded(false)
    // Sans départ à relier, la carte va la voir ; sinon elle cadre les deux bouts (`crow`).
    if (label !== undefined && !start) here.look(point)
    haptic('tickHaptic')
    found.forget()
    const placed = { lat: point.lat, lon: point.lon, label: label ?? null }
    setDestination(placed)
    if (label !== undefined) return
    const place = await describePlace(point.lat, point.lon).catch(() => null)
    if (place?.label) setDestination((d) => (d === placed ? { ...placed, label: place.label } : d))
  }
  const chooseGoal = (next) => {
    setGoal(next)
    // « Libre » et la séance sont l'envie d'un jour : l'app rouvre sur une boucle ou un trajet.
    if (next === 'loop' || next === 'journey') save({ goal: next })
    setPlacingDest(false)
    found.forget()
  }
  // Un onglet retiré dans « Mon compte › Accueil » rend la main à « Boucle » : au
  // moment où on l'enlève, à l'ouverture, et après une sauvegarde restaurée.
  useEffect(() => {
    if (params.hiddenFilters?.includes(goal)) chooseGoal('loop')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.hiddenFilters])
  const keepWorkouts = (next) => {
    setWorkouts(next)
    save({ workouts: next })
  }
  // Une séance gardée du temps des compteurs n'a pas de phrase : Milo l'écrit.
  const tune = (w) => setTuned(w.text != null ? w : { ...w, text: phraseOf(w) })
  // La séance écrite devient celle qu'on retrouvera sur l'accueil, et part chercher son chemin.
  const findWorkout = (w) => {
    keepWorkouts({ ...workouts, last: { ...workouts.last, mine: w } })
    setWorkout(w)
    setTuned(null)
    search(undefined, { drill: w })
  }
  const chooseTripKind = (next) => {
    setTripKind(next)
    save({ tripKind: next })
    found.forget()
  }
  // Des propositions à l'accueil.
  const backHome = () => {
    setSheet('peek')
    setFolded(false)
    found.forget()
  }
  // Le retour : B devient le départ, A l'arrivée — et, depuis les résultats,
  // la recherche repart ; depuis l'accueil, on inverse seulement.
  const swapEnds = ({ run = true } = {}) => {
    if (!start || !destination) return
    const home = askedOf(start)
    const back = { lat: home.lat, lon: home.lon, label: startLabel ?? null }
    const from = { lat: destination.lat, lon: destination.lon }
    applyStart(from, destination.label ?? undefined, true)
    setDestination(back)
    if (run) search(undefined, { from, to: back })
    else found.forget()
  }
  const returnTrip = () => swapEnds()
  // Un lieu choisi dans la recherche devient le départ, sous les yeux aussi.
  const startFrom = (p) => {
    setFolded(true)
    applyStart(placeOf(p), p.label, true)
  }

  // --- les étapes ---------------------------------------------------------------
  // Le nom vient après : le repère se pose sans attendre le réseau.
  const nameIt = (point, put) =>
    describePlace(point.lat, point.lon)
      .then((place) => place?.label && put((p) => (p?.lat === point.lat && p?.lon === point.lon ? { ...p, label: place.label } : p)))
      .catch(() => {})
  const nameStage = (point) => nameIt(point, (change) => setStages((list) => list.map(change)))
  const addStage = (point) => {
    if (!requirePlus('via')) return
    haptic('tickHaptic')
    setSpot(null)
    setPlacing(false)
    setStagesOpen(true)
    if (stages.length >= MAX_STOPS) return
    setStages((list) => [...list, point].slice(0, MAX_STOPS))
    if (!point.label) nameStage(point)
  }
  // Un repère glissé change d'endroit, et de nom.
  const moveStage = (point, i) => {
    setStages((list) => list.map((s, k) => (k === i ? point : s)))
    nameStage(point)
    if (result) search(undefined, { through: stages.map((s, k) => (k === i ? point : s)) })
  }
  const dropStages = () => {
    setStages([])
    if (result) search(undefined, { through: [] })
  }
  const closeStages = (patch) => {
    setStagesOpen(false)
    if (result) search(patch ? { ...params, ...patch } : undefined)
    else if (patch) changeParams(patch)
  }

  // --- un lieu touché sur la carte ----------------------------------------------
  const openSpot = (point) => {
    if (siding || stagesOpen || placing || placingDest) return
    haptic('tickHaptic')
    setSheet('peek')
    setSpot(point)
    nameIt(point, setSpot)
  }

  // --- la demande écrite -----------------------------------------------------------
  // « 12 km plat à Annecy » : les réglages d'abord, puis les lieux, cherchés par
  // leur nom. Un lieu introuvable arrête tout : partir d'ailleurs sans le dire
  // serait pire que ne rien chercher.
  const askPhrase = async (read) => {
    if ((read.par?.length && !requirePlus('via')) || (read.vers && !requirePlus('journey'))) return
    const near = start ?? null
    const find = async (name) => {
      const [place] = await searchPlaces(name, undefined, near).catch(() => [])
      if (!place) throw new Error(t('« {name} » reste introuvable. Vérifie le nom, ou retire-le.', { name }))
      return { lat: place.lat, lon: place.lon, label: place.short, ...(place.street ? { street: place.street } : {}) }
    }
    const from = read.lieu ? await find(read.lieu) : null
    const to = read.vers ? await find(read.vers) : null
    const through = []
    for (const name of (read.par ?? []).slice(0, MAX_STOPS)) through.push(await find(name))
    setFinding(null)
    setFolded(false)
    if (read.ici) here.startFromHere()
    if (from) applyStart(placeOf(from), from.label, true)
    const mine = geo.position && read.ici ? { lat: geo.position[1], lon: geo.position[0] } : null
    const kind = read.forme === 'ar' ? 'round' : read.km != null || read.kmMin != null || read.min != null ? 'stretch' : 'oneway'
    if (to) {
      setDestination(to)
      setTripKind(kind)
      chooseGoal('journey')
    } else if (goal !== 'loop') chooseGoal('loop')
    if (through.length) setStages(through)
    search({ ...params, ...patchOf(read, params) }, { from: (from && placeOf(from)) ?? mine ?? start, trip: Boolean(to), ...(to ? { to, kind } : {}), ...(through.length ? { through } : {}) })
  }

  // La zone gardée, les boucles affichées sont refaites sans elle : c'est la
  // question qu'on vient de poser, comme pour le point de passage.
  const keepZone = () => {
    setZones(addZone(zoneDraft.shape === 'polygon' ? { ...zoneDraft, polygon: ringOf(zoneDraft.points) } : zoneDraft))
    setZoneDraft(null)
    haptic('tickHaptic')
    if (result?.request) search()
  }
  // Depuis « Mon compte », elles se refont derrière, sans chasser de la page. Un nom
  // changé n'y change rien, et un favori rouvert ne répond à aucune demande.
  const onZones = (next) => {
    const avoided = (list) => list.filter((z) => z.on !== false).map((z) => z.id).join()
    setZones(next)
    if (!result?.request || avoided(next) === avoided(zones)) return
    search()
    setTab('account')
  }

  const changeParams = (patch) => {
    const next = { ...params, ...patch }
    setParams(next)
    save({ params: next })
  }

  // --- préparation en fond -----------------------------------------------------
  // Dès que le départ et les réglages sont connus, les rues de la zone se
  // téléchargent en fond, et leur graphe se construit : la recherche qui suit
  // les trouve prêts — voir `engine/worker.js`. Rien pour Paris par défaut,
  // qui n'est qu'un repli quand la position est refusée ; rien sans réseau, ni
  // quand le téléphone demande d'économiser les données.
  const prefetchKey = useMemo(() => {
    if (!start || start === PARIS) return null
    return JSON.stringify(toRequest(session ? { ...params, mode: 'distance', distance_km: WORKOUT_ZONE_KM, range_km: null } : params, start))
  }, [start, params, session])
  const { prepared, preparing } = usePrefetch(prefetchKey, running, online)
  const streetsReady = prefetchKey !== null && prepared === prefetchKey
  // Les rues d'ici, déjà là : les réglages qu'on essaie dans les filtres se
  // jugent sur elles, sans rien télécharger.
  const tryHere = streetsReady && looping ? (draft) => tryWishesOnDevice({ ...toRequest(draft, start), ...stagesAsked(stages), ...fieldNotes() }) : null

  // --- favoris et historique --------------------------------------------------
  // La même clé que celle des cartes hors ligne, et pour cause : c'est elle
  // qui relie un favori à sa carte. En recopier la formule ici marchait tant
  // que les deux restaient identiques — le jour où l'une aurait bougé,
  // l'app aurait affiché « carte disponible » sur un parcours dont la carte
  // serait devenue introuvable, sans rien signaler.
  const isFavorite = library.isFavorite(selected)
  // Le parcours de la sortie affichée, qu'on peut garder. À l'arrivée, c'est celui
  // qu'on suivait ; plus tard, la sortie elle-même en garde le tracé prévu.
  const runRoute = !shownRun || shownRun.free ? null : viewing ? (viewing.geometry?.length > 1 ? viewing : null) : selected

  /** Rouvre un parcours gardé — un favori, ou celui d'une sortie à refaire. */
  function openRoute(r) {
    found.show(r)
    setTab('explore')
    setSheet('peek')
  }

  // La demande d'où vient le parcours suivi : c'est avec elle qu'un détour se
  // calcule en course.
  const detourRequest = useMemo(() => requestFor(selected, result, params), [selected, result, params])
  const detour = useDodge({ selected, request: detourRequest, swap: found.swap, fail: (err) => found.fail(t(err.message)) })

  // Le départ s'annonce au proche, si on l'a demandé : Messages s'ouvre avec
  // le message prêt, et le compte à rebours part au retour dans l'app.
  // Les carrés à proposer avant de partir, et les boucles pour lesquelles on a
  // déjà répondu « Partir sans » : redemander à chaque départ de la même boucle,
  // c'est apprendre à fermer la fenêtre sans la lire.
  const [zoneOffer, setZoneOffer] = useState(null)
  const zonesDeclined = useRef(new Set())
  const startRoute = () => {
    const keys =
      // Les zones entières sont un avantage Lacet+ ; la carte du parcours, elle,
      // se garde pour tous au départ (`keepForRun`).
      selected && plusActive() && navigator.onLine !== false && offline.offersZones() && !zonesDeclined.current.has(offline.keyOf(selected))
        ? offline.missingZones(selected.geometry)
        : []
    if (keys.length) setZoneOffer({ keys, geometry: selected.geometry })
    else beginRun('route')
  }
  const answerZoneOffer = (choice) => {
    if (choice === 'skip') zonesDeclined.current.add(offline.keyOf(selected))
    if (choice === 'never') save({ zonePrompt: false })
    setZoneOffer(null)
    beginRun('route')
  }

  const beginRun = async (kind) => {
    // La carte du parcours se garde en fond pendant le compte à rebours : si le
    // réseau tombe en forêt, elle reste là — voir `keepForRun`.
    if (kind === 'route' && selected) {
      const style = offlineStyleFor(mapStyle)
      offline.keepForRun(selected, style).catch(() => {})
      // Les carrés téléchargés que la boucle traverse, repris en fond s'ils ont
      // plus de deux mois : voir `staleZones`.
      const stale = navigator.onLine !== false ? offline.staleZones(selected.geometry, style) : []
      if (stale.length) import('./ZoneSheet.jsx').then((m) => m.enqueueZones(stale, style)).catch(() => {})
    }
    if (announcing()) {
      await announceDeparture({
        route: kind === 'route' ? selected : null,
        sport: params.sport,
        from: geo.position ?? (start ? [start.lon, start.lat] : null),
      })
    }
    run.countdown(kind)
    // Le temps du décompte, la boucle se recale sur la position exacte : elle
    // a été préparée d'un repère posé à quelques dizaines de mètres de la
    // porte — voir `restart.js`. Passé le décompte, on n'y touche plus.
    setShifted(false)
    if (kind !== 'route' || !selected) return
    const chosen = selected
    shifting.current = true
    locateOnce(
      (geo) => {
        if (!shifting.current) return
        shifting.current = false
        const moved = startHere(chosen, [geo.coords.longitude, geo.coords.latitude], geo.coords.accuracy)
        if (!moved) return
        found.swap(chosen.id, moved)
        setShifted(true)
      },
      () => {},
      { timeoutMs: 3000 },
    )
  }
  const shifting = useRef(false)
  const [shifted, setShifted] = useState(false)

  // --- l'autre sens ------------------------------------------------------------
  // La même boucle retournée : mêmes rues, même note, mais les côtes dans
  // l'autre sens, le vent à la fin, et toutes les consignes refaites. Le moteur
  // la recalcule à partir du candidat qu'il a gardé ; si le graphe a été
  // remplacé entre-temps, il le dit, et on ne prétend pas savoir.
  const [reversing, setReversing] = useState(false)
  // Le moteur ne retourne que ce qu'il vient de calculer : un favori rouvert ou un
  // fichier importé aboutissaient à « cette
  // boucle n'est plus en mémoire ». À vélo, une boucle à sens unique ne se
  // retourne pas (`worker.js`).
  const canReverse = Boolean(
    selected &&
      !selected.oneway &&
      !selected.workout &&
      !result?.meta?.journey &&
      result?.meta?.engine === 'local' &&
      result.routes.some((r) => r.id === selected.id),
  )
  const reverseSelected = async () => {
    if (!selected || reversing) return
    setReversing(true)
    try {
      const { route } = await reverseOnDevice(selected.id)
      found.swap(selected.id, route)
    } catch (err) {
      found.fail(t(err.message))
    } finally {
      setReversing(false)
    }
  }

  // --- un parcours venu d'ailleurs ---------------------------------------------
  // Le fichier entre comme favori : c'est là qu'on va chercher un parcours
  // qu'on n'a pas calculé, et de là qu'on le lance. Accroché aux rues, il est
  // décrit comme une boucle de Lacet : note, types de voie, revêtement,
  // traversées, dénivelé, consignes — voir `matchedRoute`, `engine/service.js`.
  const importGpx = async (file, onTrace) => {
    const { parseGpx } = await import('./engine/gpxImport')
    await bringIn(parseGpx(await file.text(), { name: file.name.replace(/\.gpx$/i, '') }), { onTrace })
  }

  // La boucle d'un ami, ouverte depuis son lien (`loopPage.js`) : elle entre comme un
  // fichier, dans son sport à lui. Déjà gardée, elle se rouvre telle quelle : on
  // retouche le lien pour la retrouver, et le nom qu'on lui a donné s'y perdait.
  const openLoop = async ({ sport, hidden, line }) => {
    const asked = { ...params, ...asSport(params, sport) }
    changeParams(asked)
    const { toRoute } = await import('./engine/gpxImport')
    const { id } = toRoute({ coords: line })
    const mine = saved.find((r) => r.id === id && r.grade)
    if (mine) return openRoute(await whole(mine))
    await bringIn({ name: t('Boucle d’un ami'), coords: line }, { asked, hidden })
  }

  const bringIn = async (lu, { onTrace, asked = params, hidden }) => {
    const { toRoute } = await import('./engine/gpxImport')
    // Le dessin du fichier, tout de suite : l'écran d'attente le trace pendant
    // que les rues se reconnaissent.
    onTrace?.(lu.coords, lu.name)
    const traced = Date.now()
    const brut = {
      ...toRoute(lu, { sport: asked.sport, secondsPerKm: secondsPerKm(asked) }),
      hidden,
    }

    // **Reconnaître les rues.** Un fichier ne donne que des points ; accroché au
    // réseau, il rend un parcours comme les autres — noms de rues, traversées,
    // note, consignes. Le téléchargement des rues peut prendre quelques
    // secondes, d'où la barre de progression ; si rien n'est reconnu, on garde
    // le tracé tel quel plutôt que de prétendre.
    let route = brut
    await found.working(async (etape) => {
      try {
        const out = await matchOnDevice({ trace: lu.coords, sport: asked.sport, name: brut.name, secondsPerKm: secondsPerKm(asked) }, etape)
        if (out?.route) route = { ...out.route, id: brut.id, hidden }
      } catch {
        /* pas de réseau, ou rues introuvables : le tracé brut fera l'affaire */
      }
    })

    // Le tracé se dessine, puis une lueur le parcourt une fois (`Library.jsx`) :
    // les rues déjà sur le téléphone se reconnaissent en un éclair, et l'écran
    // d'attente disparaissait avant la fin du dessin.
    if (onTrace) await new Promise((done) => setTimeout(done, IMPORT_SHOWN_MS - (Date.now() - traced)))

    library.keepRoute(route)
    // On l'ouvre tout de suite sur la carte : importer sans voir ce qui est
    // entré laisserait douter que le bon fichier ait été choisi.
    found.show(route)
    setTab('explore')
    setSheet('peek')
    haptic('pulseHaptic')
    // Le bandeau « importée et analysée » ne reste que le temps d'être lu.
    setFreshImport(route.id)
    clearTimeout(freshTimer.current)
    freshTimer.current = setTimeout(() => setFreshImport(null), 4500)
  }
  const [freshImport, setFreshImport] = useState(null)

  // L'allure suit celle des sorties, tant qu'on ne l'a pas réglée soi-même.
  const learned = useMemo(() => learnedPace(history), [history])
  useEffect(() => {
    if (!learned || !followsRuns(params) || params.pace_sec_per_km === learned) return
    const next = { ...params, pace_sec_per_km: learned, pace_auto: true }
    setParams(next)
    save({ params: next })
  }, [learned, params])

  // Les favoris notés avant que les routes passantes ne comptent se renotent un
  // par un, quand on ouvre la liste et jamais pendant une sortie. Un parcours
  // qu'on n'a pas reconnu n'est pas retenté avant la prochaine ouverture de l'app.
  const [ungraded, setUngraded] = useState([])
  useEffect(() => {
    if (tab !== 'routes' || running) return undefined
    const route = saved.find((r) => oldGrade(r) && !ungraded.includes(keyOf(r)))
    if (!route) return undefined
    let off = false
    whole(route).then(async (full) => {
      const patch = await regrade(full, matchOnDevice)
      if (off) return
      if (patch) library.regrade(full, patch)
      else setUngraded((keys) => [...keys, keyOf(route)])
    })
    return () => {
      off = true
    }
  }, [tab, running, saved, ungraded])
  const freshTimer = useRef(null)

  // Un GPX ouvert avec Lacet depuis une autre app — une boucle qu'un ami a
  // partagée — entre comme s'il venait du champ « Importer un GPX ».
  const unread = (err) => found.fail(err?.message || t('Ce fichier n\'a pas pu être lu.'))
  useEffect(() => {
    if (!isNative()) return
    import('./native').then((n) =>
      n.onOpenedUrl({
        onFile: (file) => setShortcut({ kind: 'file', file, at: Date.now() }),
        onError: unread,
        onShortcut: (asked) => setShortcut({ ...asked, at: Date.now() }),
      }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // La vignette d'écran d'accueil : « 10 km » cherche, « Libre » part. L'app
  // qu'elle vient d'ouvrir n'a pas encore de départ : la recherche l'attend un peu.
  // Une sortie en cours, ou interrompue et pas encore rangée, passe avant. La
  // vignette s'oublie alors ; un parcours reçu, lien ou GPX, attend qu'elle soit
  // finie et son bilan refermé : il remplaçait celui qu'on suivait.
  const [shortcut, setShortcut] = useState(null)
  useEffect(() => {
    if (!shortcut) return
    const taken = running || starting || pending || !welcomed
    if (['loop', 'file'].includes(shortcut.kind)) {
      if (taken && !shortcut.waited) return setShortcut({ ...shortcut, waited: true })
      if (taken || (shortcut.waited && summary)) return
    } else if (taken || Date.now() - shortcut.at > SHORTCUT_WAIT_MS) return setShortcut(null)
    if (shortcut.kind === 'search' && !start) return
    setShortcut(null)
    // L'app garde en mémoire l'écran qu'on a quitté : une feuille, un panneau ou la
    // réponse d'une recherche cacheraient ce qui arrive.
    document.querySelectorAll('[data-modal]').forEach((sheet) => sheet.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    found.cancel?.()
    setFinding(null)
    setSpot(null)
    setSiding(false)
    setStagesOpen(false)
    setZoneDraft(null)
    setPlacing(false)
    setPlacingDest(false)
    setViewing(null)
    run.closeSummary()
    setTab('explore')
    if (shortcut.kind === 'free') return void beginRun('free')
    if (shortcut.kind === 'loop') return void openLoop(shortcut)
    if (shortcut.kind === 'file') return void importGpx(shortcut.file).catch(unread)
    chooseGoal('loop')
    search({ ...params, mode: 'distance', distance_km: shortcut.km, range_km: null, precise: false }, { trip: false, to: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shortcut, start, running, starting, pending, welcomed, summary])

  // Le bouton retour d'Android : il défait une chose à la fois, de la plus
  // récente à la plus ancienne. Rend faux quand il ne reste que l'accueil.
  // En sortie, il ne referme que ce qui est posé dessus : un appui par erreur
  // dans la poche ne doit pas l'arrêter.
  const goBack = () => {
    if (closeOverlay()) return true
    if (running) return false
    if (finding) setFinding(null)
    else if (zoneDraft) setZoneDraft(null)
    else if (spot) setSpot(null)
    else if (siding) setSiding(false)
    else if (stagesOpen) closeStages()
    else if (placing || placingDest) {
      setPlacing(false)
      setPlacingDest(false)
    } else if (viewing) setViewing(null)
    else if (summary) run.closeSummary()
    else if (tab === 'account' && accountPage) setAccountPage(parentOf(accountPage))
    else if (tab !== 'explore') setTab('explore')
    else if (result && sheet !== 'peek') setSheet('peek')
    else if (result) backHome()
    else return false
    return true
  }
  const backRef = useRef(goBack)
  backRef.current = goBack
  useEffect(() => {
    onBackButton(() => backRef.current())
  }, [])

  const toggleRunView = () => {
    const next = runView === 'north' ? 'heading' : 'north'
    setRunView(next)
    save({ runView: next })
  }

  // Le parcours qu'on regarde ou qu'on court, et ce qu'on croise en chemin.
  const shownRoute = running ? liveRoute ?? (freeRun ? null : selected) : viewing || summary ? null : selected
  const stops = usePois(shownRoute, poiPrefs)

  // Ce que dessine la carte : la sortie relue ou terminée prend la place du
  // parcours. Mémorisé, et pas pour la vitesse : `MapView` recadre la carte à
  // chaque nouveau tracé, et un objet refait à chaque rendu en était un. On
  // zoomait sur un carrefour d'une sortie relue, et la carte revenait d'elle-même
  // au cadrage complet au rendu suivant — à chaque relevé GPS, position suivie.
  const suggestion = useIdea({
    // L'idée prend la place de l'accueil, que les conseils montrent : elle les suit.
    wanted: welcomed && !touring && looping && params.sport !== 'bike' && !params.hiddenFilters?.includes('idea') && !stages.length && !destination && !running && ideaDay !== dayKey(),
    start: start === PARIS ? null : start,
    ready: streetsReady,
    params,
    history,
    pace: secondsPerKm(params),
  })
  const ideaShown = Boolean(suggestion.idea) && !running && !viewing && !summary && tab === 'explore' && !result && !busy && !error && !pending && !placing && !siding && !stagesOpen && !spot
  const closeIdea = () => {
    setIdeaDay(dayKey())
    save({ ideaDay: dayKey() })
  }
  const openIdea = () => {
    const { idea, found: ready, route } = suggestion
    const next = ideaParams(params, idea)
    closeIdea()
    haptic('tickHaptic')
    // Pas encore prête, ou introuvable : une recherche ordinaire, qui montre où elle en est.
    if (!route) return search(next, { keep: false })
    setParams(next)
    found.adopt(ready, route)
    const asked = askedOf(start)
    const [lon, lat] = route.geometry[0]
    here.setPoint({ lat, lon, asked })
    rememberShown(asked, ready.routes)
  }

  const mapRoute = useMemo(() => {
    if (viewing || summary?.track) return ranRoute(viewing ?? summary)
    if (running) return liveRoute ?? (freeRun ? null : selected)
    // La sortie coupée : ce qu'on avait déjà couru.
    if (!selected && pending?.trail?.length > 1) return ranRoute({ track: pending.trail, track_t: pending.trailT })
    return selected ?? (ideaShown ? suggestion.route : null)
  }, [viewing, summary, running, freeRun, liveRoute, selected, pending, ideaShown, suggestion.route])

  const sport = SPORTS.find((s) => s.key === params.sport)
  // Les boucles trouvées, à l'écran : la barre du haut dit la demande, et les
  // onglets s'effacent — on choisit, ou on revient.
  const onMapTab = !running && !viewing && !summary && tab === 'explore'
  const browsing = onMapTab && result
  // Les étapes sont celles de la demande : un favori rouvert n'y répond pas.
  const staged = stages.length > 0 && !running && looping && (!result || Boolean(result.request) || stagesOpen)
  // Un panneau qui se règle sur la carte prend la place de l'accueil.
  const tuning = onMapTab && (spot || siding || stagesOpen)
  // La sortie coupée passe avant tout le reste : l'accueil l'attend.
  const cut = onMapTab && !browsing && !busy && !error ? pending : null
  // Les conseils se posent sur l'accueil ouvert, quand rien d'autre n'y demande l'œil.
  const guiding = touring && welcomed && onMapTab && looping && !browsing && !cut && !busy && !error && !tuning && !placing && !placingDest && !finding && !filtersOpen && !tuned && !zoneDraft && !folded
  // Un seul message à la fois, et rien par-dessus une sortie coupée ni les conseils. En
  // course, seul un refus de position se dit ici : le guidage dit le reste.
  const messages = cut || viewing || busy || guiding
    ? []
    : appMessages({
        notice: running ? null : library.notice,
        geo: geoNoticeOpen && welcomed && !placing && (running ? geo.status === 'denied' : onMapTab && !browsing && !tuning && !here.chosen) ? geo.status : null,
        offline: !online && onMapTab && !browsing && !tuning && !error,
        streets: streetsReady,
        onDismiss: library.dismiss,
        onNotice: () => {
          const { list } = library.notice
          library.dismiss()
          if (list === 'storage') return setOver('space')
          run.closeSummary()
          setRoutesView('saved')
          setTab('routes')
        },
        onPlace: running ? null : () => {
          setGeoNoticeOpen(false)
          setFinding('start')
        },
        onCloseGeo: () => setGeoNoticeOpen(false),
      })
  useEffect(() => {
    if (onMapTab) return
    setSpot(null)
    setSiding(false)
    setStagesOpen(false)
    setFinding(null)
  }, [onMapTab])
  // L'état que lit la CSS : la sortie et les pages de liste imposent le leur.
  const sheetMode = running
    ? 'live'
    : shownRun
      ? 'full'
      : tab !== 'explore'
        ? 'page'
        : result?.routes.length
          ? sheet
          : 'peek'
  useEffect(() => setRaised(false), [sheetMode, selected?.id, shownRun?.ranAt])
  const passages = useMemo(
    () => (sheetMode === 'full' && !shownRun ? watchList(selected, params.sport).passages : null),
    [sheetMode, shownRun, selected, params.sport],
  )
  const toggleFlyover = () => {
    if (!flying && !requirePlus('flyover')) return
    // Le suivi de position ramènerait la carte sur soi à chaque relevé.
    here.release()
    setSheet('peek')
    setFlying((f) => !f)
  }
  // Tirer la feuille vers le bas la referme — y compris celle d'une sortie
  // relue, qui n'est pas un état de `sheet` mais une sortie ouverte : sans
  // ça, le geste laissait la feuille en place, apparemment bloquée.
  const pullSheet = (next) => {
    if (next === 'peek' && viewing) setViewing(null)
    setSheet(next)
  }
  const sheetGesture = useSheetDrag(
    // À l'arrivée, la fiche ne se referme que par « Terminer » : un doigt qui
    // glisse, essoufflé, la perdait avant d'avoir rien lu.
    summary && !viewing ? 'ending' : sheetMode,
    pullSheet,
    shellRef,
    // Repliée, la feuille ne s'ouvre vers le haut que sur une boucle à détailler.
    { canOpen: Boolean(selected) && tab === 'explore' },
  )

  // Jusqu'où vont les ondes de l'attente : une boucle ronde qui part de la porte
  // s'en éloigne au plus de son diamètre ; un trajet, jusqu'à l'arrivée ; une
  // séance, le temps de s'échauffer.
  const roundM = session ? warmMetres((tuned ?? workout)?.kind, secondsPerKm(params)) : (expectedKm(params) * 1000) / Math.PI
  const sweepM =
    busy !== 'search' || !start
      ? null
      : journey && destination
        ? haversineM([start.lon, start.lat], [destination.lon, destination.lat])
        : roundM
  // Le même rayon, dessiné sur l'accueil dès qu'on règle la distance.
  const reachM = onMapTab && !busy && (looping || session) && (siding || !result) && !ideaShown && start && !zoneDraft ? roundM : null
  // Les points d'un trajet pas encore cherché, reliés à vol d'oiseau ; les étapes aussi.
  const crow = useMemo(() => {
    if (!onMapTab || busy || result || !start) return null
    const at = (p) => [p.lon, p.lat]
    if (journey) return destination ? [at(start), at(destination)] : null
    return looping && stages.length ? [at(start), ...stages.map(at), at(start)] : null
    // Le panneau change de hauteur avec les étapes et le type de trajet : une
    // liste neuve, et la carte se recadre au-dessus de lui.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onMapTab, busy, result, goal, start, destination, stages, stagesOpen, tripKind])

  // Le fond de carte, choisi sur la carte ou dans « Apparence ».
  const pickMap = (key, cycles) => {
    setMapStyle(key)
    setCycleways(cycles)
    save({ mapStyle: key, cycleways: cycles })
  }

  // Ce qu'on a demandé, dans la barre du haut.
  const asking = (how) => (session && workout ? workoutLine(workout) : askLine(params, how))
  // La séance se règle dans sa page, pas dans les filtres.
  const openFilters = () => (session && workout ? tune(workout) : setFiltersOpen(true))

  const openAccount = (page) => {
    setFiltersOpen(false)
    setAccountPage(page)
    setTab('account')
  }

  const announcement = busy
    ? t('Recherche des itinéraires en cours.')
    : error
      ? t('Échec de la recherche. {message}', { message: t(error.message) })
      : result
        ? routesSpeech(result.routes)
        : ''

  return (
    <div
      className="shell"
      data-sheet={sheetMode}
      data-results={Boolean(browsing && result.routes.length) || undefined}
      data-raised={(sheetMode === 'full' && raised) || undefined}
      data-flying={flying || undefined}
      data-zoning={(zoneDraft && !running) || undefined}
      data-placing={(placing && !running && tab === 'explore') || undefined}
      ref={shellRef}
    >
      {/* `main` plutôt que `div` : la carte, la recherche de lieu et les
          commandes qui flottent dessus sont le contenu principal de l'app. Sans
          ce repère, un lecteur d'écran ne propose aucun moyen d'y sauter, et le
          champ de recherche se retrouvait hors de toute région annoncée. */}
      <main className="stage" ref={stageRef}>
        {/* Le titre de l'app, pour VoiceOver : c'est le premier repère annoncé
            en arrivant, et il est dans la région principale. */}
        <h1 className="visually-hidden">{t('Lacet — boucles de course et de vélo')}</h1>
        <MapView
          styleKey={mapStyle}
          wide={first.current}
          cycleways={cycleways}
          start={start}
          route={mapRoute}
          ghost={!running ? result?.routes : null}
          stops={stops.stops}
          position={running ? livePosition : geo.position}
          accuracy={running && run.margin != null ? run.margin : geo.accuracy}
          supposed={running && run.margin != null}
          cursor={scrub}
          focus={focus}
          follow={running || geo.following}
          navigate={running}
          heading={running ? liveHeading : null}
          guide={running ? run.guide : null}
          orientation={runView}
          overview={overviewAt}
          northAt={northAt}
          compassRef={compassRef}
          placing={placing}
          onPlace={(p) => {
            // Au premier lancement, les conseils attendent l'accueil ouvert.
            setFolded(!touring)
            applyStart(p)
          }}
          onUserMove={() => here.release()}
          // Devant des propositions, seul un repère attrapé replie : il les
          // efface, et l'accueil reviendrait couvrir le point qu'on déplace.
          onUncover={running || guiding || tab !== 'explore' || tuning ? null : (pin) => (pin || !result) && setFolded(true)}
          flyover={flying}
          onFlyoverEnd={() => setFlying(false)}
          via={staged ? stages : undefined}
          placingVia={stagesOpen && stages.length < MAX_STOPS}
          onVia={running || tab !== 'explore' ? null : (point, i) => (i === undefined ? addStage(point) : moveStage(point, i))}
          spot={spot}
          onSpot={onMapTab ? openSpot : null}
          reachM={reachM}
          crow={crow}
          side={directionOf(params.direction)?.deg ?? null}
          onSide={siding ? (direction) => changeParams({ direction }) : null}
          zones={zones}
          zoneDraft={running ? null : zoneDraft}
          destination={running || !journey ? null : destination}
          placingDest={placingDest}
          onDestination={(p) => pickDestination(p)}
          covered={sheetMode === 'page'}
          sport={params.sport}
          sheet={sheetMode}
          passages={passages}
          sweepM={sweepM}
          // En contour, chaque toucher ajoute un sommet ; en cercle, il pose le centre.
          onZoneCenter={(p) =>
            setZoneDraft(
              (d) => d && (d.shape === 'polygon' ? { ...d, points: [...(d.points ?? []), [p.lon, p.lat]].slice(0, 64) } : { ...d, ...p }),
            )
          }
          onPickRoute={(id) => {
            const match = result?.routes.find((r) => r.id === id)
            if (match) setSelected(match)
          }}
        />

        {zoneOffer && (
          <Suspense fallback={null}>
            <ZoneSheet mapStyle={mapStyle} offer={zoneOffer} onStart={answerZoneOffer} onClose={() => setZoneOffer(null)} />
          </Suspense>
        )}

        {/* Par-dessus la carte, et par-dessus tout le reste : pendant ces trois
            secondes, il n'y a rien d'autre à faire que partir. */}
        {starting && (
          <Countdown
            note={shifted ? t('Départ recalé sur ta position') : null}
            distanceM={starting === 'route' ? selected?.distance_m : null}
            durationS={starting === 'route' ? selected?.duration_s : null}
            onCancel={() => {
              shifting.current = false
              run.cancelCountdown()
            }}
            onDone={() => {
              shifting.current = false
              run.begin()
            }}
          />
        )}

        {/* Sur une sortie passée ou l'écran de fin, la carte montre une trace
            finie : chercher un lieu de départ n'y a pas de sens. */}
        {browsing && (
          <ResultBar
            sheet={sheetMode}
            ask={result.request ? asking(result.meta) : t('Ce parcours')}
            onHome={backHome}
            onPeek={() => setSheet('peek')}
            onOpenFilters={openFilters}
            onShare={() => setSharing(true)}
          />
        )}
        {viewing && (
          <div className="stage__top stage__top--sheet">
            <button className="askbar__round" onClick={() => setViewing(null)} aria-label={t('Retour aux sorties')}><Icon name="chevronLeft" size={22} /></button>
            <button className="askbar__round" onClick={() => setRunSharing(true)} aria-label={t('Partager la sortie en image')}><Icon name="share" size={22} /></button>
          </div>
        )}
        {/* L'arrivée s'est déclenchée d'elle-même : si c'était trop tôt, on
            repart sans rien perdre. */}
        {!viewing && summary?.arrived && (
          <div className="stage__top stage__top--sheet">
            <button className="askbar askbar__resume" onClick={() => run.continueRun(summary, (entry) => library.forget(entry))}>
              <Icon name="play" size={18} />{t('Pas fini ? Reprendre')}</button>
          </div>
        )}
        {siding && (
          <div className="stage__top stage__top--results">
            <div className="askbar askbar--title">
              <button onClick={() => setSiding(false)} aria-label={t('Retour')}><Icon name="chevronLeft" size={22} /></button>
              <b>{t('De quel côté ?')}</b>
            </div>
          </div>
        )}
        {onMapTab && !browsing && !siding && (
          busy === 'search' ? (
            <ResultBar sheet="peek" ask={asking({ journey, roundtrip: tripKind === 'round', stretched: tripKind === 'stretch' })} onHome={found.cancel} waiting />
          ) : (
            <StartBar
              start={start}
              label={startLabel}
              locating={geo.status === 'locating'}
              ready={streetsReady}
              loading={preparing}
              journey={journey}
              destination={destination}
              onFind={setFinding}
              onSwap={() => swapEnds({ run: false })}
              onClear={() => {
                setDestination(null)
                found.forget()
              }}
            />
          )
        )}

        {running ? (
          <RunTools
            onStyles={() => setStylesOpen(true)}
            speaking={speaking}
            onVoice={() => {
              setSpeaking(!speaking)
              save({ speaking: !speaking })
            }}
            runView={runView}
            onRunView={toggleRunView}
            compassRef={compassRef}
            onOverview={freeRun && !liveRoute ? null : () => setOverviewAt(Date.now())}
          />
        ) : (
          <MapTools
            geo={geo}
            onLocate={() => {
              setGeoNoticeOpen(true)
              here.centerOnMe()
            }}
            onStyles={() => setStylesOpen(true)}
            placing={placing}
            onPlacing={(on) => {
              setSpot(null)
              setPlacing(on)
            }}
            places={places}
            onPickPlace={(place) => applyStart(placeOf(place), place.name, true)}
            onDropPlace={(id) => library.dropPlace(id)}
            onFromHere={() => {
              setGeoNoticeOpen(true)
              here.startFromHere()
            }}
            onKeepStart={start ? () => setNaming(true) : null}
            onPlacingVia={journey || session ? null : () => {
              if (!requirePlus('via')) return
              setPlacing(false)
              setSpot(null)
              setStagesOpen(true)
            }}
            drawingZone={Boolean(zoneDraft)}
            onZone={() => {
              if (!zoneDraft && !requirePlus('zones')) return
              setPlacing(false)
              setSpot(null)
              setStagesOpen(false)
              setSheet('peek')
              setZoneDraft((d) => (d ? null : { radius_m: ZONE_RADIUS.initial, name: '' }))
            }}
            compassRef={compassRef}
            onNorth={() => setNorthAt(Date.now())}
            flying={flying}
            onFlyover={
              selected?.geometry?.length > 1 && tab === 'explore' && !viewing && !summary
                ? toggleFlyover
                : null
            }
          />
        )}

        {/* Seule une consigne transitoire flotte sur la carte. Un message
            permanent y masquerait le tracé — il appartient au panneau. */}
        {placing && (
          <div className="stage__hint">{start ? t('Touche la carte pour poser le départ — ou fais glisser le repère.') : t('Touche ta ville pour t’en approcher, puis ta rue')}</div>
        )}
        {zoneDraft && !running && (
          <ZoneDraft draft={zoneDraft} onChange={setZoneDraft} onKeep={keepZone} onCancel={() => setZoneDraft(null)} />
        )}
        {/* Les étapes, dites et retirables d'un geste : sans elles, on oublierait
            pourquoi toutes les boucles filent du même côté. */}
        {staged && !tuning && tab === 'explore' && (
          <div className={`viapill ${result ? 'viapill--low' : ''}`}>
            <button className="viapill__open" onClick={() => setStagesOpen(true)}><Icon name="via" size={17} />{tn('{n} étape', '{n} étapes', stages.length, { n: stages.length })}</button>
            <button onClick={dropStages} aria-label={t('Retirer les étapes')}><Icon name="close" size={14} /></button>
          </div>
        )}
      </main>

      <aside className="side">
        {/* En course, pas d'en-tête : l'activité et ses réglages ne se changent
            plus, et chaque ligne rendue à la carte compte. */}
        {!running && (
          <header className="side__head" {...sheetGesture()}>
            {(viewing || !summary) && <SheetGrabber open={sheetMode === 'full'} onSet={pullSheet} />}
            {!viewing && tab === 'account' && accountPage ? (
              <div className="side__nav">
                <button className="side__back" onClick={() => setAccountPage(parentOf(accountPage))} aria-label={sectionTitle(parentOf(accountPage))}>
                  <Icon name="chevronLeft" size={24} />
                </button>
                <h2 className="side__title">{sectionTitle(accountPage)}</h2>
              </div>
            ) : (
              !viewing &&
              tab !== 'explore' && <h2 className="side__title">{tab === 'routes' ? t('Mes parcours') : t('Mon compte')}</h2>
            )}
          </header>
        )}

        {/* Ce qui vient de se passer, dit à voix haute par un lecteur d'écran.
            Le reste de l'interface change en silence : la carte se redessine et
            la liste se remplit, mais rien ne l'annonce, et une personne qui
            n'en voit rien reste devant un écran qu'elle croit figé. */}
        <div className="visually-hidden" role="status" aria-live="polite">
          {announcement}
        </div>

        <div
          className="side__body"
          {...sheetGesture(true)}
          onScroll={(e) => {
            const { scrollTop, scrollHeight, clientHeight, parentElement } = e.currentTarget
            if (scrollTop <= 0) setRaised(false)
            // Une fiche qui tiendrait entière une fois montée ne monte pas : son
            // défilement retomberait à zéro, et elle redescendrait aussitôt.
            else if (scrollTop > 8 && scrollHeight - clientHeight > shellRef.current.clientHeight - parentElement.clientHeight) setRaised(true)
          }}
        >
          <Messages list={messages} />
          {shownRun ? (
            <RunDetail
              key={shownRun.ranAt}
              entry={shownRun}
              history={history}
              weightKg={params.weight_kg}
              mapStyle={mapStyle}
              ending={!viewing}
              questions={questions}
              sharing={runSharing}
              onSharing={setRunSharing}
              onClose={() => (viewing ? setViewing(null) : run.closeSummary())}
              onRename={
                viewing
                  ? (r, nom) => {
                      library.rename(r, nom)
                      setViewing({ ...r, name: nom.trim().slice(0, 60) })
                    }
                  : null
              }
              onAnnotate={(patch) => {
                library.annotate(shownRun, patch)
                if (viewing) setViewing((v) => v && { ...v, ...patch })
              }}
              onReplay={(r) => {
                setViewing(null)
                openRoute(r)
              }}
              onDelete={(r) => {
                library.forget(r)
                if (viewing) setViewing(null)
                else run.closeSummary()
              }}
              onKeep={runRoute ? () => library.toggleFavorite(runRoute) : null}
              kept={library.isFavorite(runRoute)}
              // Le bilan se referme sur la boucle retournée, prête à repartir.
              onReverse={
                !viewing && !summary.free && canReverse
                  ? () => {
                      run.closeSummary()
                      reverseSelected()
                    }
                  : null
              }
            />
          ) : running ? (
            <LiveRun
              route={freeRun ? null : selected}
              request={freeRun ? null : detourRequest}
              wayBack={(home, here) => wayBackRequest(params, home, here)}
              sport={params.sport}
              resuming={resume}
              stage={stageRef.current}
              speaking={speaking}
              stops={stops.stops}
              // Partie d'« Essayer à Annecy », la sortie est simulée : on n'y est pas. Le repère
              // a rejoint la rue depuis : c'est le point demandé qui se compare.
              demo={!freeRun && Boolean(start) && askedOf(start).lat === DEMO_START.lat && askedOf(start).lon === DEMO_START.lon}
              onPosition={run.track}
              onGuide={run.follow}
              onReroute={(next) => run.reroute(next)}
              onStop={(stats) => {
                // La feuille revient repliée : restée sur « Détails », elle
                // servait de marge au cadrage, et la boucle se retrouvait
                // minuscule en haut de la carte une fois la feuille baissée.
                setSheet('peek')
                // Avant de ranger la sortie : le parcours recalculé s'oublie avec elle.
                setQuestions(questionsAfter(liveRoute ?? (freeRun ? null : selected), stats?.trail, params.sport, activeReports()))
                run.finish(stats, { route: selected, sport: params.sport })
              }}
            />
          ) : tab === 'routes' ? (
            <Library
              runs={isNative()}
              here={geo.position ?? (start ? [start.lon, start.lat] : null)}
              initialView={routesView}
              onImport={importGpx}
              importProgress={busy === 'work' ? progress : null}
              saved={saved}
              history={history}
              profile={params}
              mapStyle={mapStyle}
              onOpen={async (r) => openRoute(await whole(r))}
              onOpenRun={openRun}
              onOldRuns={isNative() ? () => setOver('old') : null}
              onProgress={() => setOver('progress')}
              onReport={setReport}
              onRename={library.rename}
              onForget={library.forget}
              onExplore={() => setTab('explore')}
            />
          ) : tab === 'account' ? (
            <Suspense fallback={null}>
              <Account
                mapStyle={mapStyle}
                cycleways={cycleways}
                onMap={pickMap}
                saved={saved}
                zones={zones}
                onZones={onZones}
                page={accountPage}
                onPage={setAccountPage}
                onOldRuns={() => setOver('old')}
                onFreeSpace={() => setOver('space')}
                onReplayTour={() => {
                  forgetTour()
                  setTouring(true)
                  // Les conseils montrent l'accueil des boucles.
                  backHome()
                  setGoal('loop')
                  setAccountPage(null)
                  setTab('explore')
                }}
                params={params}
                geo={geo}
                history={history}
                poiPrefs={poiPrefs}
                onPoiPrefs={(patch) => {
                  const next = { ...poiPrefs, ...patch }
                  setPoiPrefs(next)
                  save({ pois: next })
                }}
                onProfile={(patch) => {
                  const next = { ...params, ...patch }
                  setParams(next)
                  save({ params: next })
                }}
                onClearData={async () => {
                  // Les cartes gardées partent avec le reste : ce sont des données
                  // comme les autres, et ce sont de loin les plus volumineuses.
                  // Les laisser derrière ferait mentir le bouton.
                  //
                  // On l'attend : effacer un cache prend un instant, et l'écran qui
                  // annonce le résultat lit le journal juste après.
                  await offline.clear()
                  // Les rues et altitudes gardées pour calculer hors ligne aussi.
                  await clearEngineData()
                  library.clear()
                  reread()
                  setStages([])
                  setDestination(null)
                  found.forget()
                  run.dropPending()
                }}
                onRestored={reread}
              />
            </Suspense>
          ) : cut && !tuning ? (
            <ResumePanel
              pending={cut}
              onResume={() => run.resumePending((route) => found.show(route))}
              onKeep={() => run.keepPending(params.sport)}
              onDrop={() => run.dropPending()}
            />
          ) : spot ? (
            <SpotPanel
              spot={spot}
              start={start}
              onStart={() => {
                setSpot(null)
                applyStart(placeOf(spot), spot.label, false)
              }}
              onThrough={journey || session ? null : () => addStage(spot)}
              onGo={() => {
                if (!requirePlus('journey')) return
                setSpot(null)
                if (!journey) chooseGoal('journey')
                pickDestination(spot, spot.label)
              }}
              onAvoid={() => {
                if (!requirePlus('zones')) return
                setSpot(null)
                setZoneDraft({ radius_m: ZONE_RADIUS.initial, name: '', lat: spot.lat, lon: spot.lon })
              }}
              onKeep={() => setNaming(spot)}
              onClose={() => setSpot(null)}
            />
          ) : siding ? (
            <SidePanel
              value={params.direction}
              onEverywhere={() => changeParams({ direction: 'auto' })}
              onDone={() => {
                setSiding(false)
                if (result) search()
              }}
            />
          ) : stagesOpen ? (
            <StopsPanel
              stops={stages}
              start={start}
              params={params}
              request={start && start !== PARIS ? toRequest(params, start) : null}
              onRemove={(i) => setStages((list) => list.filter((_, k) => k !== i))}
              onAdd={() => setFinding('stop')}
              onLength={(km) => closeStages({ mode: 'distance', distance_km: km, range_km: null })}
              onDone={() => closeStages()}
            />
          ) : (
            <Explore
              snapped={snapped}
              history={history}
              progress={progress}
              start={start}
              learned={learned}
              busy={busy}
              error={error}
              locating={geo.status === 'locating'}
              result={result}
              selected={selected}
              sheet={sheetMode}
              onCompare={() => setSheet('compare')}
              onPeek={() => setSheet('peek')}
              onFlyover={toggleFlyover}
              sharing={sharing}
              onSharing={setSharing}
              onMoveStart={() => {
                backHome()
                setPlacing(true)
              }}
              onZones={() => openAccount('zones')}
              params={params}
              isFavorite={isFavorite}
              onSelect={setSelected}
              onSearch={() => search()}
              onSearchWith={(patch) => search({ ...params, ...patch })}
              onCancel={found.cancel}
              onRegenerate={() => search(undefined, { regenerate: true })}
              reversing={reversing}
              onReverse={canReverse ? reverseSelected : null}
              detour={detour}
              onOpenFilters={openFilters}
              workouts={workouts}
              onWorkout={tune}
              idea={ideaShown ? { ...suggestion, onOpen: openIdea, onOther: suggestion.other, onClose: closeIdea } : null}
              onTuneWorkout={workout ? () => tune(workout) : null}
              onQuickParams={changeParams}
              onFavorite={() => {
                haptic('tickHaptic')
                library.toggleFavorite(selected)
              }}
              onStart={isNative() ? startRoute : null}
              onFreeRun={isNative() ? () => beginRun('free') : null}
              onOpenSaved={() => setTab('routes')}
              onTryDemo={() => {
                startFrom(DEMO_START)
                search(undefined, { from: DEMO_START })
              }}
              folded={folded}
              onUnfold={() => setFolded(false)}
              goal={goal}
              onGoal={chooseGoal}
              destination={destination}
              placingDest={placingDest}
              onStopPlacing={() => setPlacingDest(false)}
              onReturnTrip={journey && destination && !result?.meta?.roundtrip ? returnTrip : null}
              tripKind={tripKind}
              onTripKind={chooseTripKind}
              freshImport={freshImport !== null && freshImport === selected?.id}
              onScrub={setScrub}
              // Un passage ou une consigne touchés : montée, la fiche couvre la
              // carte. Elle redescend, puis la carte vient au carrefour.
              onShowStep={([lon, lat]) => {
                setScrub([lon, lat])
                setRaised(false)
                setTimeout(() => here.look({ lat, lon }), raised ? 300 : 0)
              }}
              onOpenDetail={() => setSheet('full')}
              stops={stops}
              poiPrefs={poiPrefs}
            />
          )}
        </div>

        {!running && !shownRun && !(browsing && result.routes.length > 0) && !tuning && !(onMapTab && busy === 'search') && (
          <TabBar
            tab={tab}
            sportIcon={sport?.icon}
            onChange={(key) => {
              // La sortie qu'on relit et le bilan qu'on vient de terminer
              // prennent le panneau entier : sans les refermer, les onglets
              // changeaient bien d'onglet derrière, mais rien ne bougeait à
              // l'écran. On croyait trois boutons morts.
              setViewing(null)
              run.closeSummary()
              // Toucher « Mon compte » ramène à son sommaire, d'où qu'on vienne.
              setAccountPage(null)
              setRoutesView(null)
              // Retoucher l'onglet où l'on est remonte en haut, comme partout sur
              // iOS : au fond d'une longue liste de sorties, c'est le geste qu'on
              // tente, et il ne faisait rien.
              if (key === tab) {
                const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
                shellRef.current?.querySelector('.side__body')?.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' })
              }
              setTab(key)
              if (key === 'explore') {
                setSheet('peek')
                setFolded(false)
              }
            }}
          />
        )}
      </aside>

      {over === 'old' && (
        <OldRuns
          history={history}
          onClose={() => setOver(null)}
          onAdd={(runs) => {
            library.addRuns(runs)
            setOver(null)
            setAccountPage(null)
            setRoutesView('history')
            setTab('routes')
            shellRef.current?.querySelector('.side__body')?.scrollTo({ top: 0 })
          }}
        />
      )}
      {report && (
        <MonthReport
          history={history}
          month={report}
          onOpenRun={(r) => {
            setReport(null)
            openRun(r)
          }}
          onClose={() => setReport(null)}
        />
      )}
      {over === 'progress' && (
        <Suspense fallback={null}>
          <Progress
            history={history}
            goalKm={params.weekly_km}
            weightKg={params.weight_kg}
            onOpenRun={(r) => {
              setOver(null)
              openRun(r)
            }}
            onClose={() => setOver(null)}
          />
        </Suspense>
      )}
      {over === 'space' && (
        <FreeSpace history={history} saved={saved} onForget={library.forgetRuns} onStrip={library.keepFigures} onClose={() => setOver(null)} />
      )}

      {filtersOpen && (
        <FiltersSheet
          value={params}
          learned={learned}
          history={history}
          journey={journey}
          origin={start ? askedOf(start) : null}
          zones={zones.filter((z) => z.on !== false).length}
          reports={activeReports().length}
          onTry={tryHere}
          onSide={(draft) => {
            // Ce qu'on venait de régler ne se perd pas en allant sur la carte.
            changeParams(draft)
            setFiltersOpen(false)
            setSheet('peek')
            setSiding(true)
          }}
          onZones={() => openAccount('zones')}
          onReports={() => openAccount('reports')}
          onKeep={setKeeping}
          onApply={search}
          onClose={() => setFiltersOpen(false)}
        />
      )}
      {tuned && (
        <MiloSheet
          workout={tuned}
          easy={secondsPerKm(params)}
          kept={workouts.kept}
          onKeep={(w) => keepWorkouts({ ...workouts, kept: toggleKept(workouts.kept, w) })}
          onFind={findWorkout}
          onClose={() => {
            setTuned(null)
            // Rouverte depuis « Pas de chemin ici », elle rend l'accueil, pas l'impasse.
            if (error) found.forget()
          }}
        />
      )}
      {naming && (
        <PlaceSheet suggestion={(naming === true ? startLabel : naming.label) || ''} onSave={keepPlace} onClose={() => setNaming(false)} />
      )}
      {keeping && (
        <PlaceSheet
          title={t('Garder cette recherche')}
          hint={t('Elle attendra dans la recherche, en haut de l’écran.')}
          placeholder={t('Le midi, Dimanche…')}
          onSave={(name) => {
            keepSearch(name, keeping)
            setSearches(savedSearches())
            setKeeping(null)
          }}
          onClose={() => setKeeping(null)}
        />
      )}
      {finding && (
        <SearchBar
          near={geo.position ? { lat: geo.position[1], lon: geo.position[0] } : start && start !== PARIS ? start : null}
          label={finding === 'to' ? t('Chercher une arrivée') : finding === 'stop' ? t('Chercher une étape') : undefined}
          hint={finding === 'to' ? t('Touche un lieu pour y aller') : finding === 'stop' ? t('Touche un lieu pour y passer') : t('Touche un lieu pour en partir')}
          places={places}
          // « Ma position » n'a de sens que pour un départ : l'arrivée d'un
          // trajet n'est jamais là où l'on est.
          onHere={
            finding === 'start'
              ? () => {
                  setFinding(null)
                  here.startFromHere()
                }
              : null
          }
          onMap={() => {
            setFinding(null)
            if (finding === 'start') setPlacing(true)
            else if (finding === 'to') setPlacingDest(true)
          }}
          onPick={(p) => {
            setFinding(null)
            if (finding === 'to') pickDestination(p, p.label)
            else if (finding === 'stop') addStage({ lat: p.lat, lon: p.lon, label: p.label })
            else startFrom(p)
          }}
          // Un lieu trouvé peut aussi devenir l'arrivée, sans revenir sur ses pas.
          other={finding === 'start' ? { icon: 'flag', label: 'Y aller', aria: 'Arriver à {name}', plus: true } : null}
          onPickOther={(p) => {
            if (!requirePlus('journey')) return
            setFinding(null)
            if (!journey) chooseGoal('journey')
            pickDestination(p, p.label)
          }}
          onAsk={finding === 'start' ? askPhrase : null}
          sport={params.sport}
          onKeep={(read) => setKeeping({ ...params, ...patchOf(read, params) })}
          searches={finding === 'start' ? searches : []}
          onSearch={(kept) => {
            setFinding(null)
            if (goal !== 'loop') chooseGoal('loop')
            search({ ...params, ...kept.params }, { trip: false })
          }}
          onForgetSearch={(id) => {
            forgetSearch(id)
            setSearches(savedSearches())
          }}
          onClose={() => setFinding(null)}
        />
      )}
      {stylesOpen && (
        <MapStyleSheet
          value={mapStyle}
          cycleways={cycleways}
          onSave={(key, cycles) => {
            pickMap(key, cycles)
            setStylesOpen(false)
          }}
          onClose={() => setStylesOpen(false)}
        />
      )}
      <Paywall />
      <Launch />
      <Welcome
        geo={geo.status}
        onLocate={here.startFromHere}
        onDone={(how) => {
          setWelcomed(true)
          if (how === 'here') return
          // La position ne se demandera plus d'elle-même : on a choisi autrement.
          save({ locate: false })
          setGeoNoticeOpen(false)
          if (how === 'address') return setFinding('start')
          setFolded(true)
          setPlacing(true)
        }}
        sport={params.sport}
        onSport={(sport) => {
          const next = { ...params, sport }
          setParams(next)
          save({ params: next })
        }}
        pace={params.pace_sec_per_km}
        onPace={(pace_sec_per_km) => {
          const next = { ...params, pace_sec_per_km, pace_auto: true }
          setParams(next)
          save({ params: next })
        }}
      />
      <Tour ready={guiding} onDone={() => setTouring(false)} />
    </div>
  )
}
