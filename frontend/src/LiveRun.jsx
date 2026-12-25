import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ElevationSheet from './ElevationSheet.jsx'
import RunBanner from './RunBanner.jsx'
import { ReportButton, ReportSheet, RouteLine, RunControls, RunStats } from './RunPanel.jsx'
import { KINDS } from './pois'
import useLiveActivity from './useLiveActivity'
import { endsElsewhere, haversine } from './format'
import { bearing, buildTrack, END_M, headingAt, locate, nextInstruction, pastFinish, pointAt, runsBack, skippedAhead, strayWatcher, wrongWay } from './routeTracker'
import { finishedState, lockScreenState, refreshEvery } from './lockScreen'
import { logEvent, logPhone, logSample } from './runLog'
import { actAt, announcement, chains, distanceWords, followingStep, previewAt, rerouteSpeech, rightAfter, speedOr, thenLabel } from './guidance'
import { forgottenPause, motionTracker } from './autoPause'
import { arrivalWatcher, asksEnd, stoppedAt } from './arrival'
import { lineBetween, streetLine } from './stretches'
import { REPORT_KINDS, activeReports, addReport, fieldNotes, removeReport } from './reports'
import { roadAhead, roadsOf } from './roadAhead'
import { lightSegments, load } from './storage'
import * as voice from './voice'
import { isNative } from './platform'
import { simulatePosition, watchPosition } from './position'
import { detourOnDevice } from './engine/client'
import { spliceRoute } from './detour'
import { homeRoute, workoutRun } from './workoutRun'
import Frieze from './Frieze.jsx'
import { keptIndices, simplify, trailRecorder } from './trail'
import { clearRun, saveRun } from './runState'
import { MILE_M, units } from './units'
import { arrivalSpeech, capitalize, lapAt, milestoneParts, milestoneSpeech, plannedPerKm, roundedDistance, spokenDuration, spokenSpeed } from './runFormat'
import { stepWords } from './stepText'

import { t, tn, dec } from './i18n'
/** Une vibration de l'iPhone — rien dans l'aperçu de développement. */
const haptic = (kind) => {
  if (isNative()) import('./native').then((n) => n[kind]())
}

// Distance à laquelle on prévient d'une traversée à venir.
// Le débit supposé de la voix pour savoir quand une annonce est finie : un peu
// bas, pour la redire plutôt que la perdre si on se trompe.
const SPOKEN_CHARS_PER_S = 12
const CROSSING_ALERT_M = 120
// Ce qu'il faut avoir couru depuis l'alerte pour qu'une même traversée se
// signale de nouveau. Plus que les 240 m d'un passage — 120 m pour y arriver,
// autant pour s'en éloigner, où un recalcul ne doit pas la redire —, moins
// qu'un tour, qui fait au moins 1 500 m (`MIN_LAP_M` du moteur).
const CROSSING_REARM_M = 500
// Deux routes annoncées à moins que ça l'une de l'autre sont la même.
const SAME_ROAD_M = 60
// Au-delà, la voix prévient sans savoir si un autre chemin existe.
const ROAD_WAIT_MS = 4000
// Une consigne et une traversée à moins que ça l'une de l'autre sont le même carrefour.
const SAME_PLACE_M = 30

// En dessous de cette précision GPS, le point est trop douteux pour compter.
const ACCURACY_LIMIT_M = 35
// Les tranches de précision comptées pour le rapport de sortie : < 5, < 10, < 20, < 50 m, et au-delà.
const ACCURACY_BUCKETS_M = [5, 10, 20, 50, Infinity]

// Les deux temps du guidage — l'annonce, puis « maintenant » — se règlent sur
// la vitesse du moment : voir `guidance.js`.

// La vitesse se lit sur les dernières secondes de course : assez pour lisser le
// tremblement du GPS, assez peu pour suivre une accélération en descente.
const SPEED_WINDOW_MS = 15_000
const SPEED_MIN_MS = 4_000
// En pause, l'allure d'une marche.
const WALKING_SPEED = 1.3

// Le recul sur le tracé à partir duquel on parle de demi-tour : bien au-delà
// du tremblement d'un GPS à l'arrêt, bien en deçà de ce qu'on remonte avant de
// chercher un autre chemin.
const TURN_BACK_M = 50
// Et il se lit sur les relevés qui tombent sur la voie. À quarante mètres de
// côté — au retour d'une fontaine, on est encore « sur le parcours » —, la
// projection glisse jusqu'au point du tracé le plus proche, soixante mètres plus
// loin parfois : revenu à l'endroit qu'on avait quitté, on « reculait », et la
// voix disait « Tu reviens sur tes pas » à qui n'avait fait qu'un écart.
const ON_LINE_M = 25

// Nombre de relevés consécutifs hors du tracé avant d'alerter. Un seul point
// aberrant est banal en ville, entre deux immeubles ; trois de suite, non.
const OFF_ROUTE_FIXES = 3

// Hors du tracé, le temps de le retrouver seul avant qu'un nouveau chemin soit
// proposé : un détour pour éviter des travaux, une fontaine, un pont qu'on
// voulait voir ne réclament pas d'itinéraire. Et s'il n'y en a pas, on
// réessaie un peu plus tard — on aura bougé.
//
// Vingt secondes d'abord : à pied, cinquante mètres de plus dans la mauvaise rue,
// et l'on touchait « Recalculer » avant (sortie du 19 décembre 2026).
const REROUTE_AFTER_MS = 10_000
const REROUTE_RETRY_MS = 30_000
// Écarté d'un itinéraire qu'on vient de recevoir : on a choisi une autre rue. Le
// suivant part aussitôt, sans redire « Tu t'es écarté du parcours ».
const REROUTE_AGAIN_MS = 90_000

// Plus près du départ, « Rentrer » n'a rien à calculer : on le voit. C'est
// aussi la distance où l'arrivée s'arme (`arrival.js`) — plus près, elle ne
// se déclencherait jamais sur le chemin du retour.
const HOME_NEAR_M = 70

// Hors du tracé, le cap se lit sur le déplacement — à condition qu'il soit assez
// long pour dépasser l'imprécision du GPS, sinon la carte tourne sur du bruit.
const MOVE_FOR_HEADING_M = 8

// Un saut entre deux relevés est un artefact du GPS, pas un déplacement —
// **sauf si le temps écoulé l'explique**. Au sortir d'un tunnel, d'un passage
// sous voie, d'une minute sans signal dans une rue étroite, le relevé suivant
// tombe deux ou trois cents mètres plus loin : ces mètres-là ont été courus, et
// les jeter faussait toute la distance. La vitesse retenue est celle qu'on ne
// dépasse pas — un sprint à pied, une descente à vélo : au-delà, c'est bien un
// artefact.
//
// Le saut toléré valait d'abord cent mètres quel que soit le temps : un reflet
// sur une façade, donné pour précis, ajoutait ainsi soixante à cent mètres en
// une seconde, et autant au retour. Rejoué sur une boucle de Beaune avec un
// reflet toutes les minutes et demie, la voix disait « Premier kilomètre » à
// sept cents mètres (`LiveRun.voice.test.jsx`). Il ne reste, en plus de la
// course, que le tremblement du GPS.
const JUMP_SLACK_M = 10
const TOP_SPEED_MS = { run: 7, bike: 22 }

// La distance se mesure en ligne droite depuis un point d'appui, qui n'avance
// que tous les dix mètres. Additionner les relevés un à un, un par seconde,
// comptait aussi le tremblement de côté du GPS : sur les lignes droites de la
// sortie du 13 décembre 2026, 3 à 4 % de trop, soit 435 m de plus que le tracé
// au bout de 14 km, et des kilomètres annoncés trop tôt et trop rapides.
const DISTANCE_STEP_M = 10

// Ce que le GPS peut faire bouger, en plus de ce qu'on a couru, entre deux
// relevés : son tremblement, et la projection qui hésite entre les deux rues
// d'un carrefour. Voir `locate`.
const FIX_SLACK_M = 20

// Le premier relevé de la sortie, à cette distance au plus du départ du tracé,
// est la porte : on y arrive aussi — voir `watchArrival`.
const DOOR_NEAR_M = 60
const DOOR_ACCURACY_M = 20

// Sans relevé utilisable depuis ce temps-là, on le dit : le guidage est figé,
// et rien à l'écran ni à l'oreille ne l'expliquait.
const GPS_LOST_MS = 25_000
// Mais une coupure d'une minute cache un virage une fois sur deux. Dès cinq
// secondes sans relevé, l'app suppose qu'on continue le parcours à l'allure de la
// dernière minute, et dit « environ ». Rejoué sur une sortie de quinze kilomètres :
// 5 m d'erreur une fois sur deux après 90 s, 18 m neuf fois sur dix. Au-delà, elle
// grandit trop vite, et l'app se tait.
const GUESS_AFTER_MS = 5000
const GUESS_FOR_MS = 90_000
const GUESS_SPEED_MS = 60_000
const GUESS_MIN_SPEED = 1
// L'arrivée ne se devine pas : il faut y être.
const GUESS_END_M = 40

// Le virage qu'on vient de rater : à moins de quarante mètres sur le tracé de là
// où l'on s'en éloigne, et tant qu'il reste à portée d'un demi-tour.
const MISSED_TURN_M = 40
const MISSED_SHOWN_M = 90
// Sur le tracé à ce point, le repère glisse le long de la rue au lieu de trembler
// d'un trottoir à l'autre.
const SNAP_M = 20
// « C'est reparti, tes 60 m comptent » : le temps de le lire.
const BACK_SHOWN_MS = 6000

// « Mi-parcours » et « Il reste mille mètres » : une fois chacun, et seulement
// au passage — pas à la reprise d'une sortie qui les a déjà dépassés.
const LAST_KM_M = 1000
const MILESTONE_SLACK_M = 150
const HALF_MIN_M = 2000
const LAST_KM_MIN_M = 3000

// Un point d'eau s'annonce à cette distance : assez tôt pour
// ralentir et regarder, assez tard pour qu'on s'en souvienne en y arrivant.
const STOP_ALERT_M = 120
const STOP_EVERY_M = 1000

// Les bornes annoncées : chaque kilomètre à pied ; à vélo, où il en passe un
// toutes les deux minutes, tous les cinq.
const SPLIT_EVERY_KM = { run: 1, bike: 5 }

// Le cumul du baromètre est relu toutes les cinq secondes : le dernier mètre
// monté avant « Terminer » n'est pas une affaire. Et il ne fait foi qu'après
// une demi-minute de relevés — un par seconde environ.
const BARO_READ_MS = 5000
// La batterie se relève chaque minute : assez pour une courbe, trop peu pour la vider.
const PHONE_READ_MS = 60_000
const BARO_MIN_SAMPLES = 30

// Course libre : repassé à ce point de son départ, au moins un kilomètre plus
// tard, on propose d'y finir. Repartir à plus de cent cinquante mètres retire
// la proposition, qui revient au kilomètre suivant.
const FREE_HOME_NEAR_M = 40
const FREE_HOME_MIN_M = 1000
const FREE_HOME_LEAVE_M = 150

// « Tu as fini ? » : au bout du parcours, une minute sans réponse vaut oui — le chrono
// est arrêté, et l'écran de fin propose de reprendre. Un non tient cent mètres.
const ASK_WAIT_MS = 60_000
const ASK_AGAIN_M = 100

// Le temps du dernier kilomètre reste à l'écran le temps d'y jeter un œil.
const SPLIT_SHOWN_MS = 8000
// « Noté, Annuler » : le temps de lire et de se raviser.
const NOTED_MS = 6000
// Le prochain point d'eau s'écrit sous la consigne à partir d'ici ; plus loin,
// il est un point bleu sur la ligne du parcours.
const STOP_SHOWN_M = 500

const NOT_A_TURN = new Set(['finish', 'straight', 'lap', 'start'])

/** Le virage le plus proche de cette avancée, s'il est à portée ; `null` sinon. */
const turnNear = (instructions, along) =>
  instructions
    .filter((s) => !NOT_A_TURN.has(s.turn) && Math.abs(s.dist_m - along) <= MISSED_TURN_M)
    .sort((a, b) => Math.abs(a.dist_m - along) - Math.abs(b.dist_m - along))[0] ?? null

const spanOf = (p) => [p.from_m, p.from_m + p.length_m]
const guideOf = (route) => ({ route, track: buildTrack(route?.geometry) })

/**
 * Suivi de la sortie : chrono, distance, allure, guidage, alertes.
 *
 * Fonctionne avec ou sans itinéraire. Sans (`route` à null), c'est une course
 * libre : on enregistre, on ne guide pas.
 *
 * La consigne à venir se lit **en haut de l'écran**, sur la carte, en grand —
 * c'est elle qu'on cherche des yeux en courant. Le panneau du bas garde les
 * chiffres et les commandes. `stage` est la zone de la carte, où ce bandeau
 * est rendu.
 *
 * `request` est la demande qui a produit le parcours : c'est avec elle qu'un
 * chemin de retour se calcule quand on s'est écarté.
 */
// `resuming` et non `resume` : une fonction interne porte déjà ce nom, et en
// JavaScript une déclaration de fonction écrase le paramètre de même nom — la
// sortie reprise repartait alors de zéro, sans une erreur.
export default function LiveRun({ route: planned, request: asked, wayBack = null, sport, resuming, stage, speaking, stops = [], demo = false, onPosition, onGuide, onReroute, onStop }) {
  const [state, setState] = useState({ distance: 0, elapsed: 0, points: 0 })
  const [error, setError] = useState(null)
  const [alert, setAlert] = useState(null)
  const alertTimer = useRef(null)
  const [progress, setProgress] = useState(null)
  const [current, setCurrent] = useState(null)
  const [offRoute, setOffRoute] = useState(false)
  // Le virage qu'on vient de rater, tant qu'il est juste derrière.
  const [missed, setMissed] = useState(null)
  // Le GPS se tait : l'avancée est supposée — voir `guessAhead`.
  const [guessed, setGuessed] = useState(false)
  // Les mètres rendus par une pause oubliée, le temps de les lire.
  const [backRunning, setBackRunning] = useState(null)
  const backTimer = useRef(null)
  // null en course ; 'auto' arrêté à un feu ; 'manual' mis en pause au bouton ;
  // 'end' et 'home', arrêté chez soi : « Tu as fini ? » — voir `stoppedAt`.
  const [paused, setPaused] = useState(null)
  // Le volet ouvert à la place des chiffres : 'report', 'profile', ou `null`.
  const [sheet, setSheet] = useState(null)
  // Le signalement qu'on vient de faire, tant qu'on peut l'annuler d'un doigt.
  const [noted, setNoted] = useState(null)
  const notedTimer = useRef(null)
  // Où l'on était en touchant « Signaler », et la rue qu'on suivait.
  const spot = useRef({ point: null, line: null, name: null })
  // Les rues corrigées avant de partir : celle qu'on vient de signaler, on y court,
  // elle est pour la prochaine fois.
  const known = useRef(null)
  if (known.current === null) known.current = fieldNotes().streets
  // Course libre revenue à son départ — voir `watchHome`.
  const [backHome, setBackHome] = useState(false)
  // Le dernier kilomètre bouclé, montré quelques secondes : la voix le dit, mais
  // musique forte ou voix coupée, l'écran doit le dire aussi.
  const [splitShown, setSplitShown] = useState(null)
  const splitTimer = useRef(null)
  // Les annonces « à redire » pas encore finies, avec l'heure où elles le
  // seront. Une consigne de guidage vide la file de la voix : celles qu'elle
  // coupe sont redites derrière elle (`talk`, option `keep`).
  const pending = useRef([])
  const origin = useRef(resuming?.trail?.[0] ?? null)
  const homeAt = useRef(null)
  const homeShown = useRef(false)

  // Le tracé suivi : le parcours choisi, puis, après un recalcul, le raccord et
  // la fin de la boucle. Tenu aussi en référence : les relevés GPS arrivent
  // dans un rappel créé une fois pour toutes, qui doit lire le tracé du moment.
  // La séance, si c'en est une : elle dit quand changer et quand se retourner. Reprise
  // sur le chemin du retour, le tracé n'est plus que ce retour.
  const drill = useRef(undefined)
  // Reparti d'une arrivée, la séance est faite.
  if (drill.current === undefined) drill.current = resuming?.over && !resuming.drill ? null : workoutRun(planned, resuming?.drill)
  const drilling = () => drill.current?.phase === 'work'
  const opening = () => guideOf(drill.current?.phase === 'home' ? homeRoute(planned, drill.current.homeAlong) : planned)
  const [guide, setGuide] = useState(opening)
  const guideRef = useRef(guide)
  // `true` pendant un recalcul ; `'home'` quand il cherche le chemin du départ.
  const [rerouting, setRerouting] = useState(false)
  const [rerouteDue, setRerouteDue] = useState(null)
  // Ce que « Rentrer au départ » a à dire sans rien changer : déjà là, ou pas de chemin.
  const [homeNote, setHomeNote] = useState(null)
  const detouring = useRef(false)
  // La route passante annoncée — `ready` : un chemin plus calme existe —, celles
  // déjà dites, et ce que le dernier contournement a changé à la distance.
  const road = useRef(null)
  const [roadShown, setRoadShown] = useState(null)
  const saidRoads = useRef([])
  const [avoided, setAvoided] = useState(null)
  // Le chemin du retour qu'on vient de trouver : sa note et sa longueur, le temps de les lire.
  const [homeward, setHomeward] = useState(null)
  const homewardTimer = useRef(null)
  const avoidedTimer = useRef(null)
  // Le plus loin atteint sur le tracé, et le demi-tour quand on revient sur ses
  // pas : voir `watchTurnBack`.
  const farthest = useRef(0)
  const turnedBack = useRef(null)
  const [turnBack, setTurnBack] = useState(null)
  const dueAt = useRef(null)
  const lastOnAlong = useRef(0)
  // Le dernier point sur le tracé : d'où l'on est parti quand on s'en écarte —
  // voir `wrongWay`.
  const lastOnPoint = useRef(null)

  // Le point d'appui de la distance, et ce qu'on avait couru en y passant
  // (`DISTANCE_STEP_M`) ; `seen`, le relevé d'avant, sert à voir les sauts.
  const last = useRef(null)
  const base = useRef(0)
  const seen = useRef(null)
  // L'heure du relevé `last` : c'est elle qui dit si un saut est plausible.
  const lastAt = useRef(null)
  const here = useRef(null)
  const startedAt = useRef(Date.now())
  // La distance est tenue dans une référence en plus de l'état : `setState`
  // est différé, et les annonces kilométriques ont besoin de la valeur au
  // moment même du relevé, pas au rendu suivant.
  const covered = useRef(0)
  const announced = useRef(new Set())
  const previewed = useRef(new Set())
  const acted = useRef(new Set())
  // Les virages déjà envoyés à la montre — voir `tellWatch`.
  const onWatch = useRef(new Set())
  // Les manœuvres déjà dites « tout de suite » dans la phrase d'une autre.
  const toldSoon = useRef(new Set())
  // Les traversées signalées, avec la distance courue à ce moment — voir `warnCrossing`.
  const warned = useRef(new Map())
  const fix = useRef(null)
  // Le dernier relevé, et l'ancre — le dernier qui tombait sur le tracé en y
  // avançant —, chacun avec son heure : voir `followRoute`.
  const lastFix = useRef(null)
  const lastOn = useRef(null)
  // Avant le premier relevé, où chercher sur le tracé : à son début — voir
  // `followRoute`. Une sortie reprise après une coupure, elle, est n'importe où.
  const fromStart = useRef(!resuming)
  const strayCount = useRef(0)
  // S'éloigner du tracé, vu avant d'en être à quarante-cinq mètres. `astray` : dit,
  // et pas encore revenu.
  const stray = useRef(null)
  if (!stray.current) stray.current = strayWatcher()
  const astray = useRef(false)
  const missedStep = useRef(null)
  const missedNear = useRef(false)
  const guess = useRef(null)
  // « Pas de chemin de retour » déjà dit pour cet écart — voir `detour`.
  const saidNoPath = useRef(false)
  // Le dernier itinéraire recalculé : quand, et s'il demandait un demi-tour.
  const proposed = useRef(null)
  const lastSplit = useRef(0)
  const heading = useRef(null)
  // Le dernier cap du GPS en mouvement, pour le recalcul — voir `detour`.
  const lastCourse = useRef(null)
  const moved = useRef(null)
  // L'écran de verrouillage — voir `useLiveActivity.js` — et la consigne qu'il montre.
  const lockScreen = useLiveActivity(planned, {
    build: () => lockState(route ? nextInstruction(route.instructions || [], 0, new Set()) : null, resuming ? undefined : 0),
    onPause: (wanted) => wanted !== Boolean(pausedKind.current) && togglePause(),
  })
  const refreshLock = lockScreen.refresh
  const upcomingStep = useRef(null)
  // Les arrêts le long du tracé — lus dans le rappel des positions, créé une
  // fois pour toutes — et ceux déjà annoncés.
  const stopsRef = useRef(stops)
  stopsRef.current = stops
  const saidStops = useRef(new Set())
  const lastStopSaid = useRef({})
  // Les pauses : leur genre, depuis quand, et le temps déjà passé à l'arrêt.
  // Tenues en références : le relevé GPS qui les déclenche doit lire la valeur
  // du moment, pas celle du dernier rendu.
  const pausedKind = useRef(null)
  const pausedAt = useRef(null)
  const pausedMs = useRef(0)
  const resumedAt = useRef(Date.now())
  const idle = useRef(null)
  const motion = useRef(null)
  if (!motion.current) motion.current = motionTracker()
  // L'approche de l'arrivée — voir `arrival.js`. Tenue en référence pour la
  // même raison que le reste : elle est lue dans le rappel des positions.
  const arrival = useRef(null)
  if (!arrival.current) arrival.current = arrivalWatcher()
  const finishing = useRef(false)
  // La distance courue quand on a répondu non à « Tu as fini ? ».
  const saidNo = useRef(-Infinity)
  // Là où la sortie a vraiment commencé, si c'est près du départ du tracé.
  const door = useRef(resuming ? null : undefined)
  // L'heure du dernier relevé utilisable, et le signal donné pour perdu.
  const lastGoodAt = useRef(null)
  const gpsLost = useRef(false)
  const [lostSignal, setLostSignal] = useState(false)
  const milestones = useRef(new Set())
  // La précision du dernier relevé : l'arrivée s'y règle (`arrival.js`).
  const accuracyNow = useRef(null)
  // Le temps de chaque kilomètre, relevé au passage. Sans lui, une sortie
  // relue plus tard n'a qu'une allure moyenne — voir `RunDetail.jsx`.
  const splits = useRef([])
  // Le chrono au dernier passage de borne : c'est lui qui donne le temps du
  // kilomètre suivant. Une somme des tours ne conviendrait pas — une sortie
  // reprise après une coupure n'a plus les tours d'avant, et le premier
  // kilomètre d'après aurait hérité de toute la durée écoulée.
  const splitAt = useRef(0)
  // En miles, la voix compte ses bornes à part : les temps gardés restent au
  // kilomètre (`splits`), l'historique et ses comparaisons en dépendent.
  const lastMile = useRef(0)
  const mileAt = useRef(0)
  // Le dernier rappel du temps couru (`timeEvery`), en nombre de périodes.
  // `null` jusqu'au premier tic : une sortie reprise ne redit pas d'un coup
  // le temps déjà couru.
  const lastTimeSaid = useRef(null)
  // Ce que la voix a dit, phrase par phrase — voir `talk`.
  const journal = useRef(resuming?.spoken ?? [])
  // Ce que la voix ne dit pas, pour le rapport de sortie (`runReport.js`) : la
  // précision des relevés GPS, ceux qu'on a écartés, et chaque recalcul.
  const diag = useRef(resuming?.diag ?? { fixes: 0, rejected: 0, accuracy: [0, 0, 0, 0, 0], detours: [] })
  // La distance des dernières secondes, relevé par relevé : l'arrêt n'est sûr
  // qu'au bout de huit secondes, et le tremblement du GPS pendant ce temps —
  // une dizaine de mètres mesurés — doit être retiré, pas compté.
  const trail = useRef([])
  const autoPause = useRef(load().autoPause !== false)
  // Les cases choisies dans « Pendant la sortie », lues une fois au départ.
  const [tiles] = useState(() => load().liveTiles ?? null)
  // Réglés dans « Mon compte › Automatique », lus au départ. Le recalcul coupé, on
  // garde le bouton « Recalculer » ; l'arrêt coupé, l'arrivée propose de terminer.
  const autoReroute = useRef(load().autoReroute !== false)
  const autoFinish = useRef(load().autoFinish !== false)
  const arrivedShown = useRef(false)
  // L'arrivée est derrière — atteinte (`'arrived'`) ou dépassée (`'passed'`) — et
  // la sortie continue : on n'est plus « écarté » de rien — voir `pastEnd`.
  const [over, setOver] = useState(resuming?.over ?? null)
  const overRef = useRef(over)
  // Les réglages de la voix, lus au départ : changés en courant, ils valent à la sortie suivante.
  const voicePrefs = useRef(voice.voiceSettings())
  // La trace réellement suivie, et le dénivelé qu'elle a coûté (voir `trail.js`).
  const trace = useRef(null)
  if (!trace.current) {
    trace.current = trailRecorder(resuming?.trail ?? [], resuming?.ascent ?? 0, {
      times: resuming?.trailT,
      alts: resuming?.trailAlt,
    })
  }
  // L'heure de chaque point de la trace se compte depuis ce départ, à l'horloge
  // et non au chrono : une pause y laisse son trou, là où elle a eu lieu. Une
  // sortie reprise repart de l'heure de son dernier point — le temps passé
  // l'app fermée, ou devant le bilan, n'est pas de la sortie.
  const wallStart = useRef(0)
  if (!wallStart.current) {
    wallStart.current = Date.now() - (resuming?.trailT?.at(-1) ?? resuming?.elapsed ?? 0) * 1000
  }
  // Ce qu'une reprise ne doit pas perdre : le temps déjà passé à l'arrêt, et
  // qu'un chemin a été recalculé. Repartis de zéro, ils faussaient le bilan et
  // l'heure de départ du GPX.
  const pausedBefore = useRef(resuming?.pausedS ?? 0)
  const reroutedBefore = useRef(Boolean(resuming?.rerouted))
  // Ce qui cale le baromètre, qui ne donne que des écarts, sur une altitude.
  const baroAnchor = useRef(null)
  // Le dénivelé au baromètre — voir `measuredAscent`. `base` : celui d'avant une
  // reprise ; `reading` : le dernier cumul rendu par le module natif.
  const baro = useRef({ base: resuming?.ascent ?? 0, down: resuming?.descent ?? 0, reading: null })
  // Une sortie reprise après une coupure repart de ses propres chiffres.
  const resumed = useRef(false)
  if (!resumed.current) {
    resumed.current = true
    if (resuming) {
      covered.current = resuming.covered ?? 0
      pausedMs.current = 0
      startedAt.current = Date.now() - (resuming.elapsed ?? 0) * 1000
      lastSplit.current = Math.floor(covered.current / 1000)
      splits.current = resuming.splits ?? []
      // Le kilomètre entamé garde ses premières minutes : compté depuis la reprise, il
      // passait pour le plus rapide de la sortie.
      const counted = splits.current.length === lastSplit.current
      splitAt.current = counted ? splits.current.reduce((sum, s) => sum + s.seconds, 0) : (resuming.elapsed ?? 0)
      lastMile.current = Math.floor(covered.current / MILE_M)
      mileAt.current = resuming.mileAt ?? resuming.elapsed ?? 0
    }
  }
  // La sortie est écrite sur le disque de loin en loin : fermée par iOS ou par
  // une batterie vide, elle se retrouve au lancement suivant.
  const savedAt = useRef(0)

  // Le chemin du retour d'une course libre, et la demande qui l'a trouvé — voir `goHome`.
  const [back, setBack] = useState(null)
  const route = planned ?? back?.route ?? null
  const request = asked ?? back?.request ?? null
  const plannedM = route?.distance_m || 0
  const canDetour = Boolean(route && request && route.geometry?.length > 1)
  const laps = route?.laps || 1

  useEffect(() => {
    voice.setEnabled(speaking)
  }, [speaking])

  useEffect(
    () => () => {
      clearTimeout(alertTimer.current)
      clearTimeout(splitTimer.current)
      clearTimeout(notedTimer.current)
      clearTimeout(avoidedTimer.current)
      clearTimeout(homewardTimer.current)
    },
    [],
  )

  // Un autre parcours — ce qui n'arrive qu'au démarrage : on repart de lui.
  useEffect(() => {
    const g = opening()
    guideRef.current = g
    setGuide(g)
  }, [planned])

  // Le baromètre mesure pendant toute la sortie ; on relit son cumul de loin
  // en loin. Le cumul vit côté natif : rien n'est perdu entre deux lectures.
  useEffect(() => {
    if (!isNative()) return undefined
    const native = import('./native')
    native.then((n) => n.startAltimeter())
    const poll = setInterval(() => {
      native
        .then((n) => n.readAltimeter())
        .then((reading) => {
          if (reading) baro.current.reading = reading
        })
    }, BARO_READ_MS)
    // La batterie et l'état du téléphone, pour le rapport (`runLog.js`).
    const readPhone = () =>
      native
        .then((n) => n.phoneStatus())
        .then((status) => logPhone(diag.current, status, wallSeconds(), !document.hidden))
        .catch(() => {})
    readPhone()
    const phonePoll = setInterval(readPhone, PHONE_READ_MS)
    return () => {
      clearInterval(poll)
      clearInterval(phonePoll)
      native.then((n) => n.stopAltimeter())
    }
  }, [])

  // Garder l'écran allumé pendant la sortie, sauf si on a choisi la veille
  // normale dans « Mon compte » (téléphone au brassard, batterie à garder).
  useEffect(() => {
    if (!isNative() || load().keepScreenOn === false) return undefined
    const native = import('./native')
    native.then((n) => n.keepScreenOn())
    return () => {
      native.then((n) => n.allowScreenOff())
    }
  }, [])

  // Le GPS et l'horloge appellent toujours le dernier rendu : en course libre,
  // « Rentrer » donne un parcours à une sortie qui n'en avait pas, sans relancer le suivi.
  const latest = useRef(null)
  latest.current = { wake: onWake, tick: onTick, fix: onFix }

  useEffect(() => {
    // Écran éteint, la carte et le panneau ne se redessinent pas : personne ne les
    // voit, et les refaire chaque seconde usait la batterie toute la sortie. La
    // voix, la trace et l'écran verrouillé, eux, continuent.
    mark(resuming ? 'restart' : 'start')
    const wake = () => latest.current.wake()
    document.addEventListener('visibilitychange', wake)
    const tick = setInterval(() => latest.current.tick(), 1000)

    // `background` : le suivi continue écran verrouillé, téléphone dans la poche.
    // En démonstration, la position parcourt la boucle d'elle-même.
    const follow = demo && planned?.geometry ? (onFix) => simulatePosition(planned.geometry, onFix) : watchPosition
    const stopWatching = follow((position) => latest.current.fix(position), (err) => setError(t(err.message)), { background: true })
    return () => {
      document.removeEventListener('visibilitychange', wake)
      clearInterval(tick)
      stopWatching()
      // « Arrivée. Sortie terminée. » se dit jusqu'au bout : la sortie se
      // referme sur sa phrase, et la voix coupée ici se taisait avant le
      // premier mot (`LiveRun.voice.test.jsx`).
      if (!finishing.current) voice.stop()
      onPosition(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planned])

  const showPosition = (point) => {
    if (!document.hidden) onPosition(onLine(point), heading.current)
  }

  function onWake() {
    mark(document.hidden ? 'screen_off' : 'screen_on')
    if (document.hidden) return
    setState((s) => ({ distance: covered.current, elapsed: movingSeconds(), points: s.points || (seen.current ? 1 : 0) }))
    if (here.current) onPosition(onLine(here.current), heading.current)
  }

  function onTick() {
    if (!document.hidden) setState((s) => ({ ...s, elapsed: movingSeconds() }))
    timeTick()
    runDrill()
    keepRun()
    guessAhead()
    settle()
    if (!gpsLost.current && lastGoodAt.current && Date.now() - lastGoodAt.current > GPS_LOST_MS) {
      gpsLost.current = true
      mark('gps_lost')
      setLostSignal(true)
      talk(guess.current ? t('Signal GPS perdu. Je te guide à ton allure.') : t('Signal GPS perdu. Je reprends dès qu’il revient.'), { priority: false, keep: true })
    }
    // Une course libre n'a pas de consigne pour rafraîchir l'écran verrouillé, et
    // un GPS perdu n'envoie plus rien : la seconde s'en charge.
    refreshLockScreen(upcomingStep.current, strayCount.current >= OFF_ROUTE_FIXES ? lastOnAlong.current : (fix.current?.along ?? 0))
  }

  /** Un relevé du GPS. */
  function onFix(position) {
    setError(null)
    const { longitude, latitude, accuracy } = position.coords
    const point = [longitude, latitude]
    here.current = point
    accuracyNow.current = Number.isFinite(accuracy) ? accuracy : null
    diag.current.fixes += 1
    if (Number.isFinite(accuracy)) diag.current.accuracy[ACCURACY_BUCKETS_M.findIndex((b) => accuracy < b)] += 1
    // Le cap du GPS : il dit dans quel sens on suit le tracé — voir `locate`.
    // Lu sur la vitesse, pas sur les positions : un reflet ne le fausse pas.
    // À l'arrêt, il ne vaut rien.
    const { heading: cap, speed: vitesse } = position.coords
    const course = Number.isFinite(cap) && cap >= 0 && vitesse > 1 ? cap : null
    if (course != null) lastCourse.current = course
    logSample(diag.current, {
      t: wallSeconds(),
      m: covered.current,
      accuracy,
      speed: vitesse,
      alt: position.coords.altitude,
      baro: baroAltitude(),
      along: fix.current?.along,
      screenOn: !document.hidden,
      paused: Boolean(pausedKind.current),
    })

    // Un point trop imprécis déplace le repère, mais ne compte pas et ne
    // réoriente pas la carte.
    if (accuracy > ACCURACY_LIMIT_M) {
      diag.current.rejected += 1
      showPosition(point)
      return
    }

    lastGoodAt.current = Date.now()
    if (guess.current) {
      guess.current = null
      setGuessed(false)
    }
    if (gpsLost.current) {
      gpsLost.current = false
      mark('gps_back')
      setLostSignal(false)
      talk(t('Signal GPS retrouvé.'), { priority: false, keep: true })
    }
    if (door.current === undefined) {
      const first = route?.geometry?.[0]
      door.current = first && accuracy <= DOOR_ACCURACY_M && haversine(point, first) <= DOOR_NEAR_M ? point : null
    }

    // La pause automatique. Une pause mise à la main, elle, ne se lève pas
    // pour quelques pas : on peut marcher jusqu'à la fontaine sans que le
    // chrono reparte. Oubliée, elle se lève quand on recourt vraiment.
    // Pendant une séance, souffler sans bouger fait partie du compte : le chrono tourne.
    if (autoPause.current && pausedKind.current !== 'manual' && !(drilling() && !pausedKind.current)) {
      const anchor = motion.current.anchor
      const event = motion.current.push({
        t: position.timestamp ?? Date.now(),
        point,
        speed: position.coords.speed,
      })
      if (event === 'stop') pause(stopKind(point), motion.current.since)
      if (event === 'resume') {
        resume()
        // La distance reprend du point d'arrêt : les mètres faits pour
        // repartir comptent, le tremblement de l'arrêt non.
        last.current = anchor
        base.current = covered.current
      }
    }

    // En pause, rien ne compte — ni la distance ni le chrono. Mais le
    // guidage continue : on repart souvent en marchant, sous le seuil de la
    // pause automatique, et c'est là qu'arrive le carrefour. Figé, le
    // bandeau restait sur « 40 m » et la voix se taisait jusqu'à ce qu'on
    // se remette à courir.
    if (pausedKind.current) {
      if (pausedKind.current === 'manual') {
        const running = idle.current?.push({
          t: position.timestamp ?? Date.now(),
          point,
          speed: position.coords.speed,
          altitude: position.coords.altitude ?? null,
          altitudeAccuracy: position.coords.altitudeAccuracy ?? null,
        })
        if (running) runOn(running)
      }
      setState((s) => (s.points ? s : { ...s, points: 1 }))
      if (route && !drilling()) {
        // Arrêté à la main, on a le droit d'aller remplir sa gourde en face :
        // l'écran suit, mais rien ne se dit ni ne se recalcule. Chez soi non plus.
        const quiet = pausedKind.current !== 'auto'
        followRoute(point, { quiet, at: position.timestamp ?? Date.now(), course })
        if (!quiet) warnCrossing(point)
      }
      settle()
      heading.current = runHeading(point) ?? heading.current
      showPosition(point)
      return
    }

    const at = position.timestamp ?? Date.now()
    if (last.current) {
      const step = haversine(seen.current ?? last.current, point)
      // Voir `JUMP_SLACK_M` : un saut n'est compté que si le temps l'explique.
      const seconds = lastAt.current ? Math.max(0, (at - lastAt.current) / 1000) : 0
      if (step <= seconds * (TOP_SPEED_MS[sport] ?? TOP_SPEED_MS.run) + JUMP_SLACK_M) {
        const from = haversine(last.current, point)
        // Le dernier bout compte tout de suite, sans jamais faire reculer
        // la distance affichée.
        covered.current = Math.max(covered.current, base.current + from)
        if (from >= DISTANCE_STEP_M) {
          base.current += from
          last.current = point
        }
        if (!document.hidden) setState((s) => ({ ...s, distance: covered.current, points: s.points + 1 }))
        announceSplit(covered.current)
      } else {
        last.current = point
        base.current = covered.current
      }
      const now = Date.now()
      trail.current.push({ t: now, covered: covered.current })
      while (trail.current.length && now - trail.current[0].t > GUESS_SPEED_MS) trail.current.shift()
    } else {
      last.current = point
      base.current = covered.current
    }
    seen.current = point
    lastAt.current = at
    trace.current.push(point, position.coords.altitude ?? null, position.coords.altitudeAccuracy ?? null, {
      t: Math.round((Date.now() - wallStart.current) / 1000),
      alt: baroAltitude(),
    })
    if (route) {
      // Pendant la séance, on va et vient : le guidage ordinaire y verrait quelqu'un de perdu.
      if (!drilling()) followRoute(point, { at, course })
      runDrill(point)
      if (!drilling()) warnCrossing(point)
    } else {
      watchHome(point)
    }
    heading.current = runHeading(point) ?? heading.current
    showPosition(point)
  }

  /**
   * Écrit la sortie sur le disque, toutes les dix secondes.
   *
   * Assez souvent pour ne rien perdre d'utile, assez rare pour que l'écriture —
   * qui sérialise aussi l'historique et les favoris — ne se sente pas.
   */
  function keepRun(force = false) {
    const now = Date.now()
    if (!force && now - savedAt.current < 10_000) return
    savedAt.current = now
    saveRun({
      route: planned ? { ...planned, segments: lightSegments(planned) } : null,
      free: !planned,
      sport,
      covered: covered.current,
      elapsed: movingSeconds(now),
      trail: trace.current.points,
      trailT: trace.current.times,
      trailAlt: trace.current.alts,
      splits: splits.current,
      mileAt: mileAt.current,
      spoken: journal.current,
      diag: diag.current,
      pausedS: pausedSeconds(now),
      rerouted: wasRerouted(),
      over: overRef.current,
      drill: drill.current?.save(),
      ...measuredAscent(),
    })
  }

  /** Les secondes depuis le départ, à l'horloge : la même heure que la trace. */
  const wallSeconds = () => Math.round((Date.now() - wallStart.current) / 1000)

  /** Un moment de la sortie, pour le rapport. */
  const mark = (type) => logEvent(diag.current, type, wallSeconds(), covered.current)

  /** Le temps passé à l'arrêt depuis le départ — reprises et pause en cours comprises. */
  function pausedSeconds(now = Date.now()) {
    const current = pausedAt.current ? now - pausedAt.current : 0
    return Math.round(pausedBefore.current + (pausedMs.current + current) / 1000)
  }

  const wasRerouted = () => reroutedBefore.current || Boolean(planned && guideRef.current.route?.rerouted)

  /**
   * L'altitude du moment d'après le baromètre, ou `null` s'il n'a rien dit —
   * le profil garde alors l'altitude lissée du GPS (`trail.js`).
   *
   * Le baromètre ne rend que des cumuls, montée et descente : leur différence
   * est la hauteur gagnée depuis qu'il mesure. Elle est calée une fois sur la
   * dernière altitude connue — celle de la trace reprise, sinon celle du GPS —,
   * pour que le profil ne fasse pas une marche à la reprise.
   */
  function baroAltitude() {
    const reading = baro.current.reading
    if (!reading || !Number.isFinite(reading.ascent) || !Number.isFinite(reading.descent)) return null
    const gained = reading.ascent - reading.descent
    baroAnchor.current ??= (trace.current.alts.at(-1) ?? trace.current.altitude ?? 0) - gained
    return baroAnchor.current + gained
  }

  /**
   * Le dénivelé monté jusqu'ici, et d'où il vient.
   *
   * Le baromètre d'abord : l'altitude du GPS tremble de plusieurs mètres, et le
   * dénivelé qu'on en tirait servait de juge au dénivelé annoncé — un juge plus
   * bruité que l'accusé. Le GPS ne prend le relais que si le baromètre n'a rien
   * dit : iPhone qui refuse l'accès aux mouvements, ou installation d'avant le
   * module.
   */
  function measuredAscent() {
    const reading = baro.current.reading
    if (reading?.samples >= BARO_MIN_SAMPLES && Number.isFinite(reading.ascent)) {
      return {
        ascent: Math.round(baro.current.base + reading.ascent),
        descent: Number.isFinite(reading.descent) ? Math.round(baro.current.down + reading.descent) : null,
        ascentSource: 'baro',
      }
    }
    if (trace.current.points.length > 2) return { ascent: trace.current.ascent, descent: null, ascentSource: 'gps' }
    return { ascent: null, descent: null, ascentSource: null }
  }

  /** Le temps en mouvement, pauses déduites — celui qui fait l'allure. */
  function movingSeconds(now = Date.now()) {
    const current = pausedAt.current ? now - pausedAt.current : 0
    return Math.max(0, (now - startedAt.current - pausedMs.current - current) / 1000)
  }

  /**
   * Arrête le chrono. `since` : l'arrêt détecté a commencé avant qu'on en soit
   * sûr — huit secondes plus tôt — et ces secondes-là ne sont pas de la course.
   */
  function pause(kind, since = Date.now()) {
    if (pausedKind.current) {
      // Déjà en pause : un appui sur le bouton la rend simplement manuelle.
      if (kind === 'manual') {
        idle.current = forgottenPause(sport)
        pausedKind.current = 'manual'
        setPaused('manual')
      }
      return
    }
    mark(`pause_${kind}`)
    if (kind === 'manual') idle.current = forgottenPause(sport)
    pausedKind.current = kind
    pausedAt.current = Math.min(Date.now(), Math.max(since, resumedAt.current))
    // La distance revient, elle aussi, au moment de l'arrêt.
    const before = trail.current.filter((p) => p.t <= pausedAt.current).at(-1)
    if (kind !== 'manual' && before && before.covered < covered.current) covered.current = before.covered
    setPaused(kind)
    setState((s) => ({ ...s, elapsed: movingSeconds(), distance: covered.current }))
    if (kind !== 'manual') {
      // « Touche « Terminer » » vient peut-être d'être dit : pas deux fois.
      const asks = asksEnd(kind) && !arrivedShown.current && !homeShown.current
      talk(asks ? t('Tu as fini ? Touche « Terminer ».') : t('Pause automatique.'), { priority: false, keep: true })
      haptic(asks ? 'warnHaptic' : 'pulseHaptic')
    }
    refreshLockScreen(upcomingStep.current, fix.current?.along ?? 0)
  }

  /** `at` : on courait déjà depuis ce moment-là — voir `runOn`. */
  function resume({ spoken = true, at = Date.now() } = {}) {
    if (!pausedKind.current) return
    mark('resume')
    const from = Math.max(pausedAt.current, at)
    pausedMs.current += from - pausedAt.current
    pausedAt.current = null
    pausedKind.current = null
    resumedAt.current = from
    setPaused(null)
    setHomeNote(null)
    if (spoken) talk(t('Reprise.'), { priority: false, keep: true })
    refreshLockScreen(upcomingStep.current, fix.current?.along ?? 0)
  }

  /**
   * La pause oubliée : on recourt depuis vingt secondes sans avoir touché
   * « Reprendre ». La sortie repart d'où l'on s'est remis à courir, avec le temps,
   * les mètres et la trace de ces vingt secondes.
   */
  function runOn({ since, metres, fixes }) {
    const now = Date.now()
    const ago = fixes.at(-1).t - since
    const from = covered.current
    resume({ spoken: false, at: now - ago })
    motion.current.reset()
    covered.current += metres
    for (const f of fixes) {
      const t = Math.round((now - (fixes.at(-1).t - f.t) - wallStart.current) / 1000)
      trace.current.push(f.point, f.altitude, f.altitudeAccuracy, { t, alt: null })
    }
    last.current = fixes.at(-1).point
    seen.current = last.current
    lastAt.current = fixes.at(-1).t
    base.current = covered.current
    trail.current = [{ t: now - ago, covered: from }, { t: now, covered: covered.current }]
    const shown = Math.round(metres / 10) * 10
    talk(t('C’est reparti. Tes {metres} derniers mètres comptent.', { metres: shown }), { priority: false, keep: true })
    haptic('pulseHaptic')
    setBackRunning(shown)
    clearTimeout(backTimer.current)
    backTimer.current = setTimeout(() => setBackRunning(null), BACK_SHOWN_MS)
    setState((s) => ({ ...s, elapsed: movingSeconds(), distance: covered.current }))
  }

  /** Où poser le repère : sur la rue du tracé quand on la suit, là où dit le GPS sinon. */
  function onLine(point) {
    if (drilling()) return drill.current.offset <= SNAP_M ? pointAt(guideRef.current.track, drill.current.along) : point
    const found = lastFix.current?.fix
    const follows = route && found && !found.offRoute && !astray.current && found.offset <= SNAP_M
    return follows ? pointAt(guideRef.current.track, found.along) : point
  }

  /**
   * Le GPS se tait depuis quelques secondes : on suppose que la personne continue
   * le parcours à son allure de la dernière minute. Le bandeau dit « environ », la
   * carte montre un cercle plutôt qu'un point sûr, et la voix annonce les virages.
   * Rien de tout cela ne compte dans la sortie : la distance attend le GPS.
   */
  function guessAhead(now = Date.now()) {
    const since = lastGoodAt.current ? now - lastGoodAt.current : 0
    const from = lastFix.current?.fix
    const steady = !pausedKind.current && !detouring.current && !overRef.current && !turnedBack.current && !strayCount.current && !drilling()
    if (!route || !from || !steady || since < GUESS_AFTER_MS || since > GUESS_FOR_MS) {
      if (!guess.current) return
      guess.current = null
      setGuessed(false)
      if (since > GUESS_FOR_MS) talk(t('Toujours pas de GPS. Je reprends dès qu’il revient.'), { priority: false, keep: true })
      return
    }
    if (!guess.current) {
      const [first, end] = [trail.current[0], trail.current.at(-1)]
      const speed = end && end.t - first.t >= SPEED_MIN_MS ? (end.covered - first.covered) / ((end.t - first.t) / 1000) : 0
      // On marchait, ou l'on attendait à un feu : rien à prolonger.
      if (speed < GUESS_MIN_SPEED) return
      guess.current = { speed }
      setGuessed(true)
    }
    const { track } = guideRef.current
    const along = Math.min(track.total - GUESS_END_M, from.along + (guess.current.speed * since) / 1000)
    if (along <= from.along) return
    const found = { ...from, along, offset: 0, offRoute: false }
    setProgress(found)
    heading.current = headingAt(track, along) ?? heading.current
    if (!document.hidden) onPosition(pointAt(track, along), heading.current, Math.round(10 + since / 4000))
    guideAlong(found, { speed: guess.current.speed, about: true })
  }

  /** Le bouton : pause à la main, ou reprise de n'importe quelle pause. */
  function togglePause() {
    motion.current.reset()
    if (pausedKind.current) {
      if (asksEnd(pausedKind.current)) saidNo.current = covered.current
      resume({ spoken: false })
      // Ce qu'on a parcouru pendant une pause voulue ne compte pas.
      last.current = null
    } else {
      pause('manual')
    }
  }

  /** Ce que l'écran verrouillé montre en ce moment : le bandeau et les chiffres du panneau. */
  function lockState(upcoming, along) {
    const { route: followed } = guideRef.current
    return lockScreenState({
      route: followed,
      sport,
      step: upcoming,
      along,
      travelled: covered.current,
      elapsedS: movingSeconds(),
      tiles,
      oneWay: Boolean(route) && !followed?.home && endsElsewhere(route.geometry),
      offRoute: !overRef.current && strayCount.current >= OFF_ROUTE_FIXES,
      missed: Boolean(missedStep.current) && missedNear.current,
      coming: Boolean(dueAt.current),
      rerouting: detouring.current,
      over: overRef.current,
      paused: pausedKind.current,
      gps: guess.current ? 'about' : gpsLost.current ? 'lost' : null,
      fromStart: here.current && origin.current ? haversine(here.current, origin.current) : null,
      startedAt: wallStart.current,
      road: road.current,
      drill: drillView(),
    })
  }

  /** Met l'écran de verrouillage à jour, sans le réveiller pour rien. */
  function refreshLockScreen(upcoming, along) {
    refreshLock(() => lockState(upcoming, along), refreshEvery(upcoming?.remaining))
  }

  /**
   * Le virage dans une notification, pour une montre qui les recopie — Garmin,
   * COROS, Apple Watch. Une seule par virage : à l'annonce, ou au dernier moment
   * quand rien ne l'a annoncé.
   */
  function tellWatch(index, step, remaining) {
    if (onWatch.current.has(index)) return
    onWatch.current.add(index)
    if (!isNative() || !load().watchTurns) return
    import('./native').then((n) => n.notifyTurn(roundedDistance(remaining), stepWords(step)))
  }

  /**
   * Où l'on court, pour orienter la carte comme un GPS de voiture.
   *
   * Sur le tracé, c'est le tracé qui le dit : voir `headingAt`. Hors du tracé —
   * course libre, ou détour — on le lit sur le déplacement depuis le dernier
   * point retenu, et on ne répond rien tant qu'on n'a pas assez bougé.
   */
  function runHeading(point) {
    if (drilling()) {
      const way = headingAt(guideRef.current.track, drill.current.along)
      return way === null || drill.current.dir > 0 ? way : (way + 180) % 360
    }
    const onTrack = fix.current && strayCount.current < OFF_ROUTE_FIXES
    if (route && onTrack) {
      moved.current = point
      return headingAt(guideRef.current.track, fix.current.along)
    }
    const from = moved.current
    if (!from) {
      moved.current = point
      return null
    }
    if (haversine(from, point) < MOVE_FOR_HEADING_M) return null
    moved.current = point
    return bearing(from, point)
  }

  /**
   * Chaque kilomètre franchi, relevé pour le bilan et dit à voix haute — sans
   * couper une consigne.
   *
   * La voix dit d'abord le temps **de ce kilomètre-là** : c'est ce qu'on veut
   * savoir en courant — suis-je en train de ralentir ? L'allure moyenne depuis
   * le départ, seule annoncée jusqu'ici, bouge à peine passé le cinquième
   * kilomètre et ne répond pas à la question. À vélo, un kilomètre passe toutes
   * les deux minutes : la voix ne parle que tous les cinq, et en kilomètres-heure.
   */
  function announceSplit(travelled) {
    if (units() === 'mi') announceMile(travelled)
    const done = Math.floor(travelled / 1000)
    if (done <= lastSplit.current) return
    const elapsed = movingSeconds()
    // Le temps de ce kilomètre-là, pas celui du début : c'est ce qu'on cherche
    // en relisant une sortie — où l'on a accéléré, où l'on a coulé.
    // Un saut de GPS peut franchir deux bornes d'un coup : le temps écoulé est
    // alors réparti entre elles, faute de mieux — inventer deux temps distincts
    // serait pire que d'annoncer les deux kilomètres au même rythme.
    const gap = done - lastSplit.current
    const each = Math.round((elapsed - splitAt.current) / gap)
    const previous = lastSplit.current
    for (let n = lastSplit.current + 1; n <= done; n += 1) splits.current.push({ km: n, seconds: each })
    splitAt.current = elapsed
    lastSplit.current = done
    // En miles, le temps au kilomètre affiché contredirait les bornes dites au mile.
    if (gap === 1 && each > 0 && units() !== 'mi') {
      setSplitShown({ km: done, seconds: each })
      clearTimeout(splitTimer.current)
      splitTimer.current = setTimeout(() => setSplitShown(null), SPLIT_SHOWN_MS)
    }

    if (units() !== 'mi') sayMilestone({ done, previous, gap, each, elapsed, travelled, unit: 'km' })
  }

  /** Les bornes de la voix en miles : même phrases, au mile, l'allure au mile. */
  function announceMile(travelled) {
    const done = Math.floor(travelled / MILE_M)
    if (done <= lastMile.current) return
    const elapsed = movingSeconds()
    const gap = done - lastMile.current
    // Le temps de ce mile, ramené au kilomètre : `spoken` le redit au mile.
    const each = Math.round(((elapsed - mileAt.current) / gap) * (1000 / MILE_M))
    const previous = lastMile.current
    mileAt.current = elapsed
    lastMile.current = done
    sayMilestone({ done, previous, gap, each, elapsed, travelled, unit: 'mi' })
  }

  /**
   * Le temps couru, redit toutes les N minutes si on l'a réglé : pour qui court
   * à la montre plutôt qu'aux bornes. Le chrono en mouvement, pas l'horloge :
   * une pause ne déclenche pas de rappel.
   */
  function timeTick() {
    const every = (voicePrefs.current.timeEvery || 0) * 60
    if (!every) return
    const n = Math.floor(movingSeconds() / every)
    if (lastTimeSaid.current === null || n <= lastTimeSaid.current) {
      lastTimeSaid.current = Math.max(n, lastTimeSaid.current ?? n)
      return
    }
    lastTimeSaid.current = n
    talk(t(' {v1} de course.', { v1: capitalize(spokenDuration(n * every)) }).trim(), { priority: false, keep: true })
  }

  /** Ce que la voix dit à une borne — kilomètre ou mile —, selon les réglages. */
  function sayMilestone({ done, previous, gap, each, elapsed, travelled, unit }) {
    // Pendant la séance, une minute à courir n'en laisse pas dix secondes à écouter.
    if (drilling()) return
    const { km, pace: average, total } = voicePrefs.current
    const every = (SPLIT_EVERY_KM[sport] ?? 1) * km
    const crossed = km > 0 && Math.floor(done / every) > Math.floor(previous / every)
    if (sport === 'bike') {
      if (!crossed) return
      const kmh = travelled / 1000 / (elapsed / 3600)
      const ran = total ? t(' {v1} de course.', { v1: capitalize(spokenDuration(elapsed)) }) : ''
      talk(`${done} ${unit === 'mi' ? tn('mile', 'miles', done) : tn('kilomètre', 'kilomètres', done)}.${average ? t(' Moyenne {v1}.', { v1: spokenSpeed(kmh) }) : ''}${ran}`, { priority: false, keep: true })
      return
    }
    const said = milestoneSpeech(milestoneParts({ done, gap, each, elapsed, travelled, planned: drill.current ? 0 : plannedPerKm(request, false) }), voicePrefs.current, crossed)
    if (said) talk(said, { priority: false, keep: true })
  }

  /**
   * Position sur le tracé, consigne à venir, et détection du hors-parcours.
   *
   * `quiet` : en pause mise à la main. Le bandeau et l'écran de verrouillage
   * suivent, mais rien ne se dit et rien ne se recalcule.
   */
  function followRoute(point, { quiet = false, at = Date.now(), course = null } = {}) {
    const { track, route: guided } = guideRef.current
    const instructions = guided?.instructions || []
    const since = (moment) => Math.max(0, (at - moment) / 1000)
    const speed = runSpeed()
    // On ne cherche sur le tracé que là où l'on a pu courir depuis l'ancre —
    // voir `locate`, et plus bas pour ce qu'est l'ancre. Depuis le dernier
    // relevé tout court, un reflet hors du tracé rouvrait la recherche sur deux
    // cent cinquante mètres au relevé suivant, et l'avancée sautait d'un
    // passage à l'autre.
    const anchor = lastOn.current
    const reach = anchor ? (TOP_SPEED_MS[sport] ?? TOP_SPEED_MS.run) * since(anchor.at) + FIX_SLACK_M : Infinity
    // La continuité part du relevé d'avant, s'il tombait sur le tracé, avec ce
    // qu'on a couru depuis : une seconde, trois mètres. Sinon, de l'ancre, sans
    // rien ajouter : hors du tracé, on n'avance pas dessus. Compter comme
    // courue la minute passée à la fontaine plaçait le retour sur un passage du
    // tracé cent vingt mètres plus loin — « Dans 90 mètres » tombait à deux
    // cents. Et compter depuis une ancre ancienne, arrêté à un feu, aurait tiré
    // la projection d'autant en avant.
    const before = lastFix.current && !lastFix.current.fix.offRoute ? lastFix.current : null
    // **Une sortie commence au début du tracé.** Cherché partout, le premier
    // relevé tombait aussi bien sur la fin : une boucle qui revient par la rue
    // du départ y passe au même écart. Tout le parcours passait alors pour
    // fait — chaque consigne dépassée de trente mètres est classée faite —, et
    // la voix se taisait jusqu'à l'arrivée : un « 8 » de seize kilomètres des
    // pentes de la Croix-Rousse, sans une consigne (`LiveRun.voice.test.jsx`).
    const previous = (before ?? anchor)?.fix ?? (fromStart.current ? { along: 0 } : null)
    const ahead = before ? speed * since(before.at) : 0
    let found = locate(track, point, previous, { reach, ahead, course })
    if (!found) return
    // Avant de le dire perdu : n'est-il pas déjà sur la suite ? Au troisième
    // relevé seulement, comme l'alerte — un reflet ne saute pas un bout du tracé.
    // Et le virage raté se voit bien avant quarante-cinq mètres : c'est l'écart
    // qui grandit qui le trahit — voir `strayWatcher`.
    if (!quiet) {
      const leaving = stray.current.push(track, found, { at, course, accuracy: accuracyNow.current ?? undefined, speed, point })
      if (leaving && !astray.current && !overRef.current) {
        astray.current = true
        strayCount.current = Math.max(strayCount.current, OFF_ROUTE_FIXES - 1)
      } else if (astray.current && stray.current.back(track, found, course)) astray.current = false
      if (astray.current) found = { ...found, offRoute: true }
    }
    if (found.offRoute && strayCount.current >= OFF_ROUTE_FIXES - 1) {
      const ahead = skippedAhead(track, point, lastOnAlong.current, course)
      // Le retour d'une séance longe parfois l'aller : elle ne se saute pas.
      if (ahead && !(drill.current?.phase === 'warm' && ahead.along > drill.current.from)) {
        found = ahead
        astray.current = false
      }
    }
    // Noté même à la fontaine d'en face, pendant une pause : sans lui, le
    // relevé d'avant la pause aurait compté, à la reprise, cinq minutes de
    // course pour l'avancée attendue.
    lastFix.current = { fix: found, at }
    // À la fontaine d'en face, pendant une pause : rien à guider.
    if (quiet && found.offRoute) return
    fix.current = found
    // **L'ancre : un relevé sur le tracé qui y avance comme on court**, ou le
    // premier qui y retombe après un écart. Accrochée au palier d'un escalier
    // en lacet, à la volée parallèle d'une montée, l'avancée ne bouge plus ;
    // ancrée là à chaque relevé, la fenêtre ne bougeait plus non plus, et la
    // vraie place, partie devant, en sortait pour de bon — « Tu t'es écarté du
    // parcours » en plein dessus. Sans nouvelle ancre, la fenêtre s'élargit
    // d'elle-même, et la retrouve.
    const advancing =
      !anchor || !before || found.along - anchor.fix.along >= (speed * since(anchor.at)) / 2 - FIX_SLACK_M / 4
    if (!found.offRoute && advancing) lastOn.current = { fix: found, at }
    setProgress(found)

    if (quiet) {
      // Rien : ni alerte de sortie du tracé, ni arrivée, ni demi-tour.
    } else if (found.offRoute) {
      strayCount.current += 1
      if (
        !overRef.current &&
        strayCount.current >= OFF_ROUTE_FIXES &&
        (guided.home || covered.current >= plannedM / 2) &&
        pastFinish(track, point, found, lastOnAlong.current, lastOnPoint.current)
      ) {
        pastEnd('passed')
        haptic('warnHaptic')
        const metres = Math.round(haversine(point, track.points.at(-1)) / 10) * 10
        talk(t('Tu as dépassé l\'arrivée : elle est à {metres} mètres. Touche « Terminer » pour finir.', { metres }))
      }
      if (!overRef.current && strayCount.current === OFF_ROUTE_FIXES) {
        setOffRoute(true)
        mark('off_route')
        // Un nouvel écart : qu'il n'y ait pas de chemin se dit de nouveau. Le
        // retour sur le tracé et le recalcul remettent tous deux `strayCount` à
        // zéro, et repassent donc par ici.
        saidNoPath.current = false
        // Parti du mauvais côté : on est sur la fin de la boucle, à rebours.
        // « Écarté » ne dit pas quoi faire ; « demi-tour », si.
        const backwards = wrongWay(track, stray.current.left ?? lastOnPoint.current, point, farthest.current)
        const turn = backwards ? null : turnNear(instructions, lastOnAlong.current)
        missedStep.current = turn
        const again = proposed.current && Date.now() - proposed.current.at < REROUTE_AGAIN_MS
        if (canDetour && autoReroute.current && again && !backwards) {
          dueAt.current = Date.now()
          setRerouteDue(dueAt.current)
        } else if (turn) {
          if (canDetour && autoReroute.current) {
            dueAt.current = Date.now() + REROUTE_AFTER_MS
            setRerouteDue(dueAt.current)
          }
          talk(
            canDetour && autoReroute.current
              ? t('Demi-tour : ton virage est juste derrière. Ou continue, je m’adapte.')
              : t('Demi-tour : ton virage est juste derrière.'),
          )
        } else if (canDetour && !autoReroute.current) {
          talk(
            backwards
              ? t('Tu pars à contresens du parcours. Fais demi-tour.')
              : t('Tu t\'es écarté du parcours. Reviens sur le tracé, ou touche « Recalculer ».'),
          )
        } else if (canDetour) {
          dueAt.current = Date.now() + REROUTE_AFTER_MS
          setRerouteDue(dueAt.current)
          talk(
            backwards
              ? t('Tu pars à contresens du parcours. Fais demi-tour.')
              : t('Tu t\'es écarté du parcours. Si tu ne le retrouves pas, je t\'en propose un nouveau.'),
          )
        } else {
          talk(
            backwards ? t('Tu pars à contresens du parcours. Fais demi-tour.') : t('Tu t\'es écarté du parcours. Reviens sur le tracé.'),
          )
        }
      }
      missedNear.current = Boolean(missedStep.current) && haversine(point, pointAt(track, missedStep.current.dist_m)) <= MISSED_SHOWN_M
      setMissed(missedNear.current ? missedStep.current : null)
      // Qui revient déjà vers la ligne n'a pas besoin d'un autre chemin.
      if (!overRef.current && strayCount.current >= OFF_ROUTE_FIXES && canDetour && autoReroute.current && dueAt.current && Date.now() >= dueAt.current && !stray.current.closing) {
        detour(point)
      }
    } else {
      lastOnAlong.current = found.along
      lastOnPoint.current = point
      // Reparti pour un tour : le guidage reprend, et l'arrivée se guette à nouveau.
      if (overRef.current && found.along > END_M && track.total - found.along > END_M) {
        pastEnd(null)
        arrival.current = arrivalWatcher()
        arrivedShown.current = false
      }
      if (!overRef.current && strayCount.current >= OFF_ROUTE_FIXES) talk(t('Te revoilà sur le parcours.'))
      strayCount.current = 0
      dueAt.current = null
      missedStep.current = null
      setMissed(null)
      setOffRoute(false)
      setRerouteDue(null)
    }

    if (!quiet) {
      watchArrival(point, found)
      if (!overRef.current) watchTurnBack(found, course)
      if (!found.offRoute && !overRef.current) {
        announceStop(found.along)
        announceMilestone(found.along)
        warnRoad(point, found.along)
      }
    }

    // Hors du tracé, l'avancée projetée ne dit pas où l'on est : à quatre-vingts
    // mètres de côté, elle glisse jusqu'au point du tracé le plus proche, peut-être
    // au-delà du prochain carrefour. La lire classait « faite » toute consigne
    // qu'elle dépassait de trente mètres — jamais dite, même une fois revenu.
    // Le bandeau garde la dernière.
    if (found.offRoute) {
      refreshLockScreen(upcomingStep.current, lastOnAlong.current)
      return
    }
    guideAlong(found, { quiet, speed })
  }

  /** Ce que la séance montre en ce moment ; `null` sans séance. */
  const drillView = () =>
    drill.current?.view({
      covered: covered.current,
      seconds: movingSeconds(),
      along: fix.current?.along ?? 0,
      homeLeft: (guideRef.current.route?.distance_m ?? 0) - (fix.current?.along ?? 0),
    }) ?? null

  /**
   * Un pas de la séance : à chaque relevé, et à chaque seconde — une partie finit à
   * l'heure même quand le GPS se tait.
   */
  function runDrill(point = null) {
    const d = drill.current
    if (!d || pausedKind.current || overRef.current) return
    const before = d.phase
    const on = point && fix.current && !fix.current.offRoute && !astray.current
    const cues = d.step({ point, along: on ? fix.current.along : null, covered: covered.current, seconds: movingSeconds() })
    if (!cues.length) return
    cues.forEach((cue, i) => talk(cue.text, { priority: !cue.quiet && !i, keep: Boolean(cue.quiet) }))
    if (!cues[0].quiet) haptic(cues.some((c) => c.uturn) ? 'warnHaptic' : 'pulseHaptic')
    if (before === 'warm' && d.phase === 'work') {
      // Le guidage se tait, et rien de ce qu'il attendait ne doit tomber pendant la séance.
      mark('workout')
      strayCount.current = 0
      dueAt.current = null
      turnedBack.current = null
      road.current = null
      setRoadShown(null)
      setTurnBack(null)
      setOffRoute(false)
      setMissed(null)
      setRerouteDue(null)
      setCurrent(null)
      upcomingStep.current = null
    }
    if (d.phase === 'home') {
      mark('workout_end')
      const back = homeRoute(guideRef.current.route, d.homeAlong)
      adopt(back)
      upcomingStep.current = null
      onReroute?.(back)
    }
  }

  /**
   * La consigne à venir depuis cette place sur le tracé : à l'écran, à la voix, à
   * l'écran verrouillé. `about` : la place est supposée, faute de GPS.
   */
  function guideAlong(found, { quiet = false, speed, about = false }) {
    const { track, route: guided } = guideRef.current
    // Jusqu'au bon chemin seulement : après, c'est la séance qui parle.
    const instructions = (guided?.instructions || []).filter((s) => drill.current?.phase !== 'warm' || s.dist_m < drill.current.from - SAME_PLACE_M)
    const next = nextInstruction(instructions, found.along, announced.current)
    const following = next ? followingStep(instructions, next.index) : null
    // Ce que lisent le bandeau et l'écran de verrouillage : « Maintenant » au
    // même moment que la voix, et la manœuvre d'après quand elle suit de près.
    const upcoming = next
      ? { ...next, imminent: next.remaining <= actAt(speed), then: thenLabel(following, speed) }
      : null
    setCurrent(upcoming)
    upcomingStep.current = upcoming
    refreshLockScreen(upcoming, found.along)
    // Revenu sur ses pas, la prochaine consigne est derrière soi : la dire
    // n'aurait aucun sens — voir `watchTurnBack`.
    if (!upcoming || quiet || turnedBack.current) return
    // L'arrivée derrière soi, la consigne d'y aller n'a plus de sens.
    if (overRef.current && track.total - found.along <= END_M) return

    const { index, step, remaining } = upcoming
    if (upcoming.imminent && !acted.current.has(index)) {
      tellWatch(index, step, remaining)
      acted.current.add(index)
      announced.current.add(index)
      // La suivante est dite dans la même phrase : son annonce, un relevé plus
      // tard, aurait coupé celle-ci au milieu.
      if (chains(following, speed)) previewed.current.add(following.index)
      // **Une consigne déjà dite ne coupe pas la phrase qui la dit.** Dite
      // « tout de suite » avec la précédente, celle-ci attend que la phrase
      // finisse : au départ, « Départ — pars vers l'est, puis tout de suite à
      // gauche » était coupé au bout d'une seconde par « Maintenant, tourne à
      // gauche », et l'on n'entendait jamais de quel côté partir.
      talk(announcement(step, remaining, { stage: 'act', following, speed, about }), { priority: !toldSoon.current.has(index) })
      if (rightAfter(following, speed)) toldSoon.current.add(following.index)
    } else if (remaining <= previewAt(speed) * (voice.LEAD[voicePrefs.current.lead] ?? 1) && !previewed.current.has(index)) {
      tellWatch(index, step, remaining)
      previewed.current.add(index)
      // **Une annonce attend son tour.** Elle vise un carrefour à une demi-minute :
      // deux secondes de plus ne changent rien, alors qu'en coupant le
      // « maintenant » du virage d'avant — souvent pas fini de dire —, elle en
      // faisait perdre le nom de la rue, ou la direction.
      talk(announcement(step, remaining, { stage: 'preview', following, speed, about }), { priority: false })
    }
  }

  /**
   * L'arrivée est derrière, et la sortie continue : jusqu'à sa vraie porte, ou
   * pour le plaisir. L'app disait « Tu t'es écarté du parcours », puis calculait
   * un chemin pour y revenir. Elle propose de terminer, et se tait. `null` :
   * reparti sur le parcours, le guidage reprend.
   */
  function pastEnd(kind) {
    overRef.current = kind
    setOver(kind)
    setBackHome(Boolean(kind))
    dueAt.current = null
    setRerouteDue(null)
    setOffRoute(false)
    turnedBack.current = null
    setTurnBack(null)
  }

  /**
   * Dit une phrase, et la note au journal de la sortie : l'heure, la distance
   * courue, la position, les mots. Il se relit dans le détail de la sortie
   * (`RunDetail.jsx`) — c'est ce qui permet de vérifier une vraie sortie,
   * écran verrouillé, comme `LiveRun.voice.test.jsx` vérifie les simulées.
   */
  function talk(text, ...options) {
    if (!text || !voice.speak(text, ...options)) return
    const [lon, lat] = (here.current ?? [null, null]).map((x) => (x == null ? null : Math.round(x * 1e5) / 1e5))
    const note = (said) => journal.current.push({ t: Date.now(), lon, lat, m: Math.round(covered.current), text: said })
    note(text)
    // Une consigne prioritaire coupe la phrase en cours et vide la file. Les
    // annonces marquées `keep` qu'elle a coupées reviennent derrière elle :
    // mesuré sur une sortie simulée, « Répétition 1 sur 8 » se perdait en entier
    // sous la première consigne de départ (`LiveRun.voice.test.jsx`). Pas les
    // autres : l'annonce d'un virage, redite après son « maintenant », ou un
    // point d'eau « dans cent mètres » déjà passé, seraient fausses.
    const { priority = true, keep = false } = options[0] ?? {}
    const now = Date.now()
    // Ce que dure une phrase, à une douzaine de caractères par seconde — la voix
    // d'iOS en dit un peu plus : mieux vaut redire une phrase finie que perdre
    // une phrase coupée.
    const lasts = (t) => (t.length / SPOKEN_CHARS_PER_S) * 1000
    if (priority) {
      const cut = pending.current.filter((p) => p.until > now)
      pending.current = []
      // Redites après la consigne, qui passe devant.
      let from = now + lasts(text)
      for (const p of cut) {
        voice.speak(p.text, { priority: false })
        note(p.text)
        from += lasts(p.text)
        pending.current.push({ text: p.text, until: from })
      }
    } else if (keep) {
      const until = Math.max(now, pending.current.at(-1)?.until ?? 0) + lasts(text)
      pending.current.push({ text, until })
    }
  }

  /**
   * « Point d'eau dans cent mètres. » Une fois par arrêt, sans couper une
   * consigne : c'est une information, pas une manœuvre. Et pas plus d'une fois
   * par kilomètre et par genre : à Paris, il y a une fontaine tous les deux
   * cents mètres, et la voix n'aurait plus parlé que de ça.
   */
  function announceStop(along) {
    const next = stopsRef.current.find(
      (s) => s.along > along && s.along - along <= STOP_ALERT_M && !saidStops.current.has(`${s.kind}@${s.along}`),
    )
    if (!next) return
    saidStops.current.add(`${next.kind}@${next.along}`)
    const last = lastStopSaid.current[next.kind]
    if (last != null && next.along - last < STOP_EVERY_M) return
    lastStopSaid.current[next.kind] = next.along
    const metres = Math.max(20, Math.round((next.along - along) / 10) * 10)
    talk(t('Point d\'eau dans {metres} mètres.', { metres }), { priority: false })
  }

  /**
   * « Mi-parcours. » « Il reste mille mètres. » Deux repères qu'on cherche sur
   * une boucle, et que les bornes kilométriques ne donnent pas. Tus avec elles.
   */
  function announceMilestone(along) {
    if (!voicePrefs.current.km) return
    const total = guideRef.current.route?.distance_m || 0
    const left = total - along
    const say = (key, text) => {
      if (milestones.current.has(key)) return
      milestones.current.add(key)
      talk(text, { priority: false, keep: true })
    }
    const half = (covered.current + left) / 2
    if (!guideRef.current.route?.home && !drill.current && covered.current + left >= HALF_MIN_M && covered.current >= half && covered.current - half <= MILESTONE_SLACK_M) {
      say('half', t('Mi-parcours.'))
    }
    if (covered.current + left >= LAST_KM_MIN_M && left <= LAST_KM_M && LAST_KM_M - left <= MILESTONE_SLACK_M) say('last', t('Il reste mille mètres.'))
  }

  /**
   * Revenir sur ses pas le long du tracé.
   *
   * Ce n'est pas « hors parcours » — on est dessus —, et pourtant quelque chose
   * bloque devant, le plus souvent : un portail fermé, une rue en travaux, dont
   * on s'aperçoit sur place. L'app continuait d'annoncer le virage d'après,
   * derrière soi, de plus en plus loin, et ne proposait rien : il fallait
   * trouver un autre chemin tout seul.
   *
   * Passé cinquante mètres de recul — bien au-delà du tremblement du GPS à
   * l'arrêt —, on le dit, on propose de signaler le passage fermé là où l'on a
   * fait demi-tour, et tout nouveau chemin calculé l'évitera.
   *
   * `course` : le cap du GPS. Revenir sur ses pas, c'est courir à contresens du
   * tracé ; sans cette condition, un seul relevé tombé sur la volée parallèle
   * d'un lacet, cinquante mètres plus tôt sur le tracé, passait pour un
   * demi-tour, et taisait les consignes jusqu'au point le plus lointain.
   */
  function watchTurnBack(found, course) {
    if (found.offRoute || found.offset > ON_LINE_M) return
    if (found.along > farthest.current) {
      farthest.current = found.along
      if (turnedBack.current) {
        // Reparti dans le bon sens, au-delà du point de demi-tour.
        turnedBack.current = null
        setTurnBack(null)
      }
      return
    }
    if (turnedBack.current || farthest.current - found.along < TURN_BACK_M) return
    if (course != null && !runsBack(guideRef.current.track, found.along, course)) return
    turnedBack.current = { along: farthest.current, point: pointAt(guideRef.current.track, farthest.current) }
    setTurnBack(turnedBack.current)
    talk(
      canDetour
        ? t('Tu reviens sur tes pas. Si le passage est fermé, touche « Passage fermé » : je t’en trouve un autre.')
        : t('Tu reviens sur tes pas. Si le passage est fermé, touche « Passage fermé » pour qu’il soit évité la prochaine fois.'),
    )
  }

  /**
   * La vitesse du moment, en m/s : la distance des quinze dernières secondes.
   * Avant d'en avoir quatre, l'allure prévue — ou celle du sport.
   */
  function runSpeed() {
    // En pause, on marche — ou l'on ne bouge pas : les distances d'annonce les
    // plus courtes.
    if (pausedKind.current) return WALKING_SPEED
    const points = trail.current
    const last = points[points.length - 1]
    const first = last && points.find((p) => last.t - p.t <= SPEED_WINDOW_MS)
    const measured =
      first && last.t - first.t >= SPEED_MIN_MS ? (last.covered - first.covered) / ((last.t - first.t) / 1000) : null
    const planned = plannedPerKm(request, sport === 'bike')
    return speedOr(measured ?? (planned > 0 ? 1000 / planned : null), sport)
  }

  /** Ce qui sépare de la fin, pour `arrival.js`. `along` : l'avancée sur le tracé. */
  function toGo(point, along) {
    const guided = guideRef.current.route
    // On arrive au bout du tracé, ou à sa porte : partie à trente mètres du
    // repère, la sortie se termine aussi là d'où elle est partie.
    const ends = [guided.geometry.at(-1), door.current]
    // Ou au point choisi, pour un trajet : le tracé finit au carrefour le plus
    // proche, parfois de l'autre côté du stade.
    if (guided.destination && !guided.roundtrip && !guided.home) ends.push([guided.destination.lon, guided.destination.lat])
    return {
      away: Math.min(...ends.filter(Boolean).map((end) => haversine(point, end))),
      remaining: Math.max(0, (guided.distance_m || 0) - along),
      covered: covered.current,
      // Rentré plus tôt, on n'a pas couru la moitié prévue : l'arrivée compte quand même.
      // Une séance courue au temps ne fait pas la distance prévue non plus.
      planned: guided.home || guided.drilled ? null : plannedM || null,
    }
  }

  /** On vient de s'arrêter : un feu rouge, ou chez soi — voir `stoppedAt`. */
  function stopKind(point) {
    if (arrival.current.close || covered.current - saidNo.current < ASK_AGAIN_M) return 'auto'
    const run = route
      ? { ...toGo(point, fix.current?.along ?? 0), over: overRef.current }
      : { away: origin.current ? haversine(point, origin.current) : Infinity, remaining: Infinity, covered: covered.current }
    return stoppedAt(run) ?? 'auto'
  }

  /** Le GPS se tait à la porte, ou « Tu as fini ? » reste sans réponse au bout du parcours. */
  function settle() {
    if (pausedKind.current === 'manual') return
    if (arrival.current.wait()) arrive()
    else if (pausedKind.current === 'end' && autoFinish.current && Date.now() - pausedAt.current >= ASK_WAIT_MS) {
      arrive({ covered: covered.current, elapsed: movingSeconds() })
    }
  }

  /**
   * L'arrivée : la boucle revient à son départ, et la sortie s'arrête d'elle-même.
   *
   * La décision est prise dans `arrival.js`, à part, parce qu'elle mérite
   * d'être éprouvée relevé par relevé. Ici, on lui donne ce qu'elle demande et
   * l'on obéit : un mot, une vibration, et le bilan.
   */
  function watchArrival(point, found) {
    if (finishing.current || arrivedShown.current) return
    const { away: toFinish, ...run } = toGo(point, found.along)
    const verdict = arrival.current.push({
      toFinish,
      ...run,
      accuracy: accuracyNow.current,
      // L'instant de l'arrivée est celui du point le plus proche : le relevé qui
      // le confirme vient quelques mètres ou quelques secondes plus tard, et ils
      // n'ont rien à faire dans le chrono.
      at: { covered: covered.current, elapsed: movingSeconds() },
      now: Date.now(),
    })
    if (verdict === 'arrived') arrive()
  }

  /** Arrivé. `at` : les chiffres au point le plus proche. */
  function arrive(at = arrival.current.mark ?? { covered: covered.current, elapsed: movingSeconds() }) {
    if (finishing.current) return
    if (!autoFinish.current) {
      // L'arrêt automatique coupé : on le dit, et la sortie continue tant
      // qu'on ne touche pas « Terminer » — pour un tour de plus, ou marcher.
      arrivedShown.current = true
      pastEnd('arrived')
      haptic('warnHaptic')
      talk(t('{v1} Touche « Terminer » pour finir.', { v1: arrivalSpeech(at.covered, at.elapsed, sport === 'bike') }))
      return
    }
    finishing.current = true
    // Le bilan, dit à voix haute : on arrive essoufflé, le téléphone au bras, et
    // c'est la seule chose qu'on veut savoir avant de le regarder.
    talk(arrivalSpeech(at.covered, at.elapsed, sport === 'bike'))
    haptic('warnHaptic')
    finish({ ...at, arrived: true })
  }

  /**
   * Course libre : sans tracé, pas d'arrivée à guetter — mais on part le plus
   * souvent de chez soi, et l'on y revient. Repassé au départ, un kilomètre
   * au moins plus tard, l'app le dit et propose de terminer là. Elle ne termine
   * pas d'elle-même : sans parcours, rien ne dit qu'on rentre plutôt qu'on
   * passe devant sa porte pour un second tour.
   */
  function watchHome(point) {
    origin.current ??= point
    const away = haversine(point, origin.current)
    if (homeShown.current) {
      if (away > FREE_HOME_LEAVE_M) {
        homeShown.current = false
        setBackHome(false)
      }
      return
    }
    if (away > FREE_HOME_NEAR_M || covered.current - (homeAt.current ?? 0) < FREE_HOME_MIN_M) return
    homeAt.current = covered.current
    homeShown.current = true
    setBackHome(true)
    haptic('pulseHaptic')
    talk(t('Retour au point de départ. Touche « Terminer » pour finir la sortie.'), { priority: false, keep: true })
  }

  /**
   * Signaler ce que la carte ne dit pas : des travaux, un passage fermé.
   *
   * Le point est celui où l'on est — voir `reports.js` —, ou, après un
   * demi-tour, celui où l'on a rebroussé chemin : on a déjà remonté cinquante
   * mètres, et c'est l'obstacle qu'on signale, pas l'endroit où l'on se trouve.
   * Sur un parcours, le recalcul part dans la foulée, depuis là où l'on est.
   */
  function report(kind, at = null, { line = null, name = null } = {}) {
    const point = at ?? here.current
    if (!point) return
    const { later, spoken } = REPORT_KINDS.find((k) => k.key === kind)
    setNoted({ id: addReport({ lon: point[0], lat: point[1], kind, name, line: later ? line : null })[0].id, kind, later })
    clearTimeout(notedTimer.current)
    notedTimer.current = setTimeout(() => setNoted(null), NOTED_MS)
    if (turnedBack.current && at === turnedBack.current.point) setTurnBack({ ...turnedBack.current, reported: true })
    haptic('pulseHaptic')
    const said = t(spoken)
    // L'arrivée derrière soi, il n'y a plus de chemin à chercher.
    const around = canDetour && !overRef.current && !later && !drilling()
    talk(around ? t('{said} Je cherche un autre chemin.', { said }) : t('{said} J\'en tiendrai compte.', { said }))
    if (around) detour(here.current ?? point, { forced: true })
  }

  /** Un appui de trop : le signalement disparaît. Le chemin déjà recalculé, lui, reste bon. */
  function undoReport() {
    removeReport(noted.id)
    setNoted(null)
    if (turnedBack.current) setTurnBack({ ...turnedBack.current })
  }

  /** Demande au moteur un chemin depuis `point` : voir `engine/reroute.js`. */
  function askDetour(point, { homeward = false, around = null, guided = guideRef.current.route, request = askedRequest() } = {}) {
    const notes = fieldNotes()
    // Écarté à l'aller d'une séance : on rejoint le tracé avant le bon chemin, jamais après.
    const until = drill.current?.phase === 'warm' && !homeward ? guideRef.current.track.cumulative.findLastIndex((m) => m <= drill.current.from) + 1 : 0
    return detourOnDevice({
      // Les signalements sont relus ici, et non gardés avec la demande : le
      // plus utile des trois est celui qu'on vient de faire, il y a une
      // seconde, et c'est lui qui doit écarter la rue barrée.
      // Et le point où l'on a fait demi-tour, le temps de cette sortie : ce
      // qui nous a fait rebrousser chemin est encore là. Les zones à éviter
      // aussi : une boucle d'un favori n'a pas de demande qui les porte.
      request: {
        ...request,
        ...notes,
        streets: known.current,
        blocked: [...notes.blocked, ...(turnedBack.current ? [turnedBack.current.point] : [])],
      },
      position: point,
      // Le cap du GPS, et non celui de la carte : sur le tracé, la carte suit le
      // tracé. Qui ne suivait pas l'itinéraire proposé passait pour courir dans
      // l'autre sens, et « Fais demi-tour » tombait à contretemps.
      heading: lastCourse.current ?? heading.current,
      geometry: until > 1 ? guided.geometry.slice(0, until) : guided.geometry,
      // Jamais le raccord d'avant : on vient de le quitter. Rejoué sur la sortie
      // du 19 décembre 2026, chaque recalcul ramenait au précédent, et la voix
      // en proposait un nouveau toutes les vingt secondes.
      fromAlong: around ? lastOnAlong.current : Math.max(lastOnAlong.current, guided.detour_m ?? 0),
      travelledM: covered.current,
      plannedM: until > 1 ? drill.current.from : plannedM,
      onward: Boolean(proposed.current?.uturn && Date.now() - proposed.current.at < REROUTE_AGAIN_MS),
      // Le départ du parcours choisi : la porte, même après un recalcul.
      home: homeward ? doorstep() : null,
      // « Contourner » : la route à éviter, parmi toutes celles du parcours.
      ...(around && { around: spanOf(around), watched: roadsOf(guided, sport).map(spanOf) }),
    })
  }

  /**
   * Un nouveau chemin, depuis là où l'on est, pour finir la boucle — voir
   * `engine/reroute.js`. Calculé sur l'appareil, avec les rues de la
   * recherche : hors réseau aussi.
   *
   * `home` : le chemin du départ, demandé au bouton — voir `goHome`.
   */
  async function detour(point = here.current, { forced = false, home = false, around = null } = {}) {
    // En course libre, il n'y a rien à rejoindre : seulement un départ, derrière soi.
    const free = home && !route
    if (!(canDetour || free) || detouring.current || !point) return
    detouring.current = true
    dueAt.current = null
    const { route: guided, track } = free ? guideOf({ geometry: [doorstep(), point], instructions: [], segments: [], crossings: [], distance_m: 0 }) : guideRef.current
    const request = free ? wayBack(doorstep(), point) : askedRequest()
    // Sur le chemin du retour, un écart se rattrape vers la porte, pas vers la
    // boucle qu'on a quittée.
    const homeward = home || Boolean(guided.home)
    setRerouting(homeward ? 'home' : true)
    const t0 = Date.now()
    // true : adopté ; false : pas de chemin ; 'moot' : revenu sur le tracé entre-temps.
    let outcome = false
    try {
      const found = await askDetour(point, { homeward, around, guided, request })
      if (!found) throw new Error(t('Aucun chemin'))
      // Revenu sur le tracé pendant le calcul : rien à changer. Sauf quand
      // c'est nous qui avons demandé le détour — là, le tracé n'est pas en
      // cause, c'est la rue devant qui est barrée.
      if (!forced && (overRef.current || strayCount.current < OFF_ROUTE_FIXES)) {
        outcome = 'moot'
        return
      }
      const next = spliceRoute(guided, found, track.cumulative[found.joinIndex] ?? 0, { home: homeward })
      if (around) {
        const [from, to] = spanOf(around)
        next.dodged = [...(guided.dodged ?? []), { name: around.name, line: lineBetween(guided.geometry, from, to) }]
        next.avoided = [...(guided.avoided ?? []), guided.geometry.filter((_, i) => track.cumulative[i] >= from - 5 && track.cumulative[i] <= to + 5)]
        setAvoided(next.distance_m - (track.total - lastOnAlong.current))
        clearTimeout(avoidedTimer.current)
        avoidedTimer.current = setTimeout(() => setAvoided(null), SPLIT_SHOWN_MS)
      }
      if (free) setBack({ route: next, request })
      adopt(next)
      if (home) {
        setHomeward({ grade: found.grade ?? null, metres: found.connectM })
        clearTimeout(homewardTimer.current)
        homewardTimer.current = setTimeout(() => setHomeward(null), SPLIT_SHOWN_MS)
      }
      outcome = true
      // La consigne s'affiche tout de suite, sans attendre le relevé suivant.
      const first = nextInstruction(next.instructions, 0, announced.current)
      setCurrent(first)
      upcomingStep.current = first
      refreshLockScreen(first, 0)
      // La première consigne est dite tout de suite, avec l'annonce : on ne la
      // répète pas au relevé suivant.
      acted.current.add(0)
      previewed.current.add(0)
      const { text, joined } = rerouteSpeech(next.instructions, found.connectM, { home: homeward, avoided: Boolean(around), speed: runSpeed() })
      if (joined) {
        previewed.current.add(1)
        if (rightAfter(followingStep(next.instructions, 0), runSpeed())) toldSoon.current.add(1)
      }
      proposed.current = { at: Date.now(), uturn: next.instructions[0]?.turn === 'uturn' }
      talk(text)
      haptic('pulseHaptic')
      onReroute?.(next)
      // Rentrer, c'est repartir : en pause, le chrono resterait figé et la voix
      // se tairait — voir `followRoute`.
      if (home && pausedKind.current) togglePause()
    } catch {
      if (home) {
        tellHome(free ? t('Pas de chemin sûr d’ici') : t('Pas de chemin sûr d\'ici : la boucle reste ton parcours.'))
        talk(free ? t('Je n’ai pas trouvé de chemin sûr pour rentrer d’ici.') : t('Je n\'ai pas trouvé de chemin sûr pour rentrer d\'ici. Je garde la boucle.'))
      } else if (around) {
        if (road.current) setRoadShown((road.current = { ...road.current, ready: false }))
        talk(t('Pas de chemin plus calme d’ici. Attention aux voitures.'))
      } else if (forced) {
        talk(t('Je n\'ai pas trouvé d\'autre chemin d\'ici. Le signalement est gardé pour les prochaines sorties.'))
      } else if (strayCount.current >= OFF_ROUTE_FIXES) {
        dueAt.current = Date.now() + REROUTE_RETRY_MS
        setRerouteDue(dueAt.current)
        // Une fois par écart : les essais suivants se font en silence, le
        // compte à rebours reste à l'écran. Redite toutes les trente secondes,
        // la phrase revenait plus de soixante fois de suite à qui continuait
        // hors du tracé — et une voix qui radote, on la coupe.
        if (!saidNoPath.current) {
          saidNoPath.current = true
          talk(t('Pas de chemin de retour trouvé d\'ici. Je réessaie dans un instant.'), { priority: false })
        }
      }
    } finally {
      diag.current.detours.push({ t: t0, m: Math.round(covered.current), ms: Date.now() - t0, outcome, forced, home, around: Boolean(around) })
      detouring.current = false
      setRerouting(false)
    }
  }

  /**
   * Rentrer au départ, tout de suite : une blessure, un orage, la nuit qui
   * tombe. La distance prévue ne compte plus ; le plus court chemin sûr jusqu'à
   * la porte remplace la fin de la boucle, et se guide comme un recalcul.
   */
  /** Le départ : celui du parcours, ou là où la course libre a commencé. */
  const doorstep = () => planned?.geometry[0] ?? origin.current

  const askedRequest = () => request

  /** Pourquoi « Rentrer » n'a rien changé : lu en pause, ou le temps d'y jeter un œil en courant. */
  function tellHome(text) {
    setHomeNote(text)
    clearTimeout(homewardTimer.current)
    homewardTimer.current = setTimeout(() => pausedKind.current || setHomeNote(null), SPLIT_SHOWN_MS)
  }

  /** En course libre, on change d'avis : plus de parcours, la sortie continue. */
  function stopHome() {
    setBack(null)
    setHomeward(null)
    adopt(null)
    upcomingStep.current = null
    onReroute?.(null)
  }

  function goHome() {
    const point = here.current
    if (!point) return
    const target = doorstep()
    if (!target) return
    if (haversine(point, target) <= HOME_NEAR_M) {
      tellHome(t('Tu es déjà au départ : termine quand tu veux.'))
      talk(t('Tu es déjà au départ.'))
      return
    }
    setHomeNote(null)
    detour(point, { forced: true, home: true })
  }

  /** Suit désormais `next` : le guidage repart de son début. */
  function adopt(next) {
    // Un nouveau chemin garde la séance devant soi ; « Rentrer » l'arrête.
    if (drill.current && drill.current.phase !== 'home') drill.current = workoutRun(next, drill.current.save())
    const g = guideOf(next)
    guideRef.current = g
    setGuide(g)
    // Le tracé a changé, et son arrivée avec : une approche en cours n'a plus
    // de sens.
    arrival.current = arrivalWatcher()
    farthest.current = 0
    pastEnd(null)
    arrivedShown.current = false
    fix.current = null
    lastFix.current = null
    lastOn.current = null
    stray.current = strayWatcher()
    astray.current = false
    missedStep.current = null
    setMissed(null)
    // Le nouveau tracé part de là où l'on est.
    fromStart.current = true
    strayCount.current = 0
    lastOnAlong.current = 0
    lastOnPoint.current = null
    announced.current = new Set()
    previewed.current = new Set()
    acted.current = new Set()
    onWatch.current = new Set()
    toldSoon.current = new Set()
    // Les distances des arrêts se comptent désormais sur le nouveau tracé.
    saidStops.current = new Set()
    lastStopSaid.current = {}
    road.current = null
    setRoadShown(null)
    setOffRoute(false)
    setRerouteDue(null)
    setCurrent(null)
    setProgress(null)
  }

  /**
   * La route passante qui arrive : un bandeau, une vibration, la voix — une fois par
   * passage. « Contourner » n'est proposé que si un chemin plus calme existe : on
   * le cherche d'abord, en silence.
   */
  async function warnRoad(point, along) {
    const { route: guided } = guideRef.current
    const seen = roadAhead(guided, along, sport)
    const next = drill.current?.phase === 'warm' && seen?.from_m > drill.current.from ? null : seen
    if (!next || next.from_m !== road.current?.from_m) setRoadShown((road.current = next))
    else return
    if (!next) return
    // Repérée par sa place : un recalcul change les distances, un second tour y repasse.
    const said = saidRoads.current.some((r) => next.mid && r.mid && haversine(r.mid, next.mid) < SAME_ROAD_M && covered.current - r.ran < CROSSING_REARM_M)
    saidRoads.current.push({ mid: next.mid, ran: covered.current })
    if (!said) haptic('warnHaptic')
    // La voix n'attend pas un téléphone qui relit ses rues : le bouton, lui, vient après.
    const answer = canDetour && !guided.home ? askDetour(point, { around: next }).catch(() => null) : Promise.resolve(null)
    const show = (found) => {
      if (found && road.current?.from_m === next.from_m && guideRef.current.route === guided) setRoadShown((road.current = { ...road.current, ready: true }))
      return found
    }
    const found = await Promise.race([answer.then(show), new Promise((done) => setTimeout(done, ROAD_WAIT_MS, null))])
    if (said || guideRef.current.route !== guided) return
    const where = { v1: distanceWords(next.metres), v2: distanceWords(next.length_m) }
    talk(
      found
        ? t('Route passante dans {v1}, sur {v2}. Touche « Contourner » pour l’éviter.', where)
        : t('Route passante dans {v1}, sur {v2}. Attention aux voitures.', where),
      { priority: false, keep: true },
    )
  }

  /** L'alerte de traversée : un bandeau, une vibration, et la voix si rien ne protège. */
  function warnCrossing(point) {
    // Repérées par leur position, pas par leur rang : un recalcul renumérote la
    // liste, et une traversée déjà signalée le serait deux fois. Mais une
    // position ne suffit pas : une boucle à tours, ou un « 8 » qui repasse par
    // la porte, recroise le même passage plus loin, et l'alerte s'y taisait au
    // second tour. Elle se réarme donc une fois `CROSSING_REARM_M` courus — la
    // distance courue, et non l'avancée sur le tracé, qui repart de zéro à
    // chaque recalcul.
    const ran = covered.current
    const upcoming = (guideRef.current.route?.crossings || [])
      .map((c) => ({ ...c, key: `${c.lon},${c.lat}`, d: haversine(point, [c.lon, c.lat]) }))
      .filter((c) => c.d < CROSSING_ALERT_M && ran - (warned.current.get(c.key) ?? -Infinity) >= CROSSING_REARM_M)
      .sort((a, b) => a.d - b.d)[0]

    if (!upcoming) return
    warned.current.set(upcoming.key, ran)
    setAlert(upcoming)
    haptic('warnHaptic')
    // À voix haute aussi : écran verrouillé, ni le bandeau ni la vibration
    // n'arrivent, et une route à 80 s'est traversée sans un mot (sortie du
    // 19 décembre 2026). Pas quand un virage au même endroit porte déjà le
    // « Attention », ni pour un passage protégé : en ville, la voix ne dirait
    // plus que ça.
    const told = guideRef.current.route.instructions?.some((s) => s.caution && haversine([s.lon, s.lat], [upcoming.lon, upcoming.lat]) < SAME_PLACE_M)
    if (!upcoming.protected && !told) {
      talk(t('Attention, traversée sans passage protégé dans {v1}.', { v1: distanceWords(upcoming.d) }), { priority: false, keep: true })
    }
    // Chaque alerte a ses huit secondes : le minuteur de la précédente, laissé
    // en place, effaçait celle-ci au bout de trois quand deux traversées se
    // suivaient de près.
    clearTimeout(alertTimer.current)
    alertTimer.current = setTimeout(() => setAlert(null), 8000)
  }

  /**
   * Le bilan de la sortie.
   *
   * Tout est lu dans les références, rien dans l'état affiché : l'arrivée
   * automatique part du rappel des positions, créé une fois pour toutes, où
   * `state` est resté celui du premier rendu — une sortie enregistrée à zéro
   * kilomètre. Le bouton, lui, aurait lu la bonne valeur ; la différence entre
   * les deux chemins est exactement le genre de piège que ce fichier évite
   * partout ailleurs avec des références.
   */
  const finish = (at = null) => {
    clearRun()
    const distance = at?.covered ?? covered.current
    const elapsed = at?.elapsed ?? movingSeconds()
    if (distance >= 100) {
      lockScreen.conclude(
        finishedState({ distanceM: distance, elapsedS: elapsed, climbM: measuredAscent().ascent, trail: trace.current.points, bike: sport === 'bike' }),
      )
    }
    // Allégée au dernier moment : pendant la sortie, la trace sert aussi à
    // reprendre, et un point tous les huit mètres y suffit. L'heure et
    // l'altitude de chaque point gardé suivent, rang pour rang.
    const kept = keptIndices(trace.current.points)
    mark(at?.arrived ? 'arrived' : 'stopped')
    onStop({
      distance,
      elapsed,
      arrived: Boolean(at?.arrived),
      trail: simplify(trace.current.points),
      trailT: kept.map((i) => trace.current.times[i]),
      trailAlt: kept.map((i) => trace.current.alts[i]),
      ...measuredAscent(),
      rerouted: wasRerouted(),
      splits: splits.current.slice(),
      spoken: journal.current.slice(),
      diag: diag.current,
      pausedS: pausedSeconds(),
    })
  }

  const bike = sport === 'bike'
  const moving = state.distance > 50 ? state.elapsed / (state.distance / 1000) : 0
  const along = progress?.along ?? 0
  const workout = drillView()
  const drilled = workout && workout.phase !== 'home'
  const remaining = drilled ? workout.leftM : route ? Math.max(0, (guide.route?.distance_m || 0) - along) : null
  // Sur le parcours prévu : un détour décale les distances du tracé suivi.
  const planAlong = along + (guide.route?.plan_offset_m ?? 0)
  const hasProfile = Boolean(route?.elevation_profile?.length > 1)
  const hasGuidance = Boolean(guide.route?.instructions?.length)
  const onTrack = Boolean(progress && !progress.offRoute)
  const rerouteIn = rerouteDue ? Math.max(0, Math.ceil((rerouteDue - Date.now()) / 1000)) : null
  const goingHome = Boolean(guide.route?.home)
  const canHome = canDetour || (!planned && Boolean(wayBack))

  // Le temps qu'il reste : à l'allure tenue depuis le départ tant qu'elle est
  // mesurée, à celle demandée au moteur avant. Sans l'une ni l'autre, rien —
  // une estimation tirée de cinquante mètres de course serait une invention.
  const perKm = moving > 0 ? moving : plannedPerKm(request, bike)
  const left = drilled ? workout.leftS : remaining !== null && perKm > 0 ? (remaining / 1000) * perKm : null

  // Ce que la carte montre du guidage. Au pas de 5 m : un rendu de plus par
  // relevé, toute la sortie, pour un trait qui bouge de moins d'un pixel.
  const working = workout?.phase === 'work'
  const shownAlong = Math.round((working ? drill.current.from : along) / 5) * 5
  // Raté, c'est lui qu'on montre encore, et pas le suivant.
  const turnAt = working
    ? null
    : missed
    ? Math.round(missed.dist_m / 5) * 5
    : onTrack && current && !NOT_A_TURN.has(current.step.turn) ? Math.round((along + current.remaining) / 5) * 5 : null
  // Écarté du parcours : des points mènent à l'endroit le plus proche où le retrouver.
  const astrayNow = Boolean(route && offRoute && !over)
  const rejoin = astrayNow && progress ? pointAt(guide.track, progress.along) : null
  const uturnAt = working ? drill.current.turnAlong(covered.current) : null
  const uturnShown = uturnAt === null ? null : Math.round(uturnAt / 5) * 5
  useEffect(() => {
    const uturn = uturnShown === null ? null : pointAt(guide.track, uturnShown)
    if (!document.hidden) onGuide?.({ along: shownAlong, turnAt, reports: activeReports(), rejoin, uturn })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownAlong, turnAt, uturnShown, noted, astrayNow, onGuide])

  // Le bandeau et « Signaler » se posent sur la carte ; sans elle, à leur place.
  const onMap = (node) => (stage ? createPortal(node, stage) : node)
  const nextStop = route && stops.find((s) => s.along > along)
  const ended = backHome || (over && guide.track.total - along <= END_M)
  const canEnd = backHome || asksEnd(paused)

  return (
    <div className="live">
      {onMap(
        <>
          <RunBanner
            guided={Boolean(route)}
            step={current}
            offRoute={offRoute}
            missed={Boolean(missed)}
            about={guessed}
            running={backRunning}
            turnBack={turnBack}
            over={!ended ? null : over ?? (planned ? 'arrived' : 'home')}
            onBlocked={turnBack ? () => report('closed', turnBack.point) : null}
            rerouting={rerouting}
            rerouteIn={canDetour ? rerouteIn : null}
            onReroute={canDetour ? () => detour() : null}
            hasGuidance={hasGuidance}
            waiting={!error && state.points === 0}
            lost={!error && lostSignal}
            paused={paused}
            note={homeNote}
            homeward={homeward}
            alert={alert}
            stop={nextStop && nextStop.along - along <= STOP_SHOWN_M ? { metres: nextStop.along - along, label: KINDS[nextStop.kind].label } : null}
            road={roadShown}
            onAvoid={roadShown?.ready ? () => detour(here.current, { forced: true, around: roadShown }) : null}
            avoided={avoided}
            noted={noted?.kind}
            onUndo={undoReport}
            drill={workout}
          />
          {/* Sans position, rien à signaler : le bandeau dit que le GPS cherche. */}
          {here.current && sheet !== 'report' && <ReportButton
              onOpen={() => {
                // L'endroit exact : le temps de choisir, on a couru cinquante mètres.
                spot.current = { point: here.current, line: onTrack ? streetLine(guide.route, along) : null, name: onTrack ? roadAt(guide.route, along) : null }
                setSheet('report')
              }}
            />}
        </>,
      )}

      {/* Un volet ne cache jamais « Terminer » : l'arrivée le referme. */}
      {sheet === 'report' && !canEnd ? (
        <ReportSheet
          road={onTrack ? roadAt(guide.route, along) : null}
          onReport={(kind) => {
            setSheet(null)
            report(kind, spot.current.point, spot.current)
          }}
          onClose={() => setSheet(null)}
        />
      ) : sheet === 'profile' && hasProfile && !canEnd ? (
        <ElevationSheet route={route} along={planAlong} onClose={() => setSheet(null)} />
      ) : (
        <>
          <RunStats
            bike={bike}
            state={state}
            moving={moving}
            left={left}
            remaining={remaining}
            paused={paused}
            // En rentrant, plus de tour à compter : on ne finit pas le troisième.
            laps={goingHome ? 1 : laps}
            lap={lapAt(route, planAlong)}
            split={splitShown}
            fromStart={!route && here.current && origin.current ? haversine(here.current, origin.current) : null}
            startedAt={wallStart.current}
            arrived={Boolean(ended)}
            oneWay={Boolean(route) && !goingHome && endsElsewhere(route.geometry)}
            tiles={tiles}
            drill={workout}
            line={workout ? <Frieze bars={workout.bars} now={workout.now} size="run" /> : <RouteLine route={guide.route} sport={sport} distance={state.distance} along={along} remaining={remaining} laps={goingHome ? 1 : laps} stops={stops} />}
          />
          {error && <div className="live__error">{error}</div>}
          {demo && <div className="live__wait" role="status">{t('Sortie simulée')}</div>}
          <RunControls
            paused={paused}
            onFinish={() => finish()}
            onProfile={hasProfile ? () => setSheet('profile') : null}
            onTogglePause={togglePause}
            onHome={canHome && !goingHome ? goHome : null}
            free={!planned && canHome}
            onStopHome={!planned && goingHome ? stopHome : null}
            homeBusy={Boolean(rerouting)}
            onArrived={canEnd ? () => finish(paused === 'end' || over === 'arrived' ? { arrived: true } : null) : null}
            here={here}
            distance={state.distance}
            elapsed={state.elapsed}
          />
        </>
      )}
    </div>
  )
}

/** La rue où l'on court, `along` mètres après le début du tracé ; `null` quand elle n'a pas de nom. */
function roadAt(route, along) {
  let end = 0
  return route?.segments?.find((s) => (end += s.length_m) >= along)?.road || null
}
