/**
 * « En course », dans Mon compte : la voix, l'écran, ce que Lacet fait tout
 * seul et le contact d'urgence. Chaque page montre ce qu'elle règle — la phrase
 * qu'on entendra, l'écran qu'on verra, le message qui partira — au lieu de le
 * décrire. Lus au départ d'une sortie (`LiveRun.jsx`).
 */
import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import { Choice, Block, Note, Switch } from './AccountParts.jsx'
import { AutoPic, SosPic } from './AccountPics.jsx'
import { PickRow } from './Prefs.jsx'
import { LIVE_TILES, liveTile, tileKeys } from './RunPanel.jsx'
import { isAndroid } from './android'
import { arrivalText, departureText } from './contact'
import { km, unitWords } from './format'
import { isNative } from './platform'
import { milestoneParts, milestoneSpeech, spoken } from './runFormat'
import { load, save } from './storage'
import { useStored } from './useStored'
import { unitLabel, unitM } from './units'
import { offeredVoices, preview, voiceSettings } from './voice'
import { lang, locale, t, useLang } from './i18n'

const WHEN = () => [
  { key: 1, label: t('Chaque {v1}', { v1: unitLabel() }) },
  { key: 2, label: t('Tous les 2 {v1}', { v1: unitLabel() }) },
  { key: 0, label: t('Jamais') },
]
const LEADS = [{ key: 'early', label: 'Tôt' }, { key: 'normal', label: 'Moyen' }, { key: 'late', label: 'Tard' }]
const VOLUMES = [{ key: 'low', label: 'Faible' }, { key: 'medium', label: 'Moyen' }, { key: 'high', label: 'Fort' }]
const RATES = [{ key: 'slow', label: 'Lent' }, { key: 'normal', label: 'Normal' }, { key: 'fast', label: 'Rapide' }]
// Ce que devient la musique le temps d'une phrase.
const MUSIC = [{ key: 'duck', label: 'Baisse' }, { key: 'pause', label: 'Se met en pause' }]
const REMINDERS = () => [0, 5, 10, 15, 30].map((n) => ({ key: n, label: n ? t('Toutes les {n} min', { n }) : t('Jamais') }))

// La sortie d'exemple : le quatorzième kilomètre d'une sortie à 7 min/km, un peu
// plus vite que prévu. Assez loin pour que tous les morceaux aient du sens.
const EXAMPLE = { done: 14, each: 395, average: 421, planned: 430 }
const example = () => {
  const { done, each, average, planned } = EXAMPLE
  const travelled = done * unitM()
  return milestoneParts({ done, each, planned, travelled, elapsed: (average * travelled) / 1000 })
}

/**
 * La voix : sa phrase est le réglage. On touche un morceau pour l'ajouter ou
 * l'enlever, et « Écouter » dit exactement ce qui est allumé.
 *
 * La plainte n° 1 dans les avis des apps concurrentes, c'est la voix : trop
 * bavarde pour les uns, muette pour les autres. Seul le confort se règle : les
 * alertes de traversée, l'écart du parcours et le « maintenant » d'un virage se
 * disent toujours.
 */
export function VoicePage() {
  const [prefs, setPrefs] = useState(voiceSettings)
  const change = (patch) => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    save({ voice: next })
  }
  const parts = example()
  const crossed = prefs.km !== 0
  // Le temps du kilomètre se dit dans la même phrase que son rang : à l'écran,
  // il en est le second morceau.
  const pieces = [
    ...(crossed ? [['lap', t('{which} à {v2}.', { which: '', v2: spoken(EXAMPLE.each) }).trim()], ['pace', parts.pace]] : []),
    ['target', parts.target],
    ...(crossed ? [['total', parts.total]] : []),
  ]
  return (
    <>
      <section className="bubble" aria-label={t('Ce que dit la voix')}>
        <p>
          {crossed && <span className="bubble__said">{parts.which}</span>}
          {pieces.map(([key, text]) => (
            <button key={key} aria-pressed={Boolean(prefs[key])} onClick={() => change({ [key]: !prefs[key] })}>
              <Icon name={prefs[key] ? 'check' : 'plus'} size={15} />{text}
            </button>
          ))}
        </p>
        {/* Tout éteint, il reste les virages : c'est eux qu'on entend. */}
        <button className="bubble__play" onClick={() => preview(milestoneSpeech(parts, prefs, crossed) || undefined)} aria-label={t('Écouter')}>
          <Icon name="play" size={24} />
        </button>
        <small>{t('Touche un morceau pour l\'ajouter ou l\'enlever.')}</small>
      </section>
      <Choice title="Quand" options={WHEN()} value={prefs.km} onChange={(value) => change({ km: value })} />
      <Choice title="Annonce des virages" options={LEADS} value={prefs.lead} onChange={(lead) => change({ lead })} />
      <VoicePick prefs={prefs} change={change} />
      <Choice title="Volume" options={VOLUMES} value={prefs.volume ?? 'high'} onChange={(volume) => change({ volume })} />
      <Choice title="Vitesse de la voix" options={RATES} value={prefs.rate ?? 'normal'} onChange={(rate) => change({ rate })} />
      <Choice title="Ta musique" options={MUSIC} value={prefs.music ?? 'duck'} onChange={(music) => change({ music })} />
      <div className="plain-rows">
        <PickRow icon="clock" label={t('Rappel du temps')} value={prefs.timeEvery ?? 0} options={REMINDERS()} onChange={(timeEvery) => change({ timeEvery })} />
      </div>
      <Note icon="shield">{t('Virages, traversées et écarts du parcours sont toujours dits.')}</Note>
    </>
  )
}

const GENDERS = { male: 'Homme', female: 'Femme' }
/** « Femme · Canada · voix naturelle » : ce qui distingue une voix, dans la langue de l'app. */
const voiceWords = ({ gender, language, quality }) => {
  const country = language.split('-')[1]
  return [
    GENDERS[gender] && t(GENDERS[gender]),
    /^[A-Z]{2}$/.test(country) && new Intl.DisplayNames([locale()], { type: 'region' }).of(country),
    quality !== 'default' && t('voix naturelle'),
  ].filter(Boolean).join(' · ')
}

// Les noms des menus sont ceux du guide de l'iPhone, dans chaque langue.
const GET_VOICE = [
  ['Ouvre les Réglages de l’iPhone', 'Accessibilité › Lire et énoncer › Voix. Avant iOS 26 : Contenu énoncé.'],
  ['Télécharge une voix', 'Les « premium » sont les plus naturelles, et c’est gratuit.'],
  ['Reviens ici', 'Elle est dans la liste.'],
]

/**
 * Qui parle : les voix de l'iPhone, dans la langue de l'app. On en touche une, on
 * l'entend, et c'est elle qui guidera — comme dans les Réglages d'iOS.
 *
 * iOS ne dit pas aux apps quelles voix se téléchargent, et ne les laisse pas les
 * télécharger : « Ajouter une voix » montre le chemin, et la liste se relit au
 * retour.
 */
function VoicePick({ prefs, change }) {
  const [voices, setVoices] = useState([])
  const [adding, setAdding] = useState(false)
  const language = useLang()

  useEffect(() => {
    if (!isNative()) return
    // Redemandée une fois si vide : iOS charge ses voix à la demande, et la
    // première réponse arrivait parfois avant elles.
    let gone = false
    const ask = (again) =>
      import('./native')
        .then((n) => n.voicesNative(lang()))
        .then((list) => {
          if (gone) return
          if (list.length || !again) setVoices(list)
          else setTimeout(() => ask(false), 1500)
        })
    const back = () => !document.hidden && ask(true)
    ask(true)
    document.addEventListener('visibilitychange', back)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', back)
    }
  }, [language])

  const offered = offeredVoices(voices)
  const chosen = offered.find((v) => v.ids.includes(prefs.voiceId))

  // La voix gardée n'est plus celle qu'on montre : sa version téléchargée prend
  // la suite ; un robot d'avant ce tri rend la main à la voix de l'iPhone.
  useEffect(() => {
    if (chosen?.id !== prefs.voiceId && voices.some((v) => v.id === prefs.voiceId)) change({ voiceId: chosen?.id ?? null })
  }, [voices])

  // Android n'a pas encore de liste : la voix s'y choisit dans les paramètres.
  if (isAndroid()) return null
  return (
    <Block title="Choisis la voix" hint="Touche pour l’écouter">
      <div className="langs langs--voices" role="radiogroup" aria-label={t('Choisis la voix')}>
        {[{ id: null, name: t("Comme l'iPhone") }, ...offered].map((v) => (
          <button
            key={v.id}
            role="radio"
            aria-checked={v.id === (chosen?.id ?? null)}
            onClick={() => {
              change({ voiceId: v.id })
              preview()
            }}
          >
            <Icon name="volume" size={22} />
            <span><b>{v.name}</b>{v.id && <small>{voiceWords(v)}</small>}</span>
            {v.id === (chosen?.id ?? null) && <Icon name="check" size={22} />}
          </button>
        ))}
        <button aria-expanded={adding} onClick={() => setAdding((on) => !on)}>
          <Icon name="plus" size={22} />
          <span><b>{t('Ajouter une voix')}</b></span>
        </button>
      </div>
      {adding && (
        <ol className="sendsheet__steps">
          {GET_VOICE.map(([head, text], i) => (
            <li key={head}><i>{i + 1}</i><span><b>{t(head)}</b><em>{t(text)}</em></span></li>
          ))}
        </ol>
      )}
    </Block>
  )
}

// Les mêmes chiffres dans l'aperçu et dans les cases à choisir.
const RUNNING = { state: { distance: 9820, elapsed: 4144 }, moving: 408, remaining: 5300 }
const TILE_WORDS = { elapsed: 'temps', pace: 'allure actuelle', avgPace: 'allure moyenne', time: 'heure' }

/** L'écran de course, en vrai : on touche une case, puis le chiffre qu'on y veut. */
export function ScreenPage({ params }) {
  const [screen, setScreen] = useStored('keepScreenOn')
  const [locked, setLocked] = useStored('lockScreen')
  // Éteint tant qu'on ne l'a pas demandé, contrairement aux autres : il faut une montre.
  const [watch, setWatch] = useState(() => load().watchTurns === true)
  const [refused, setRefused] = useState(false)
  const switchWatch = async (on) => {
    const granted = !on || !isNative() || (await (await import('./native')).allowNotices())
    setRefused(!granted)
    setWatch(on && granted)
    save({ watchTurns: on && granted })
  }
  const [tiles, setTiles] = useState(() => ({ mid: 'auto', right: 'auto', ...load().liveTiles }))
  const [slot, setSlot] = useState('mid')
  const keys = tileKeys(tiles, { bike: params.sport === 'bike', remaining: RUNNING.remaining })
  const shown = { mid: keys[0], right: keys[1] }
  const pick = (key) => {
    const next = { ...tiles, [slot]: key }
    setTiles(next)
    save({ liveTiles: next })
  }
  const box = (name, title) => {
    const { value, label } = liveTile(shown[name], RUNNING)
    return (
      <button aria-pressed={slot === name} aria-label={`${title} : ${label}`} onClick={() => setSlot(name)}>
        <b>{value}</b>
        <span>{label}</span>
      </button>
    )
  }
  return (
    <>
      <section className="demo" aria-label={t('Aperçu')}>
        <p className="demo__big"><b>{km(RUNNING.state.distance, 2)}</b><span>{unitWords()}</span></p>
        <div>{box('mid', t('Case du haut'))}{box('right', t('Case du bas'))}</div>
        <i aria-hidden="true" />
      </section>
      <Block
        title={slot === 'mid' ? 'Case du haut' : 'Case du bas'}
        hint="choisis son chiffre"
        trailing={<button className="block-set__act" aria-pressed={tiles[slot] === 'auto'} onClick={() => pick('auto')}>{t('Automatique')}</button>}
      >
        <div className="figtiles" role="radiogroup" aria-label={slot === 'mid' ? t('Case du haut') : t('Case du bas')}>
          {LIVE_TILES.filter((o) => o.key !== 'auto').map(({ key }) => {
            const { value, label } = liveTile(key, RUNNING)
            return (
              <button key={key} role="radio" aria-checked={shown[slot] === key} onClick={() => pick(key)}>
                <b>{value}</b>
                <small>{TILE_WORDS[key] ? t(TILE_WORDS[key]) : label}</small>
              </button>
            )
          })}
        </div>
      </Block>
      <div>
        <Switch icon="sun" label="Écran toujours allumé" sub="use plus de batterie" on={screen} onChange={setScreen} />
        <Switch icon="lock" label="Infos sur l'écran verrouillé" sub="virage, chiffres, bouton Pause" on={locked} onChange={setLocked} />
        <Switch icon="watch" label="Virages sur ta montre" sub="par notification" on={watch} onChange={switchWatch} />
      </div>
      {refused && <div className="notice notice--warn">{t('Notifications refusées : Réglages, Lacet, Notifications.')}</div>}
      <LockScreenProblem />
    </>
  )
}

/**
 * L'écran de verrouillage pendant une sortie.
 *
 * Trois conditions, et il suffit qu'une manque pour que l'écran reste noir
 * sans un mot : iOS assez récent, activités autorisées dans Réglages, extension
 * embarquée. L'app les vérifie, et ne parle que quand ça coince. La signature
 * de l'extension n'est plus contrôlée ici : l'App Store et TestFlight signent
 * toujours l'app et son extension ensemble, et nommer un autre installateur
 * suffit à faire refuser l'app par Apple.
 */
function LockScreenProblem() {
  const [status, setStatus] = useState(undefined)

  useEffect(() => {
    if (!isNative()) return
    import('./native').then((n) => n.lockScreenStatus()).then(setStatus)
  }, [])

  if (!isNative() || status === undefined) return null

  let problem = null
  if (!status) problem = t('Cette version de l\'app n\'a pas le module d\'écran verrouillé.')
  else if (!status.supported) problem = t('L\'activité en direct demande iOS 16.2 ou plus récent.')
  else if (!status.enabled) problem = t('Activités en direct coupées : Réglages › Lacet › Activités en direct.')
  else if (!status.extension) problem = t('L\'extension qui dessine l\'activité a été retirée à l\'installation.')

  return problem && <div className="notice notice--warn">{problem}</div>
}

/**
 * Ce que l'app fait d'elle-même pendant une sortie. Tout est actif par défaut,
 * parce que c'est ce qu'on attend d'une app de course ; chaque réglage se
 * coupe pour qui court autrement.
 */
export function AutoPage({ poiPrefs, onPoiPrefs }) {
  const [reroute, setReroute] = useStored('autoReroute')
  const [pause, setPause] = useStored('autoPause')
  const [finish, setFinish] = useStored('autoFinish')
  const cards = [
    ['reroute', 'Nouveau chemin', 'hors de la boucle', reroute, setReroute],
    ['pause', 'Pause aux arrêts', 'feu, lacet défait', pause, setPause],
    ['finish', 'Arrêt à l\'arrivée', 'devant ta porte', finish, setFinish],
    ['water', 'Points d\'eau', 'dits à la voix', Boolean(poiPrefs?.water), (water) => onPoiPrefs({ water })],
  ]
  return (
    <>
      <div className="autos">
        {cards.map(([key, label, sub, on, set]) => (
          <button key={key} className="toggle" role="switch" aria-checked={on} onClick={() => set(!on)}>
            <AutoPic name={key} />
            <span><b>{t(label)}</b><small>{t(sub)}</small></span>
            <i aria-hidden="true" />
          </button>
        ))}
      </div>
      <Note>{t('Éteints, les boutons restent là pendant la course.')}</Note>
    </>
  )
}

// Un point public, au bord du lac d'Annecy : l'exemple ne montre l'adresse de personne.
const SOMEWHERE = [6.12946, 45.89924]

/**
 * Le numéro que le bouton SOS prépare. Enregistré à chaque frappe : il n'y a
 * pas de bouton « Valider » à oublier avant de partir courir.
 */
export function SafetyPage({ params }) {
  const [contact, setContact] = useState(() => load().emergencyContact || '')
  const [announce, setAnnounce] = useState(() => Boolean(load().notifyContact))
  return (
    <>
      <div className="sosbox">
        <SosPic />
        <label>
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            aria-label={t('Numéro du contact d\'urgence')}
            placeholder="06 12 34 56 78"
            value={contact}
            onChange={(e) => {
              setContact(e.target.value)
              save({ emergencyContact: e.target.value.trim() })
            }}
          />
          <Icon name="pencil" size={20} />
          <span>{t('la personne à prévenir')}</span>
        </label>
      </div>
      <div>
        <Switch
          label="Au départ et au retour"
          sub="ces deux messages, prêts à envoyer"
          on={announce}
          onChange={(value) => {
            setAnnounce(value)
            save({ notifyContact: value })
          }}
        />
        {announce && !contact.trim() && <p className="notice notice--warn">{t('Donne un numéro ci-dessus : sans lui, rien ne part.')}</p>}
        {/* Les vrais messages, écrits par les fonctions qui les préparent (`contact.js`). */}
        <div className="texts" data-off={!announce || undefined}>
          <p>{departureText({ route: { distance_m: 15100, duration_s: 6360, geometry: [SOMEWHERE] }, sport: params.sport })}</p>
          <p>{arrivalText({ actual_distance_m: 15100, actual_duration_s: 6360 })}</p>
        </div>
      </div>
      <Note icon="message">{t('Lacet prépare le message, tu l\'envoies.')}</Note>
    </>
  )
}
