import { useEffect, useRef, useState } from 'react'
import useModal from './useModal'
import AskSheet from './AskSheet.jsx'
import Icon from './Icon.jsx'
import { Segmented } from './Controls.jsx'
import { InfoButton } from './Explain.jsx'
import { climbBand, reliefBadge } from './explain'
import { reliefHintOnDevice } from './engine/client'
import { pace } from './format'
import NumberSheet from './NumberSheet.jsx'
import PaceSheet from './PaceSheet.jsx'
import { ForbidSign, GroundPic, ReliefPic, ShapePic, SidePic, SpeedSign, WalkSign } from './Pictos.jsx'
import PlusTag from './PlusTag.jsx'
import { minutes } from './runFormat'
import { fromKm, paceLabel, speedIn, speedLabel, unitLabel, units } from './units'

import { t, tn, dec } from './i18n'
export const SPORTS = [
  { key: 'run', label: 'Course', icon: 'run' },
  { key: 'bike', label: 'Vélo', icon: 'bike' },
]

// Le vocabulaire du terrain change avec le sport : « sentier » à pied, « VTT »
// à vélo. Le moteur, lui, reçoit la même valeur.
export const TERRAINS = {
  run: [
    { key: 'road', label: 'Route', icon: 'road', sub: 'Rues et routes goudronnées' },
    { key: 'mixed', label: 'Mixte', icon: 'forest', sub: 'Routes et chemins mêlés' },
    { key: 'trail', label: 'Sentier', icon: 'mountain', sub: 'Chemins et sentiers, loin des voitures' },
  ],
  bike: [
    { key: 'road', label: 'Route', icon: 'road', sub: 'Routes goudronnées' },
    { key: 'mixed', label: 'Mixte', icon: 'forest', sub: 'Routes et chemins roulants' },
    { key: 'trail', label: 'VTT', icon: 'mountain', sub: 'Chemins et sentiers, loin des voitures' },
  ],
}

// Les cibles de `engine/service.js`, en mètres de montée par kilomètre : ce
// que dit aussi « Comprendre le relief » (`explain.js`).
export const RELIEFS = [
  { key: 'flat', label: 'Plat', icon: 'flat', sub: 'Le moins de montée possible · vers 3 m/km' },
  { key: 'rolling', label: 'Vallonné', icon: 'rolling', sub: 'Un peu de relief · vers 10 m/km' },
  { key: 'hilly', label: 'Côtes', icon: 'hilly', sub: 'Les montées recherchées · 20 m/km et plus' },
]

export const MOMENTS = [
  { key: 'auto', label: 'Auto' },
  { key: 'day', label: 'Jour' },
  { key: 'night', label: 'Nuit' },
]

/**
 * Le côté où partir : vers la forêt plutôt que vers la zone commerciale, dos au
 * vent du retour, du côté où l'on n'est pas allé hier. Une boucle part « vers le
 * nord » quand son centre de gravité tombe à moins de 45° du nord — la direction
 * que disent les cartes. « Auto » les répartit tout autour du départ, comme
 * avant ; `deg` est le cap envoyé au moteur (`heading`).
 */
export const DIRECTIONS = [
  { key: 'auto', label: 'Auto' },
  { key: 'N', label: 'N', title: 'Nord', toward: 'vers le nord', deg: 0 },
  { key: 'NE', label: 'NE', title: 'Nord-est', toward: 'vers le nord-est', deg: 45 },
  { key: 'E', label: 'E', title: 'Est', toward: "vers l'est", deg: 90 },
  { key: 'SE', label: 'SE', title: 'Sud-est', toward: 'vers le sud-est', deg: 135 },
  { key: 'S', label: 'S', title: 'Sud', toward: 'vers le sud', deg: 180 },
  { key: 'SO', label: 'SO', title: 'Sud-ouest', toward: 'vers le sud-ouest', deg: 225 },
  { key: 'O', label: 'O', title: 'Ouest', toward: "vers l'ouest", deg: 270 },
  { key: 'NO', label: 'NO', title: 'Nord-ouest', toward: 'vers le nord-ouest', deg: 315 },
]

// Le moteur accepte de deux à dix tours, d'au moins 1,5 km chacun
// (`MIN_LAP_M`) : en dessous, ce n'est plus une boucle mais de la piste.
export const MAX_LAPS = 10

/** La direction choisie, ou `null` pour « Auto » et une valeur inconnue. */
export const directionOf = (key) => DIRECTIONS.find((d) => d.key === key && d.deg !== undefined) ?? null

// Nombre d'itinéraires proposés : quatre choix qui se voient d'un coup, plutôt
// que six dans un menu. Un 8, un 12 ou un 16 choisi avant reste tel quel, et
// « Recherche » le montre (`AccountPlan.jsx`). À vingt, le moteur trace plus de
// polygones (`wideSettings`).
export const COUNTS = [
  { key: 3, label: '3' },
  { key: 5, label: '5' },
  { key: 10, label: '10' },
  { key: 20, label: '20' },
]

// Plafonds par sport — au-delà, l'extrait de carte à télécharger devient
// démesuré. Le backend applique les mêmes limites.
export const MAX_KM = { run: 60, bike: 250 }
// Les vitesses que le moteur accepte, en km/h : à pied, de 20:00 à 2:30 au kilomètre.
export const KMH = { run: [3, 24], bike: [5, 60] }
export const MIN_KM = 0.5
export const MAX_MIN = 900
export const MIN_MIN = 10

/**
 * Les distances de course, au mètre près.
 *
 * Un semi ne fait pas « environ 21 km » : il fait 21,0975 km, et préparer
 * l'épreuve demande de courir cette distance-là, pas une approximation. Les
 * choisir resserre aussi la tolérance (voir `PRECISE_TOLERANCE`) : une boucle
 * à ±10 % d'un marathon, c'est quatre kilomètres d'écart.
 */
export const RACES = [
  { key: '5k', km: 5, label: '5 km' },
  { key: '10k', km: 10, label: '10 km' },
  { key: 'semi', km: 21.0975, label: 'Semi', detail: '21,097 km' },
  { key: 'marathon', km: 42.195, label: 'Marathon', detail: '42,195 km' },
]

/**
 * À vélo, les distances qu'on se donne : la sortie courte, la demi-journée, la
 * centaine. Le panneau proposait les distances de course — un « Semi » à vélo.
 * Ce ne sont pas des épreuves au mètre près : elles ne resserrent pas la
 * tolérance.
 */
export const RIDES = [25, 50, 75, 100]

/** La distance de course qui correspond, à dix mètres près. */
export const raceOf = (km) => RACES.find((r) => Math.abs(r.km - km) < 0.01) ?? null

/**
 * Les durées qu'on se donne vraiment : la demi-heure de semaine, les
 * trois quarts d'heure, l'heure, et la sortie longue. Composer 1 h 30 au pas de
 * cinq minutes demandait dix-huit appuis. À vélo, on part plus longtemps : une
 * demi-heure n'y fait pas une sortie, et trois heures demandaient douze appuis.
 */
export const DURATIONS = { run: [30, 45, 60, 90], bike: [60, 90, 120, 180] }

/**
 * Ce qu'on peut refuser de croiser.
 *
 * Deux cases, et pas dix : chacune doit répondre à une gêne qu'on a vraiment
 * eue — les cent mètres de dénivelé avalés dans un escalier, le chemin noir à
 * dix-huit heures en décembre. Les clés sont celles de `AVOIDS`, dans
 * `engine/weights.js` — sauf la dernière, « Boucles déjà courues », qui n'est
 * pas une rue : on la demandait pour changer de chemin sans changer de départ.
 *
 * Il y en avait une troisième, « Grands axes » : la départementale sans
 * trottoir. Elle disait la même chose que l'ancien réglage « Sûr », avec le même critère — une
 * route à 80 sans trottoir ni accotement —, et personne ne voyait la
 * différence entre les deux. Il l'a absorbée (voir `toRequest`).
 *
 * Ce qui manque à cette liste, et qu'aucune donnée ne donne : le portail fermé
 * et le chantier d'hier. Ceux-là ne s'évitent qu'une fois vus — c'est ce que
 * fait le bouton « Signaler » pendant la sortie.
 */
export const AVOIDABLE = [
  { key: 'steps', label: 'Escaliers', hint: 'Les volées de marches', sport: 'run' },
  // Un feu n'arrête pas un coureur qui passe au vert, mais il casse la foulée et
  // coupe le rythme : c'est l'évitement le plus demandé à vélo comme à pied.
  { key: 'lights', label: 'Feux tricolores', hint: 'Les traversées à feux, évitées quand un détour existe' },
  { key: 'unlit', label: 'Rues non éclairées', hint: 'Seulement celles données comme telles' },
  // Pas une rue mais un souvenir : les sorties passées depuis ce départ, à
  // peu près de cette longueur, passent après les boucles neuves (`ranFrom`).
  { key: 'known', label: 'Boucles déjà courues', hint: 'Elles passent après celles jamais courues d’ici' },
]

export const DEFAULTS = {
  sport: 'run',
  mode: 'distance',
  distance_km: 10,
  duration_min: 60,
  surface: 'mixed',
  elevation: 'rolling',
  // Un D+ visé, en mètres — « environ 150 m » —, à la place des trois tuiles.
  climb_m: null,
  // Ce D+ est une limite, « au plus », et non une visée.
  climb_most: false,
  // « Entre 10 et 12 km » : les deux bouts, `distance_km` au milieu.
  range_km: null,
  safety: 'safe',
  time_of_day: 'auto',
  pace_sec_per_km: 390,
  speed_kmh: 20,
  speedUnit: 'pace',
  count: 5,
  // Ce qu'on refuse de croiser. Vide par défaut : chaque évitement rallonge
  // les boucles, et l'imposer à qui ne l'a pas demandé serait décider à sa
  // place — un escalier est parfois le raccourci qu'on cherche.
  avoid: [],
  // Pistes, chemins et allées d'abord, la route quand il le faut — voir
  // `engine/weights.js`. Coché par défaut : c'est ce qu'on cherche en sortant
  // courir, et la sécurité seule ne départageait pas une piste d'une rue à 30.
  carfree: true,
  // Distance exacte : ±2,5 % au lieu de ±10 %. Réservé à qui vise une distance
  // précise — plus c'est serré, moins il y a de boucles qui conviennent.
  precise: false,
  // Tout autour du départ : imposer un côté, c'est renoncer aux meilleures
  // boucles des trois autres.
  direction: 'auto',
  // Le moteur choisit, et le nombre de tours proposé quand on en demande.
  form: 'auto',
  laps: 2,
  // Sert seulement à estimer les calories d'une sortie (onglet compte).
  weight_kg: 70,
  // Les filtres retirés du panneau (`OPTIONAL_FILTERS`). Vide : tout s'affiche,
  // comme avant que le choix existe.
  hiddenFilters: [],
}

/**
 * Les filtres qu'on peut retirer du panneau, depuis « Mon compte › Accueil ».
 *
 * Qui court toujours sur la route, sans jamais toucher au cap, fait défiler
 * Terrain et Direction à chaque sortie pour atteindre « Rechercher ». La
 * longueur et l'allure ne sont pas dans la liste : sans elles, aucune
 * recherche n'a de sens.
 *
 * Un filtre masqué revient à sa valeur par défaut (`reset`), et la case le dit
 * (`fixed`). Le garder sur la valeur choisie avant de le masquer, c'était
 * chercher des boucles « Sentier » sans plus jamais voir le mot nulle part.
 * Seule l'activité garde la sienne : un cycliste qui masque le choix veut rester
 * à vélo, et le bouton Filtres le dit en km/h.
 */
export const OPTIONAL_FILTERS = [
  { key: 'sport', label: 'Activité', hint: 'Course ou vélo.', fixed: "L'activité du moment est gardée." },
  {
    key: 'terrain',
    label: 'Terrain',
    hint: 'Route, mixte ou sentier, et les voies sans voitures.',
    fixed: 'Mixte, voies sans voitures d’abord.',
    reset: { surface: DEFAULTS.surface, carfree: DEFAULTS.carfree },
  },
  {
    key: 'relief',
    label: 'Relief',
    hint: 'Plat, vallonné, côtes, ou un D+ précis.',
    fixed: 'Vallonné.',
    reset: { elevation: DEFAULTS.elevation, climb_m: null, climb_most: false },
  },
]

// Ce que « Réinitialiser » ne touche pas : ce qui ne se règle pas dans cette page. Il remettait à 5 les douze propositions choisies là-bas,
// et aurait réaffiché les filtres masqués.
const KEPT_ON_RESET = [
  'sport',
  'weight_kg',
  'height_cm',
  'weekly_km',
  'time_of_day',
  'side',
  'count',
  'hiddenFilters',
  // La longueur et l'allure se règlent sur l'accueil.
  'mode',
  'distance_km',
  'duration_min',
  'range_km',
  'precise',
  'pace_sec_per_km',
  'pace_auto',
  'speed_kmh',
  'speedUnit',
]

// Le D+ visé : au-delà, le moteur refuse (`normalizeRequest`).
export const MAX_CLIMB = 5000

/** Dix mètres en bas, cinquante en montagne : comme la distance, le pas suit la valeur. */
function climbStep(m) {
  if (m < 200) return 10
  if (m < 500) return 25
  return 50
}

// Ce qu'on accepte de courir, en lettres : les valeurs que lit le moteur.
const GRADES = [
  { key: 'strict', letters: ['A'], title: 'Seulement les A' },
  { key: 'safe', letters: ['A', 'B'], title: 'Les A et les B' },
  { key: 'standard', letters: ['A', 'B', 'C'], title: 'Toutes les notes' },
]

export const FORMS = [
  { key: 'auto', label: 'Peu importe', said: 'Lacet choisit ce qui marche le mieux d’ici.' },
  { key: 'loop', label: 'Une boucle', said: 'D’une traite, sans repasser au départ.' },
  { key: 'stretched', label: 'Étirée', said: 'Une boucle qui part plus loin avant de revenir.' },
  { key: 'eight', label: 'Deux boucles', said: 'Deux boucles différentes : tu repasses au départ au milieu.' },
  { key: 'clover', label: 'Trois boucles', said: 'Trois boucles différentes : tu repasses deux fois au départ.' },
  { key: 'laps', label: 'Des tours', said: 'La même boucle, plusieurs fois.' },
]

const SIGN_NAMES = { steps: 'Escaliers', lights: 'Feux rouges', unlit: 'Rues sans éclairage', known: 'Boucles déjà courues' }

/** La forme de la boucle, dessinée depuis le départ. */
function FormSheet({ value, laps, onApply, onClose }) {
  const [form, setForm] = useState(value)
  const [n, setN] = useState(laps)
  return (
    <AskSheet title={t('Forme')} caption={t('comment la boucle se dessine')} onAct={() => onApply({ form, laps: n })} onClose={onClose}>
      <div className="signs signs--3" role="radiogroup" aria-label={t('Forme')}>
        {FORMS.map((f) => (
          <button key={f.key} role="radio" aria-checked={form === f.key} onClick={() => setForm(f.key)}>
            <ShapePic form={f.key} laps={n} /><b>{t(f.label)}</b>
          </button>
        ))}
      </div>
      <div className="signs__say">
        <p>{t(FORMS.find((f) => f.key === form)?.said)}</p>
        {form === 'laps' && (
          <div className="rounds">
            <button onClick={() => setN(n - 1)} disabled={n <= 2} aria-label={t('Un tour de moins')}><Icon name="minus" size={19} /></button>
            <b>{t('{n} tours', { n })}</b>
            <button onClick={() => setN(n + 1)} disabled={n >= MAX_LAPS} aria-label={t('Un tour de plus')}><Icon name="plus" size={19} /></button>
          </div>
        )}
      </div>
    </AskSheet>
  )
}

/** Ce qu'on refuse de croiser, en panneaux ; et la porte des zones et des passages signalés. */
function AvoidSheet({ value, sport, zones, reports, onZones, onReports, onApply, onClose }) {
  const [avoid, setAvoid] = useState(value ?? [])
  const toggle = (key) => setAvoid((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]))
  return (
    <AskSheet title={t('À éviter')} caption={t('quand un autre chemin existe')} onAct={() => onApply({ avoid })} onClose={onClose}>
      <div className="signs">
        {AVOIDABLE.filter((a) => !a.sport || a.sport === sport).map((a) => (
          <button key={a.key} aria-pressed={avoid.includes(a.key)} onClick={() => toggle(a.key)}>
            <ForbidSign name={a.key} on={avoid.includes(a.key)} /><b>{t(SIGN_NAMES[a.key])}</b>
          </button>
        ))}
      </div>
      {(onZones || onReports) && (
        <div className="goto">
          {onZones && <button onClick={onZones}><Icon name="zone" size={22} /><b>{t('Mes zones')}</b><PlusTag /><span>{zones ? tn('{n} zone', '{n} zones', zones, { n: zones }) : t('Aucune')}</span><Icon name="chevronRight" size={18} /></button>}
          {onReports && <button onClick={onReports}><Icon name="warning" size={22} /><b>{t('Passages signalés')}</b><span>{reports || t('Aucun')}</span><Icon name="chevronRight" size={18} /></button>}
        </div>
      )}
    </AskSheet>
  )
}

/**
 * Ce qui change le tracé : l'activité, le terrain, le relief, ce qu'on accepte
 * et ce qu'on évite. Des images à la place des mots, et tout sur un écran.
 *
 * `onTry` fait l'essai rapide de ces réglages (`tryWishes`, `engine/service.js`) :
 * le bouton dit alors combien de boucles attendent, ou ce qui marcherait à la place.
 */
export default function FiltersSheet({
  value,
  origin = null,
  learned = null,
  history = [],
  zones = 0,
  reports = 0,
  journey = false,
  onTry = null,
  onSide = null,
  onZones = null,
  onReports = null,
  onKeep = null,
  onApply,
  onClose,
}) {
  const [draft, setDraft] = useState(value)
  const [asking, setAsking] = useState(null)
  const panel = useModal(onClose)
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }))
  const apply = (patch) => {
    set(patch)
    setAsking(null)
  }
  const isBike = draft.sport === 'bike'
  const speed = isBike || draft.speedUnit === 'speed'
  const km = expectedKm(draft)
  const climbing = draft.climb_m != null
  const terrains = TERRAINS[draft.sport] ?? TERRAINS.run
  // Le D+ possible autour du départ, lu sur les tuiles déjà gardées : ce qui
  // tient à peine ici est grisé avant d'être choisi.
  const [reachable, setReachable] = useState(null)
  const originLat = origin?.lat
  const originLon = origin?.lon
  useEffect(() => {
    if (originLat == null) return undefined
    let live = true
    reliefHintOnDevice({ lat: originLat, lon: originLon, distance_km: km })
      .then((v) => live && setReachable(v))
      .catch(() => live && setReachable(null))
    return () => {
      live = false
    }
  }, [originLat, originLon, km])

  // L'essai rapide attend que les doigts s'arrêtent, et sa réponse ne vaut que
  // pour les réglages qui l'ont demandée.
  const [trial, setTrial] = useState(null)
  const tryRef = useRef(onTry)
  tryRef.current = onTry
  const key = JSON.stringify(draft)
  useEffect(() => {
    setTrial(null)
    if (!tryRef.current) return undefined
    let live = true
    const timer = setTimeout(() => {
      tryRef.current(JSON.parse(key))
        .then((v) => live && setTrial(v))
        .catch(() => {})
    }, 600)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [key])
  const rare = trial?.count === 0
  const found = trial ? Math.min(trial.count, draft.count ?? 5) : 0

  const shown = (name) => !(draft.hiddenFilters ?? []).includes(name)
  const perKm = (r) => Math.max(10, Math.round((CLIMB_PER_KM[r] * km) / 10) * 10)
  const unlikely = (relief) => reliefBadge(relief, reachable) === t('Peu probable')
  const [low, high] = climbing ? climbBand(draft.climb_m, km, draft.climb_most).map(Math.round) : []
  const climbTo = (d) => {
    const step = climbStep(draft.climb_m + (d > 0 ? 0 : -0.001))
    set({ climb_m: round(clamp(draft.climb_m + d * step, 0, MAX_CLIMB), step) })
  }
  const side = directionOf(draft.direction)
  const form = FORMS.find((f) => f.key === draft.form) ?? FORMS[0]
  const avoided = (draft.avoid ?? []).filter((k) => k !== 'steps' || !isBike)
  const pair = avoided.length ? avoided.slice(0, 2) : isBike ? ['lights', 'unlit'] : ['steps', 'lights']

  return (
    <div className="modal modal--page">
      <div className="modal__panel filters" ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('Filtres')}>
        <div className="modal__head">
          <button onClick={onClose} aria-label={t('Fermer les filtres')}><Icon name="close" size={23} /></button>
          <h2>{t('Filtres')}</h2>
          <button
            className="modal__reset"
            onClick={() => setDraft({ ...DEFAULTS, ...Object.fromEntries(KEPT_ON_RESET.map((k) => [k, draft[k] ?? DEFAULTS[k]])) })}
          >{t('Réinitialiser')}</button>
        </div>

        <div className="modal__body">
          {shown('sport') && (
            <Segmented
              options={SPORTS.map((s) => ({ key: s.key, title: t(s.label), label: <><Icon name={s.icon} size={20} />{t(s.label)}</> }))}
              value={draft.sport}
              onChange={(sport) =>
                set({
                  ...asSport(draft, sport),
                  speedUnit: sport === 'bike' ? 'speed' : 'pace',
                  distance_km: Math.min(draft.distance_km, MAX_KM[sport]),
                  range_km: null,
                })
              }
            />
          )}

          {shown('terrain') && (
            <section>
              <header><h3>{t('Terrain')}</h3><span>{t(terrains.find((o) => o.key === draft.surface)?.sub)}</span><InfoButton topic="terrain" sport={draft.sport} /></header>
              <div className="pics" role="radiogroup" aria-label={t('Terrain')}>
                {terrains.map((o) => (
                  <button key={o.key} role="radio" aria-checked={draft.surface === o.key} data-autofocus={draft.surface === o.key || undefined} onClick={() => set({ surface: o.key })}>
                    <GroundPic surface={o.key} /><b>{t(o.label)}</b>
                  </button>
                ))}
              </div>
            </section>
          )}

          {shown('relief') && !journey && (
            <section>
              <header>
                <h3>{t('Relief')}</h3>
                <span>{climbing ? (draft.climb_most ? t('{n} m, pas plus', { n: draft.climb_m }) : t('entre {a} et {b} m', { a: low, b: high })) : t('pour {n} {unit}', { n: formatDistance(Math.round(km * 10) / 10), unit: unitLabel() })}</span>
                <InfoButton topic="relief" sport={draft.sport} />
                <button className="filters__switch" onClick={() => set(climbing ? { climb_m: null, climb_most: false } : { climb_m: perKm(draft.elevation) })}>{climbing ? t('À peu près') : t('D+ précis')}</button>
              </header>
              {climbing ? (
                <>
                  <div className="precise">
                    <button onClick={() => climbTo(-1)} disabled={draft.climb_m <= 0} aria-label={t('Diminuer')}><Icon name="minus" size={22} /></button>
                    <label>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={t('m de D+')}
                        value={draft.climb_m}
                        onChange={(e) => set({ climb_m: clamp(Number(e.target.value.replace(/\D/g, '')) || 0, 0, MAX_CLIMB) })}
                      />
                      <span>{t('m de D+')}</span>
                    </label>
                    <button onClick={() => climbTo(1)} disabled={draft.climb_m >= MAX_CLIMB} aria-label={t('Augmenter')}><Icon name="plus" size={22} /></button>
                  </div>
                  <Segmented
                    options={[{ key: 'about', label: t('Environ') }, { key: 'most', label: t('Au plus') }]}
                    value={draft.climb_most ? 'most' : 'about'}
                    onChange={(v) => set({ climb_most: v === 'most' })}
                  />
                </>
              ) : (
                <div className="pics pics--relief" role="radiogroup" aria-label={t('Relief')}>
                  {RELIEFS.map((o) => (
                    <button key={o.key} role="radio" aria-checked={draft.elevation === o.key} data-rare={unlikely(o.key) || undefined} onClick={() => set({ elevation: o.key, climb_m: null, climb_most: false })}>
                      <ReliefPic relief={o.key} /><b>{t(o.label)}</b>
                      <small>{unlikely(o.key) ? t('peu probable') : o.key === 'hilly' ? t('{n} m et +', { n: perKm(o.key) }) : `≈ ${perKm(o.key)} m`}</small>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          <div className="filters__rows">
            {shown('terrain') && (
              <button className="toggle" role="switch" aria-checked={draft.carfree !== false} onClick={() => set({ carfree: draft.carfree === false })}>
                <WalkSign /><span><b>{t('Sans voitures d’abord')}</b><small>{t('pistes, chemins, allées')}</small></span><i />
              </button>
            )}
            <div className="toggle">
              <SpeedSign /><span><b>{t('Notes')}</b><small>{t('acceptées')}</small></span>
              <Segmented
                options={GRADES.map((g) => ({ key: g.key, title: t(g.title), label: <span className="filters__grades">{g.letters.map((l) => <i key={l} className={`grade grade--${l}`}>{l}</i>)}</span> }))}
                value={draft.safety ?? 'safe'}
                onChange={(safety) => set({ safety })}
              />
            </div>
          </div>

          {!journey && (
            <div className="trio">
              <button onClick={() => onSide?.(draft)}><SidePic deg={side?.deg ?? null} /><span>{t('Direction')}</span><b>{side ? t(side.title) : t('Partout')}</b></button>
              <button onClick={() => setAsking('form')}><ShapePic form={form.key} laps={draft.laps ?? 2} size={44} /><span>{t('Forme')}</span><b>{form.key === 'laps' ? t('{n} tours', { n: draft.laps ?? 2 }) : t(form.label)}</b></button>
              <button onClick={() => setAsking('avoid')}><i className="trio__pair">{pair.map((k) => <ForbidSign key={k} name={k} on={avoided.includes(k)} size={38} />)}</i><span>{t('À éviter')}</span><b>{avoided.length ? t('{n} choix', { n: avoided.length }) : t('Rien')}</b></button>
            </div>
          )}

          {/* La longueur et l'allure sont sur l'accueil ; devant des boucles, on les
              change d'ici sans y revenir. */}
          <div className="goto">
            {!journey && <button onClick={() => setAsking('number')}><Icon name="ruler" size={22} /><b>{draft.mode === 'duration' ? t('Durée') : t('Distance')}</b><span>{draft.mode === 'duration' ? minutes(draft.duration_min) : `${draft.range_km ? draft.range_km.map(formatDistance).join('–') : formatDistance(draft.distance_km)} ${unitLabel()}`}</span><Icon name="chevronRight" size={18} /></button>}
            <button onClick={() => setAsking('pace')}><Icon name={isBike ? 'bike' : 'run'} size={22} /><b>{t('Ton rythme')}</b><span>{speed ? `${formatKm(Math.round(speedIn(draft.speed_kmh) * 10) / 10)} ${speedLabel()}` : `${pace(draft.pace_sec_per_km)} ${paceLabel()}`}</span><Icon name="chevronRight" size={18} /></button>
            {onKeep && !journey && <button onClick={() => onKeep(draft)}><Icon name="heart" size={22} /><b>{t('Garder cette recherche')}</b></button>}
          </div>
        </div>

        <div className="modal__foot">
          {rare && (
            <div className="rare">
              <p><b>{t('Peu probable ici')}</b>{!journey && <span>{t('au mieux +{n} m', { n: trial.closest.climb_m })}</span>}</p>
              {trial.nearby.length > 0 && (
                <div>
                  {trial.nearby.slice(0, 2).map((n) => {
                    const ground = n.surface !== draft.surface
                    const to = ground ? terrains.find((o) => o.key === n.surface) : RELIEFS.find((o) => o.key === n.elevation)
                    const count = Math.min(n.count, draft.count ?? 5)
                    return (
                      <button key={to.key} onClick={() => set(ground ? { surface: n.surface } : { elevation: n.elevation, climb_m: null, climb_most: false })}>
                        <Icon name={to.icon} size={21} /><span><b>{t(to.label)}</b><small>{tn('{n} boucle', '{n} boucles', count, { n: count })}</small></span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}
          <button className={`btn btn--big ${rare ? '' : 'btn--primary'}`} onClick={() => onApply(draft)}>
            {rare ? t('Voir les plus proches') : journey ? t('Trouver mon trajet') : found ? tn('Voir {n} boucle', 'Voir {n} boucles', found, { n: found }) : t('Trouver ma boucle')}
          </button>
        </div>
      </div>
      {asking === 'form' && <FormSheet value={form.key} laps={draft.laps ?? 2} onApply={apply} onClose={() => setAsking(null)} />}
      {asking === 'avoid' && <AvoidSheet {...{ value: draft.avoid, sport: draft.sport, zones, reports, onReports }} onZones={onZones} onApply={apply} onClose={() => setAsking(null)} />}
      {asking === 'number' && <NumberSheet params={draft} onChange={apply} onClose={() => setAsking(null)} />}
      {asking === 'pace' && <PaceSheet {...{ params: draft, history, learned }} onChange={apply} onClose={() => setAsking(null)} />}
    </div>
  )
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
// `Math.round(42.295 / 0.1) * 0.1` rend 42.300000000000004 : la division puis
// la multiplication en binaire ne retombent pas sur le compte. Trois décimales
// — le mètre — suffisent à une distance de course, et referment la parenthèse.
export const round = (v, step) => Number((Math.round(v / step) * step).toFixed(3))

/**
 * « 10 » plutôt que « 10.0 », « 10,5 » quand la décimale compte, et
 * « 21,098 » quand on a saisi une distance au mètre près.
 */
/** Une distance de la demande (en km), dans l'unité affichée : au centième en miles. */
export const formatDistance = (kmValue) =>
  formatKm(units() === 'mi' ? Math.round(fromKm(kmValue) * 100) / 100 : kmValue)

export function formatKm(v) {
  const rounded = Number(Number(v).toFixed(3))
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', dec())
}

/**
 * L'allure suit-elle celle des sorties ? Oui tant qu'on ne l'a pas réglée : celle
 * d'une installation d'avant ce choix, restée à sa valeur de départ, aussi.
 */
export const followsRuns = (p) => p.pace_auto ?? p.pace_sec_per_km === DEFAULTS.pace_sec_per_km

/** Passer à ce sport. La vitesse d'une course réglée en km/h ne reste pas au vélo. */
export const asSport = (p, sport) =>
  sport === 'bike' && p.sport !== 'bike' && p.speedUnit === 'speed' ? { sport, speed_kmh: DEFAULTS.speed_kmh } : { sport }

/** Le temps au kilomètre effectivement envoyé au moteur. */
export function secondsPerKm(params) {
  return params.sport === 'bike' || params.speedUnit === 'speed'
    ? 3600 / params.speed_kmh
    : params.pace_sec_per_km
}

export function estimateKm(params) {
  return (params.duration_min * 60) / secondsPerKm(params)
}

// La montée qu'on vise par kilomètre pour chaque relief (`engine/service.js`), et
// ce que chaque mètre par kilomètre ajoute au temps à pied : +2 % sur du plat,
// +7 % vallonné, +13 % en côtes, comme mesuré sur 37 boucles tracées.
export const CLIMB_PER_KM = { flat: 3, rolling: 10, hilly: 20 }
const SLOPE_COST = 0.0065

/** La montée attendue, en mètres, pour cette longueur : celle qu'on a chiffrée, sinon celle du relief. */
export const expectedClimb = (p, km) => (p.climb_m ?? (CLIMB_PER_KM[p.elevation] ?? 0) * km)

/** La distance que donneront ces réglages : montée comprise quand on a choisi une durée. */
export function expectedKm(p) {
  if (p.mode === 'distance') return p.distance_km
  const flat = estimateKm(p)
  if (p.sport === 'bike') return flat
  return p.climb_m != null ? Math.max(0.5, flat - SLOPE_COST * p.climb_m) : flat / (1 + SLOPE_COST * (CLIMB_PER_KM[p.elevation] ?? 0))
}

/** Le temps, en minutes, que prendra une sortie de cette longueur avec ces réglages. */
export const expectedMinutes = (p, km = expectedKm(p)) =>
  ((km + (p.sport === 'bike' ? 0 : SLOPE_COST * expectedClimb(p, km))) * secondsPerKm(p)) / 60
