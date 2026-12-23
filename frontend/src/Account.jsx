/**
 * Mon compte : un sommaire, et une page par sujet.
 *
 * L'écran empilait quatorze rubriques les unes sous les autres — poids,
 * cartes hors ligne, contact d'urgence, version de l'app… — et l'on
 * faisait défiler le tout pour trouver le réglage qu'on venait changer. Le
 * sommaire n'en garde qu'une ligne par page, rangée sous son intitulé, en une
 * seule liste comme les Réglages d'iOS : les onglets qui l'ont précédée
 * cachaient la moitié des pages. Chaque ligne dit déjà l'essentiel — « Notes A et B » —
 * et n'a besoin d'être ouverte que pour le changer. Les pages, elles, sont
 * toutes faites des mêmes cartes de `Prefs.jsx`, au lieu de boutons et de
 * jauges dessinés chacun à sa façon.
 *
 * Tout y est local à l'appareil — c'est le propos de l'écran, et la raison
 * pour laquelle il ne dépend de rien d'autre que du stockage de l'app.
 *
 * La page ouverte est tenue par l'app (`page`, `onPage`) : c'est son en-tête
 * qui porte le retour au sommaire, et l'onglet le referme quand on y revient.
 */

import { Fragment, Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import Logo, { getLogo, setLogo } from './Logo.jsx'
import { LOGOS } from './logos'
import About, { Coffee, Legal, Privacy, Sources, Terms } from './About.jsx'
import { AVOIDABLE, COUNTS, DIRECTIONS, MAX_LAPS, MOMENTS, OPTIONAL_FILTERS, SPORTS, directionOf } from './FiltersSheet.jsx'
import { Segmented } from './Controls.jsx'
import { ActionRow, InfoRow, LinkRow, PickRow, PrefsCard, ToggleRow } from './Prefs.jsx'
import { MAX_FAVORITES, MAX_HISTORY, MAX_PLACES, dropTracks, exportAll, forgetTrim, importAll, load, save, usage } from './storage'
import { activeReports, kindLabel, removeReport } from './reports'
import { listZones, removeZone, updateZone } from './zones'
import { circlePolygon, zoneShape } from './circle'
import { BLOCK_RADIUS_M } from './engine/blocked'
import { isNative, saveTextFile } from './platform'
import { isAndroid } from './android'
import * as offline from './offlineMaps'
import { KINDS, NEAR_M } from './pois'
import { naturalVoices, preview, voiceSettings } from './voice'
import { Avatar, ProfileSettings, useIdentity } from './Profile.jsx'
import { LIVE_TILES } from './RunPanel.jsx'
import { styleByKey } from './mapStyles'
import { setUnits, unitLabel, units } from './units'
import { parsePresets, presets, setPresets } from './presets'
import { ACCENTS, TEXT_SIZES, THEMES, getAppearance, setAppearance, useAppearance } from './appearance'

import { GROUPS, SECTIONS, availableSections, parentOf } from './accountSections.js'
import { useSwipeBack } from './useSwipeBack.js'

import { t, tn, locale, dec, lang, useLang, setLang, languageChoice, LANGUAGE_CHOICES } from './i18n'
import { canBuy, FREE_LOOPS, openPaywall, plusActive, plusState, requirePlus, restore, usePlus } from './plus'
import { loopCount } from './request'
import { Benefits } from './Paywall.jsx'
import PlusTag from './PlusTag.jsx'

// Chargée au toucher : MapLibre n'a pas à peser sur l'ouverture de Mon compte.
const AreaSheet = lazy(() => import('./AreaSheet.jsx'))
const ZoneSheet = lazy(() => import('./ZoneSheet.jsx'))
export { SECTIONS, sectionTitle } from './accountSections.js'

export default function Account({ page = null, onPage = () => {}, ...props }) {
  const top = useRef(null)
  // Où l'on en était dans le sommaire au moment d'ouvrir une page.
  const summaryAt = useRef(0)
  // L'onglet du sommaire vit ici : gardé, on revient d'une page là d'où on venait.
  const [tab, setTab] = useState(GROUPS[0])
  const scroller = () => top.current?.closest('.side__body') ?? null
  const known = SECTIONS.some((s) => s.key === page)
  const intro = SECTIONS.find((s) => s.key === page)?.intro
  useSwipeBack(top, page, known ? () => onPage(parentOf(page)) : null)

  // Une page s'ouvre en haut : sans ça, elle héritait du défilement du
  // sommaire, et « Sauvegarde » s'ouvrait sur son dernier paragraphe. Le
  // sommaire, lui, se retrouve là où on l'avait laissé : descendu jusqu'à
  // « À propos », on y revenait tout en haut, et il fallait redescendre.
  // Avant l'affichage, pour ne pas voir la page sauter.
  useLayoutEffect(() => {
    const body = scroller()
    if (body) body.scrollTop = known ? 0 : summaryAt.current
  }, [page])

  // Relevé au moment du toucher, pas après : la page ouverte, plus courte que
  // le sommaire, aurait déjà ramené le défilement vers le haut.
  const open = (key) => {
    summaryAt.current = scroller()?.scrollTop ?? 0
    onPage(key)
  }

  // Une page arrive de la droite, le sommaire revient de la gauche — comme
  // partout sur iPhone. Le sens se fige au changement de page : changé sur un
  // élément déjà là, il relancerait l'animation à chaque rendu.
  const first = useRef(true)
  const motion = useMemo(() => (known ? 'acct--in' : first.current ? '' : 'acct--back'), [page])
  useEffect(() => {
    first.current = false
  }, [])

  return (
    <div key={known ? page : 'summary'} className={`panel acct ${known ? 'acct--page' : ''} ${motion}`} ref={top}>
      {known ? (
        <>
          {intro && <p className="acct__intro">{t(intro)}</p>}
          <SectionPage page={page} onPage={onPage} {...props} />
        </>
      ) : <Summary onPage={open} tab={tab} onTab={setTab} {...props} />}
    </div>
  )
}

/**
 * Le sommaire : qui l'on est, puis une ligne par page.
 *
 * La carte du haut est la page « Profil » : une ligne « Profil » en dessous la
 * répétait. Les sorties et les kilomètres cumulés n'y sont plus — ils se
 * lisent dans « Mes parcours », avec leur graphique.
 */
function Summary({ onPage, tab, onTab, params, poiPrefs, onReplayTour = null }) {
  const sport = SPORTS.find((s) => s.key === params.sport)
  // Relu à chaque retour de la page Profil : le sommaire est recréé.
  const [me] = useIdentity()
  const plus = usePlus()
  // Le sens du dernier changement d'onglet : les lignes arrivent de ce côté-là.
  const [slide, setSlide] = useState('')
  // Au-dessus d'« À propos », pour que le café reste juste dessous.
  const tour = onReplayTour && (
    <button className="menu__row" onClick={onReplayTour}>
      <span className="menu__icon">
        <Icon name="play" size={18} />
      </span>
      <span className="menu__text">
        <b>{t('Revoir la visite')}</b>
        <em>{t('Comme à la première ouverture')}</em>
      </span>
      <Icon name="chevronRight" size={17} className="menu__chev" />
    </button>
  )
  const sections = availableSections().filter((s) => s.group === tab)
  const rows = [...new Set(sections.map((s) => s.block))].map((block) => (
    <div className="menu" key={block}>
      {sections.filter((s) => s.block === block).map((s) => (
        <Fragment key={s.key}>
          {s.key === 'about' && tour}
          <button className="menu__row" onClick={() => onPage(s.key)}>
            <span className="menu__icon">
              <Icon name={s.icon} size={18} />
            </span>
            <span className="menu__text">
              <b>{t(s.title)}</b>
              <em>{summaryOf(s.key, { params, poiPrefs })}</em>
            </span>
            <Icon name="chevronRight" size={17} className="menu__chev" />
          </button>
        </Fragment>
      ))}
    </div>
  ))
  return (
    <>
      {/* Qui l'on est, en une ligne : l'avatar et l'état du profil. Le toucher
          ouvre la page Profil ; au retour, la carte montre ce qu'on y a mis. */}
      <button className="acct__who" onClick={() => onPage('profile')}>
        <Avatar photo={me.photo} icon={sport?.icon ?? 'user'} />
        <span className="menu__text">
          <b>{me.name.trim() || t('Ton profil')}</b>
          <span className="acct__facts">
            {profileFacts(params).map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </span>
        </span>
        <Icon name="chevronRight" size={17} className="menu__chev" />
      </button>

      {/* Lacet+ à part, en bandeau : ce n'est pas un réglage comme les autres. */}
      <button className="acct__plus" onClick={() => onPage('plus')}>
        <Logo size={52} />
        <span className="menu__text">
          <b>Lacet+</b>
          <em className={plus.active ? 'plus__state' : undefined}>
            {plus.active && <Icon name="check" size={14} />}
            {summaryOf('plus', { params, poiPrefs })}
          </em>
        </span>
        {plus.active ? (
          <Icon name="chevronRight" size={17} className="menu__chev" />
        ) : (
          <span className="acct__pluscta">{t('Découvrir')}</span>
        )}
      </button>

      {/* Deux onglets : ce qui règle une sortie, ce qui règle l'app. Toutes les
          pages à la suite faisaient une liste trop longue. */}
      <Segmented options={GROUPS.map((group) => ({ key: group, label: t(group) }))} value={tab} onChange={(next) => {
          setSlide(GROUPS.indexOf(next) > GROUPS.indexOf(tab) ? 'next' : 'prev')
          onTab(next)
        }} />
      <div key={tab} className={`acct__tab ${slide && `acct__tab--${slide}`}`}>
        {rows}
        {/* Sous « À propos » : dans l'app seulement, le don passe par l'App Store. */}
        {tab === 'L\'app' && isNative() && !isAndroid() && <Coffee />}
      </div>

      <p className="muted small acct__foot">{t('Aucun compte. Favoris, sorties et réglages ne quittent pas cet appareil.')}</p>
    </>
  )
}

/** Le profil en pastilles : taille, poids, objectif — ce qui est réglé, rien d'autre. */
const profileFacts = ({ height_cm, weight_kg, weekly_km }) =>
  [
    height_cm && `${height_cm} cm`,
    `${weight_kg || 70} kg`,
    weekly_km && t('{weekly_km} km par semaine', { weekly_km }),
  ].filter(Boolean)

/**
 * Ce que dit une ligne du sommaire sous son titre : l'état du moment plutôt
 * qu'une description. « 70 kg » répond à la question avant qu'on ouvre.
 */
function summaryOf(key, { params, poiPrefs }) {
  const saved = load()
  switch (key) {
    case 'search':
      return [
        t(SAFETY_OPTIONS.find((o) => o.key === params.safety)?.said ?? 'Notes A et B'),
        directionOf(params.direction) ? t('Vers le {v1}', { v1: t(directionOf(params.direction).title).toLowerCase() }) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    case 'avoid':
      return AVOIDABLE.filter((a) => params.avoid?.includes(a.key)).map((a) => t(a.label)).join(', ') || t('Rien de particulier')
    case 'zones': {
      const zones = listZones().filter((z) => z.on !== false).length
      return zones ? tn('{zones} zone évitée', '{zones} zones évitées', zones, { zones }) : t('Aucune zone')
    }
    case 'loops':
      return t('{v1} boucles', { v1: loopCount(params) })
    case 'home':
      return `${presets(params.sport === 'bike' ? 'bike' : 'run').map((v) => String(v).replace('.', dec())).join(' · ')} ${unitLabel()}`
    case 'filters': {
      const hidden = params.hiddenFilters?.length ?? 0
      return hidden ? t('Masqués : {hidden}', { hidden }) : t('Tous affichés')
    }
    case 'voice':
      return t('Débit {v1}', { v1: t(RATES.find((o) => o.key === (voiceSettings().rate ?? 'normal'))?.label ?? 'Normal').toLowerCase() })
    case 'announce': {
      const { km } = voiceSettings()
      return km ? kmEvery().find((o) => o.key === km)?.label : t('Kilomètres tus')
    }
    case 'screen':
      return saved.keepScreenOn !== false ? t('Toujours allumé') : t('Se met en veille')
    case 'run':
      return [
        t('Recalcul {v1}', { v1: t(saved.autoReroute !== false ? 'auto' : 'manuel') }),
        t('Arrêt {v1} à l\'arrivée', { v1: t(saved.autoFinish !== false ? 'auto' : 'manuel') }),
      ].join(' · ')
    case 'safety':
      return saved.emergencyContact
        ? t('SOS vers {emergencyContact}{v2}', { emergencyContact: saved.emergencyContact, v2: saved.notifyContact ? t(' · départ et retour annoncés') : '' })
        : t('Pas de contact d\'urgence')
    case 'reports': {
      const reports = activeReports().length
      return reports ? tn('{reports} signalement', '{reports} signalements', reports, { reports }) : t('Aucun signalement')
    }
    case 'appearance': {
      const { accent, theme, text } = appearanceLabels()
      return t('{accent} · Thème {v2} · Texte {v3}', { accent, v2: theme.toLowerCase(), v3: t(text === 'large' ? 'agrandi' : 'normal') })
    }
    case 'offline': {
      const zones = offline.storedZones().length
      return zones ? tn('{zones} zone téléchargée', '{zones} zones téléchargées', zones, { zones }) : t('Aucune zone téléchargée')
    }
    case 'backup':
      return t('Exporter, restaurer ou tout effacer')
    case 'storage': {
      const info = usage()
      if (!info) return t('Sorties, cartes et rues gardées')
      const { history, favorites } = info.counts
      return t('{v1} · {runs}, {favs}', { v1: offline.formatBytes(info.bytes), runs: tn('{history} sortie', '{history} sorties', history, { history }), favs: tn('{favorites} favori', '{favorites} favoris', favorites, { favorites }) })
    }
    case 'about':
      return t('Version, conditions, sources')
    case 'plus':
      return plusSummary(plusState())
    default:
      return ''
  }
}

/** Une page de « Mon compte ». */
function SectionPage({ page, onPage, mapStyle, onStyles = null, params, poiPrefs, onPoiPrefs, onClearData, onProfile, onRestored, zones = [], onZones = () => {} }) {
  switch (page) {
    case 'profile':
      return <ProfileSettings params={params} onProfile={onProfile} />
    case 'search':
      return <SearchSettings params={params} onProfile={onProfile} />
    case 'avoid':
      return <AvoidSettings params={params} onProfile={onProfile} />
    case 'zones':
      return <MyZones zones={zones} onZones={onZones} mapStyle={mapStyle} />
    case 'loops':
      return <LoopSettings params={params} onProfile={onProfile} />
    case 'home':
      return <HomeSettings params={params} />
    case 'filters':
      return <ShownFilters params={params} onProfile={onProfile} />
    case 'voice':
      return <VoiceSetting />
    case 'announce':
      return <AnnounceSettings />
    case 'screen':
      return (
        <>
          <ScreenSettings />
          <LockScreenSetting />
        </>
      )
    case 'run':
      return <RunSettings poiPrefs={poiPrefs} onPoiPrefs={onPoiPrefs} />
    case 'safety':
      return <EmergencyContact />
    case 'reports':
      return <MyReports mapStyle={mapStyle} />
    case 'appearance':
      return (
        <>
          <AppearanceSettings mapStyle={mapStyle} onStyles={onStyles} />
          <LogoSettings />
        </>
      )
    case 'offline':
      return <OfflineStorage mapStyle={mapStyle} />
    case 'storage':
      return (
        <>
          <StoredData />
          <KeptStreets />
        </>
      )
    case 'backup':
      return (
        <>
          <BackupRows onRestored={onRestored} />
          <ClearData onClearData={onClearData} />
        </>
      )
    case 'plus':
      return <PlusSettings />
    case 'about':
      return (
        <About version={<BuildStamp />} diagnostic={<LastSearch />} onPage={onPage} />
      )
    case 'legal':
      return <Legal />
    case 'terms':
      return <Terms />
    case 'privacy':
      return <Privacy />
    case 'sources':
      return <Sources />
    default:
      return null
  }
}

/**
 * Le numéro que le bouton SOS prépare. Enregistré à chaque frappe : il n'y a
 * pas de bouton « Valider » à oublier avant de partir courir.
 */
function EmergencyContact() {
  const [contact, setContact] = useState(() => load().emergencyContact || '')
  const [announce, setAnnounce] = useState(() => Boolean(load().notifyContact))
  return (
    <PrefsCard
      title={t('Contact d\'urgence')}
      foot={
        <>
          {t('Le bouton SOS prépare un SMS vers ce numéro avec ta position.')} <b>{t('L\'app ne l\'envoie pas')}</b>{' '}
          {t(': c\'est toi qui appuies sur envoyer.')}{' '}
          {!announce
            ? t('Au départ, Messages peut s’ouvrir avec le parcours, d’où tu pars et l’heure prévue du retour ; à l’arrivée, un bouton dit que tout va bien.')
            : contact.trim()
              ? t('Au départ, Messages s’ouvre avec la distance, le point de départ et l’heure prévue du retour : envoie, puis reviens dans Lacet pour le compte à rebours. À l’arrivée, un bouton prépare « De retour de ma sortie ».')
              : t('Donne un numéro ci-dessus : sans lui, rien ne part.')}
        </>
      }
    >
      {/* Le numéro est une ligne de la carte, pas un champ à part : on le lit
          comme un réglage, au même titre que l'interrupteur dessous. */}
      <div className="prow">
        <label className="prow__btn prow__static">
          <Icon name="sos" size={19} className="prow__icon" />
          <input
            className="prow__input"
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
        </label>
      </div>
      <ToggleRow
        icon="share"
        label={t('Prévenir au départ et au retour')}
        on={announce}
        onChange={(value) => {
          setAnnounce(value)
          save({ notifyContact: value })
        }}
      />
    </PrefsCard>
  )
}

/**
 * Tout effacer, en deux temps : un appui ne suffit pas à perdre des mois de
 * sorties. Les compteurs des autres pages relisent le stockage en s'ouvrant —
 * ils ne peuvent donc pas annoncer des mégaoctets disparus.
 */
function ClearData({ onClearData }) {
  const [confirm, setConfirm] = useState(false)
  const [done, setDone] = useState(false)
  return (
    <PrefsCard
      title={t('Tout effacer')}
      foot={
        done
          ? t('Tout est effacé : l\'app repart comme au premier jour.')
          : t('Favoris, sorties, départs nommés, signalements, contact d\'urgence, réglages, cartes et rues gardées. Fais une sauvegarde avant si tu veux pouvoir revenir en arrière.')
      }
    >
      {confirm ? (
        <>
          <ActionRow icon="close" label={t('Annuler')} onClick={() => setConfirm(false)} />
          <ActionRow
            icon="ban"
            danger
            label={t('Confirmer l\'effacement')}
            onClick={async () => {
              await onClearData()
              setConfirm(false)
              setDone(true)
            }}
          />
        </>
      ) : (
        <ActionRow icon="ban" danger label={t('Effacer mes données')} onClick={() => setConfirm(true)} />
      )}
    </PrefsCard>
  )
}

/** Les libellés de l'apparence du moment, pour la ligne du sommaire. */
function appearanceLabels() {
  const look = getAppearance()
  const label = (list, key) => list.find((o) => o.key === key)?.label ?? ''
  return { accent: t(label(ACCENTS, look.accent)), theme: t(label(THEMES, look.theme)), text: look.text }
}

/**
 * L'apparence : le thème, la couleur d'accent, la taille du texte, le fond de
 * carte. Appliqués au toucher, sans bouton « Appliquer » : l'écran change sous
 * le doigt, et c'est ce qu'on vient voir.
 */
function AppearanceSettings({ mapStyle, onStyles }) {
  const look = useAppearance()
  // Lue au rendu partout ailleurs : changer d'onglet suffit à tout réafficher.
  const [unit, setUnit] = useState(units)
  // Gardé ici : passer à « Auto » quand l'iPhone parle déjà la même langue ne
  // change pas la langue, et la ligne ne se redessinerait pas.
  const [choice, setChoice] = useState(languageChoice)
  return (
    <PrefsCard
      title={t('Affichage')}
      foot={t('Le vert, le jaune et le rouge de la sécurité ne suivent pas l\'accent : ce sont des avis, pas une décoration.')}
    >
      <PickRow
        icon="language"
        label={t('Langue')}
        value={choice}
        options={LANGUAGE_CHOICES}
        onChange={(key) => {
          setLang(key)
          setChoice(key)
        }}
      />
      <PickRow
        icon="appearance"
        label={t('Thème')}
        value={look.theme}
        options={THEMES}
        onChange={(theme) => setAppearance({ theme })}
      />
      <PickRow
        icon="palette"
        label={t('Couleur d\'accent')}
        value={look.accent}
        shown={ACCENTS.find((o) => o.key === look.accent)?.label}
        options={ACCENTS.map((a) => ({
          key: a.key,
          // Peinte par le jeton de l'accent lui-même : voir `styles/01-base.css`.
          label: (
            <span className="swatch-opt">
              <i data-accent={a.key} />
              {t(a.label)}
            </span>
          ),
        }))}
        onChange={(accent) => setAppearance({ accent })}
      />
      <PickRow
        icon="textSize"
        label={t('Taille du texte')}
        value={look.text}
        options={TEXT_SIZES}
        onChange={(text) => setAppearance({ text })}
      />
      <PickRow
        icon="ruler"
        label={t('Unités')}
        value={unit}
        options={UNIT_OPTIONS}
        onChange={(value) => {
          setUnits(value)
          setUnit(value)
        }}
      />
      {onStyles && <LinkRow icon="layers" label={t('Style de carte')} value={styleByKey(mapStyle).label} onClick={onStyles} />}
    </PrefsCard>
  )
}

/** Le logo de l'app : son icône sur l'écran d'accueil, et celui qui se trace à l'ouverture. */
function LogoSettings() {
  const plus = usePlus()
  const [chosen, setChosen] = useState(() => getLogo().key)
  return (
    <PrefsCard
      title={t('Logo de l\'app') + (plus.active ? '' : ' · Lacet+')}
      foot={t('Il change sur ton écran d\'accueil et à l\'ouverture de l\'app.')}
    >
      <div className="logos" role="radiogroup" aria-label={t('Logo de l\'app')}>
        {LOGOS.map((logo, i) => (
          <button
            key={logo.key}
            role="radio"
            aria-checked={logo.key === chosen}
            onClick={() => {
              if (logo.key === chosen || (i > 0 && !requirePlus('logos'))) return
              setChosen(logo.key)
              setLogo(logo.key)
            }}
          >
            <Logo logo={logo} size={60} />
            <span>{t(logo.label)}</span>
          </button>
        ))}
      </div>
    </PrefsCard>
  )
}

// Ce que l'accueil propose à l'ouverture de l'app : lu par `App.jsx`.
const LAUNCH_GOALS = [
  { key: 'last', label: 'Le dernier utilisé' },
  { key: 'loop', label: 'Boucle' },
  { key: 'journey', label: 'Aller à…' },
]

function LaunchGoalRow() {
  const [value, setValue] = useState(() => load().launchGoal ?? 'last')
  return (
    <PickRow
      icon="play"
      label={t('Au lancement')}
      value={value}
      options={LAUNCH_GOALS}
      onChange={(launchGoal) => {
        setValue(launchGoal)
        save({ launchGoal })
      }}
    />
  )
}

const UNIT_OPTIONS = [
  { key: 'km', label: 'Kilomètres' },
  { key: 'mi', label: 'Miles' },
]

// Le côté de la route où l'on court — `side` dans le moteur, voir `keepSide`.
// La gauche d'abord : c'est ce que demande le code de la route.
const SIDES = [
  { key: 'left', label: 'Gauche' },
  { key: 'right', label: 'Droite' },
  { key: 'any', label: 'Indifférent' },
]

// Les notes que le moteur garde (`LOWEST_GRADE`). `safe` et `standard` sont les
// clés de « Sûr » et « Standard », d'avant : les réglages gardés restent bons.
const SAFETY_OPTIONS = [
  { key: 'strict', label: 'A', said: 'Note A', hint: 'Presque rien à surveiller' },
  { key: 'safe', label: 'A et B', said: 'Notes A et B', hint: 'Avec quelques passages près des voitures' },
  { key: 'standard', label: 'Toutes', said: 'Toutes les notes', hint: 'Même avec de longs passages près des voitures' },
]

const FORM_OPTIONS = [
  { key: 'auto', label: 'Auto', hint: 'Lacet choisit ce qui marche le mieux d\'ici' },
  { key: 'loop', label: 'Une boucle', hint: 'D\'une traite, sans repasser au départ' },
  { key: 'stretched', label: 'Étirée', hint: 'Une boucle qui part plus loin avant de revenir' },
  { key: 'eight', label: 'Deux boucles', hint: 'Différentes, en repassant une fois au départ' },
  { key: 'clover', label: 'Trois boucles', hint: 'Différentes, en repassant deux fois au départ' },
  { key: 'laps', label: 'Des tours', hint: 'La même boucle, plusieurs fois' },
]

// La pente maximale, à vélo — `max_grade` dans le moteur, en pour cent ici :
// au-delà, une rue coûte bien plus cher (`STEEP_FACTOR`). 0 : libre.
const GRADE_OPTIONS = [
  { key: 0, label: 'Libre' },
  { key: 8, label: '8 %' },
  { key: 6, label: '6 %' },
  { key: 4, label: '4 %' },
]

const LAP_OPTIONS = Array.from({ length: MAX_LAPS - 1 }, (_, i) => ({ key: i + 2, label: `${i + 2} tours` }))

/**
 * Comment Lacet dessine les boucles : ce qu'on règle une fois pour toutes.
 *
 * La sécurité, la direction, la forme et ce qu'on évite étaient dans le
 * panneau Filtres, entre la longueur et « Rechercher » : on les faisait défiler
 * à chaque sortie sans jamais y toucher. Ici, ils valent pour toutes les
 * recherches suivantes, et le panneau ne garde que ce qui change d'une sortie
 * à l'autre.
 */
function SearchSettings({ params, onProfile }) {
  const sport = params.sport ?? 'run'
  return (
    <PrefsCard
      foot={t('Moins tu acceptes de notes, moins il y a de boucles. À gauche, on court face aux voitures (R412-36).')}
    >
      <PickRow
        icon="shield"
        label={t('Notes acceptées')}
        value={params.safety ?? 'safe'}
        options={SAFETY_OPTIONS}
        onChange={(safety) => onProfile({ safety })}
      />
      <PickRow
        icon="compass"
        label={t('Direction')}
        value={directionOf(params.direction)?.key ?? 'auto'}
        shown={directionOf(params.direction)?.title ?? t('Auto')}
        options={DIRECTIONS.map((d) => ({ key: d.key, label: d.title ?? t('Auto') }))}
        onChange={(direction) => onProfile({ direction })}
      />
      <PickRow
        icon="repeat"
        label={t('Forme')}
        value={params.form ?? 'auto'}
        options={FORM_OPTIONS}
        onChange={(form) => onProfile({ form })}
      />
      {params.form === 'laps' && (
        <PickRow
          icon="refresh"
          label={t('Nombre de tours')}
          value={params.laps ?? 2}
          options={LAP_OPTIONS}
          onChange={(laps) => onProfile({ laps })}
        />
      )}
      <PickRow
        icon="navigation"
        label={t('Côté de la route')}
        value={params.side ?? 'left'}
        options={SIDES}
        onChange={(side) => onProfile({ side })}
      />
      {sport === 'bike' && (
        <PickRow
          icon="trendUp"
          label={t('Pente maximale')}
          value={params.max_grade ?? 0}
          options={GRADE_OPTIONS}
          onChange={(max_grade) => onProfile({ max_grade })}
        />
      )}
    </PrefsCard>
  )
}

/** Les rues que les boucles contournent quand elles le peuvent. */
function AvoidSettings({ params, onProfile }) {
  const avoid = params.avoid ?? []
  const sport = params.sport ?? 'run'
  return (
    <PrefsCard>
      {AVOIDABLE.filter((a) => !a.sport || a.sport === sport).map((a) => (
        <ToggleRow
          key={a.key}
          icon={{ steps: 'stairs', lights: 'lights', unlit: 'moon', known: 'history' }[a.key]}
          label={a.label}
          sub={a.hint}
          on={avoid.includes(a.key)}
          onChange={(on) => onProfile({ avoid: on ? [...avoid, a.key] : avoid.filter((k) => k !== a.key) })}
        />
      ))}
    </PrefsCard>
  )
}

/** Ce que fait une recherche : ce qu'elle propose à l'ouverture, pour quand, et combien de boucles. */
function LoopSettings({ params, onProfile }) {
  return (
    <PrefsCard
      foot={t('La nuit, les rues éclairées passent devant. « Auto » suit le coucher du soleil.')}
    >
      <LaunchGoalRow />
      <PickRow
        icon="clock"
        label={t('Moment')}
        value={params.time_of_day ?? 'auto'}
        options={MOMENTS}
        onChange={(time_of_day) => onProfile({ time_of_day })}
      />
      <PickRow
        icon="routes"
        label={t('Propositions')}
        value={loopCount(params)}
        shown={t('{v1} boucles', { v1: loopCount(params) })}
        // Au-delà de trois, Lacet+ : le choix reste visible, et ouvre l'offre.
        options={COUNTS.map((c) => ({ key: c.key, label: t('{label} boucles', { label: c.label }) + (c.key > FREE_LOOPS && !plusActive() ? ' · Lacet+' : '') }))}
        onChange={(count) => (count <= FREE_LOOPS || requirePlus('count')) && onProfile({ count })}
      />
    </PrefsCard>
  )
}

/**
 * Une liste de raccourcis en puces : la croix en retire un, « + » en ajoute un.
 * Une liste tapée d'un trait (« 3 · 5 · 10 ») se lisait comme un texte, pas
 * comme des touches ; ici, on voit ce que l'accueil montrera.
 */
/** Les raccourcis de distance et de durée de l'accueil. */
function HomeSettings({ params }) {
  const sport = params.sport ?? 'run'
  return (
    <PrefsCard
      foot={t('Six au plus. Pour les cacher, va dans « Filtres affichés ».')}
    >
      <PresetRow kind={sport === 'bike' ? 'bike' : 'run'} label={t('Distances')} icon="routes" unit={unitLabel()} />
      <PresetRow kind="duration" label={t('Durées')} icon="clock" unit="min" />
    </PrefsCard>
  )
}

function PresetRow({ kind, label, icon, unit }) {
  const [list, setList] = useState(() => presets(kind))
  const [adding, setAdding] = useState(false)
  const keep = (next) => {
    setPresets(kind, next)
    setList(next)
  }
  const add = (text) => {
    const [value] = parsePresets(text) ?? []
    if (value) keep(parsePresets([...list, value].join(' ')))
    setAdding(false)
  }
  return (
    <div className="rows__row presetrow">
      <span className="presetrow__label">
        <Icon name={icon} size={17} />
        {label}
      </span>
      <div className="presetrow__chips" role="group" aria-label={label}>
        {list.map((v) => (
          <span className="presetrow__chip" key={v}>
            {String(v).replace('.', dec())} <small>{unit}</small>
            {list.length > 1 && (
              <button onClick={() => keep(list.filter((x) => x !== v))} aria-label={t('Retirer {v} {unit}', { v, unit })}>
                <Icon name="close" size={12} />
              </button>
            )}
          </span>
        ))}
        {adding ? (
          <input
            autoFocus
            inputMode="decimal"
            aria-label={t('Nouvelle valeur, en {unit}', { unit })}
            placeholder={unit}
            onBlur={(e) => add(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        ) : (
          list.length < 6 && (
            <button className="presetrow__add" onClick={() => setAdding(true)} aria-label={t('Ajouter une valeur, en {unit}', { unit })}>
              <Icon name="plus" size={14} />
            </button>
          )
        )}
      </div>
    </div>
  )
}

/**
 * Ce qu'on veut voir dans le panneau Filtres. Décocher remet le filtre à sa
 * valeur par défaut, et la ligne le dit : un réglage qu'on ne voit plus ne doit
 * pas continuer d'agir en douce (voir `OPTIONAL_FILTERS`).
 */
/** Les mêmes icônes que les autres réglages : une ligne sans icône paraissait d'une autre page. */
const FILTER_ICONS = { sport: 'run', terrain: 'forest', relief: 'hilly' }

function ShownFilters({ params, onProfile }) {
  const hidden = params.hiddenFilters ?? []
  const toggle = (f) =>
    onProfile(
      hidden.includes(f.key)
        ? { hiddenFilters: hidden.filter((k) => k !== f.key) }
        : { hiddenFilters: [...hidden, f.key], ...f.reset },
    )
  return (
    <>
    <PrefsCard title={t('Sur l\'accueil')}>
      <ToggleRow
        icon="ruler"
        label={t('Raccourcis de l\'accueil')}
        sub={t('Les distances toutes prêtes, sous la règle')}
        on={!hidden.includes('presets')}
        onChange={() => toggle({ key: 'presets' })}
      />
    </PrefsCard>
    <PrefsCard title={t('Dans les filtres')} foot={t('La longueur et l\'allure y restent toujours.')}>
      {OPTIONAL_FILTERS.map((f) => {
        const on = !hidden.includes(f.key)
        return (
          <ToggleRow
            key={f.key}
            icon={FILTER_ICONS[f.key]}
            label={f.label}
            sub={on ? f.hint : t('Masqué. {fixed}', { fixed: f.fixed })}
            on={on}
            onChange={() => toggle(f)}
          />
        )
      })}
    </PrefsCard>
    </>
  )
}

/**
 * Les rues déjà sur l'appareil, et le plafond qu'elles ne dépasseront pas.
 *
 * Il n'y a rien à épingler ni à choisir : les rues d'un endroit s'enregistrent
 * toutes seules quand on y cherche une boucle, et quand le budget est atteint,
 * ce sont celles dont on ne s'est pas servi depuis le plus longtemps qui
 * partent. Le dire évite deux inquiétudes : que l'app mange le téléphone, et
 * qu'il faille préparer quoi que ce soit avant de partir en voyage.
 */
function KeptStreets() {
  const [usage, setUsage] = useState(null)

  useEffect(() => {
    let vivant = true
    import('./engine/tilestore').then(({ tileUsage }) =>
      tileUsage().then((u) => {
        if (vivant) setUsage(u)
      }),
    )
    return () => {
      vivant = false
    }
  }, [])

  return (
    <PrefsCard title={t('Rues gardées')} foot={t('Gardées toutes seules dès qu\'on cherche une boucle, pour trois mois. Celles d\'une zone téléchargée restent jusqu\'à ce qu\'on la supprime.')}>
      <InfoRow icon="routes" label={t('Espace occupé')} value={usage ? offline.formatBytes(usage.bytes) : '—'} />
      {usage?.pinned > 0 && <InfoRow icon="zone" label={t('Dont zones téléchargées')} value={offline.formatBytes(usage.pinned)} />}
      <InfoRow icon="gauge" label={t('Plafond, hors zones')} value={usage ? offline.formatBytes(usage.budget) : '—'} />
    </PrefsCard>
  )
}

/**
 * Le poids de ce qui est gardé dans le petit stockage de l'app, et ce qu'il en reste.
 *
 * Tout le reste de cet écran mesure des choses qu'on peut retélécharger : des
 * tuiles, des rues. Celle-ci mesure la seule qu'on ne peut pas refaire — les
 * sorties courues — et elle est gardée là où la place est la plus comptée :
 * cinq mégaoctets pour toute l'app.
 *
 * Elle existe parce que le débordement était **silencieux**. Quand l'écriture
 * échouait, l'app sacrifiait la moitié des sorties les plus anciennes pour
 * faire de la place, et ne le disait que dans une console. On découvrait le
 * trou des mois plus tard, sans pouvoir le relier à rien.
 */
function StoredData() {
  const [info, setInfo] = useState(() => usage())
  const [freed, setFreed] = useState(null)
  if (!info) return <p className="muted small">{t('Le stockage de l\'app ne répond pas.')}</p>

  const part = Math.min(1, info.bytes / info.quota)
  const serre = part > 0.75
  return (
    <>
      {info.refusedAt && (
        <div className="notice notice--warn">
          <b>{t('Le stockage est plein.')}</b>{' '}{t('La dernière modification n\'a pas pu être enregistrée — ni favori, ni réglage, ni sortie terminée. Retire des traces ci-dessous, ou fais une sauvegarde puis efface, avant de repartir courir.')}</div>
      )}
      {info.trimmed && (
        <div className="notice notice--warn">
          <b>{t('De la place a dû être faite le {v1}.', { v1: dayOf(info.trimmed.at) })}</b>{' '}{t('Le stockage était plein :')}{' '}{/* Alléger d'abord, supprimer ensuite (`save`) : l'un, l'autre ou
              les deux, et chacun se dit autrement. */}{t('{v1} pour que la suite puisse s\'enregistrer. Les plus récentes, elles, sont intactes.', { v1: [
            info.trimmed.briefed > 0 &&
              `${info.trimmed.briefed} sorties ont perdu leur trace et leur parcours prévu, pas leurs chiffres`,
            info.trimmed.from > info.trimmed.to &&
              `${info.trimmed.from - info.trimmed.to} sorties parmi les plus anciennes ont été supprimées`,
          ]
            .filter(Boolean)
            .join(', et ') })}<button
            className="linkish"
            onClick={() => {
              forgetTrim()
              setInfo(usage())
            }}
          >{t('J\'ai lu')}</button>
        </div>
      )}

      <PrefsCard
        title={t('Sorties et favoris')}
        foot={
          freed !== null
            ? t('{v1} libérés. Les chiffres des sorties n\'ont pas bougé.', { v1: offline.formatBytes(freed) })
            : t('Une trace est le dessin de ce qu\'on a réellement couru. La retirer garde la distance, le temps, l\'allure et les tours de kilomètre : seuls le tracé sur la carte et son export s\'en vont.')
        }
      >
        <InfoRow
          icon="archive"
          label={offline.formatBytes(info.bytes)}
          sub={t('sur environ {v1} — {runs} ({v4}), {favs} ({v7}).', { v1: offline.formatBytes(info.quota), runs: tn('{history} sortie', '{history} sorties', info.counts.history, { history: info.counts.history }), v4: offline.formatBytes(info.parts.history), favs: tn('{favorites} favori', '{favorites} favoris', info.counts.favorites, { favorites: info.counts.favorites }), v7: offline.formatBytes(info.parts.favorites) })}
        >
          <div className={`gauge ${serre ? 'gauge--tight' : ''}`}>
            <i style={{ transform: `scaleX(${part})` }} />
          </div>
        </InfoRow>
        {info.counts.traces > 0 && (
          <ActionRow
            icon="routes"
            label={t('Retirer les {traces} traces gardées ({v2})', { traces: info.counts.traces, v2: offline.formatBytes(info.parts.traces) })}
            onClick={() => {
              const libere = dropTracks()
              setFreed(libere)
              setInfo(usage())
            }}
          />
        )}
      </PrefsCard>
    </>
  )
}

/** « 28 septembre » */
const dayOf = (at) => new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })

/**
 * Ce qu'on a signalé en courant, et qu'on peut retirer.
 *
 * Un signalement écarte des rues pour les six mois qui viennent : il faut
 * pouvoir le relire et le défaire. Un chantier fini, un appui de trop dans la
 * poche, et la boucle du dimanche se met à faire un crochet inexplicable —
 * cette liste est la seule façon de comprendre pourquoi, et d'y remédier.
 */
function MyReports({ mapStyle }) {
  const [items, setItems] = useState(() => activeReports())
  // Le signalement ouvert sur la carte : on voit où il est avant de le retirer.
  const [shown, setShown] = useState(null)
  return (
    <PrefsCard
      foot={
        items.length
          ? tn("{length} point écarté du routage, dans un rayon de vingt-cinq mètres. Il s'efface de lui-même au bout de six mois.", "{length} points écartés du routage, dans un rayon de vingt-cinq mètres chacun. Ils s'effacent d'eux-mêmes au bout de six mois.", items.length, { length: items.length })
          : null
      }
    >
      {items.length ? (
        items.map((r) => (
          <LinkRow
            key={r.id}
            icon="warning"
            label={kindLabel(r.kind)}
            sub={t('{day} · voir sur la carte', { day: dayOf(r.at) })}
            onClick={() => setShown(r)}
          />
        ))
      ) : (
        <InfoRow icon="warning" sub={t('Rien de signalé. En course, « Signaler un problème ici » écarte un passage fermé ou dangereux pour six mois.')} />
      )}
      {shown && (
        <Suspense fallback={null}>
          <AreaSheet
            title={kindLabel(shown.kind)}
            sub={t('Signalé le {day}', { day: new Date(shown.at).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) })}
            geometry={circlePolygon([shown.lon, shown.lat], BLOCK_RADIUS_M)}
            point={[shown.lon, shown.lat]}
            note={t('Le cercle rouge est évité par les boucles et les recalculs.')}
            removeLabel={t('Retirer ce signalement')}
            mapStyle={mapStyle}
            onClose={() => setShown(null)}
            onRemove={() => {
              setItems(removeReport(shown.id))
              setShown(null)
            }}
          />
        </Suspense>
      )}
    </PrefsCard>
  )
}

/**
 * Les zones dessinées sur la carte, que toutes les boucles contournent.
 *
 * Comme les signalements, il faut pouvoir les relire : une zone oubliée fait
 * faire un crochet que plus personne n'explique. On la renomme pour s'y
 * retrouver, on la désactive le temps qu'elle redevienne praticable — la chasse
 * ferme en février —, et on la supprime quand elle n'a plus lieu d'être.
 */
function MyZones({ zones, onZones, mapStyle }) {
  const [shown, setShown] = useState(null)
  return (
    <PrefsCard>
      {zones.length ? (
        zones.map((z) => (
          <div className="prow" key={z.id}>
            <div className="prow__btn prow__static zonerow">
              <Icon name="zone" size={19} className="prow__icon" />
              <input
                className="prow__input"
                defaultValue={z.name}
                maxLength={60}
                aria-label={t('Nom de la zone')}
                onBlur={(e) => e.target.value !== z.name && onZones(updateZone(z.id, { name: e.target.value }))}
              />
              {/* L'interrupteur d'iOS plutôt qu'une case : évitée ou ignorée,
                  le temps qu'elle redevienne praticable. */}
              <button
                role="switch"
                aria-checked={z.on !== false}
                aria-label={z.on !== false ? t('Évitée') : t('Ignorée')}
                className={`switch ${z.on !== false ? 'switch--on' : ''}`}
                onClick={() => onZones(updateZone(z.id, { on: z.on === false }))}
              >
                <i />
              </button>
              {/* « Supprimer » est dans la carte : on retire ce qu'on a vu, pas un nom. */}
              <button className="prow__act" aria-label={t('Voir {name} sur la carte', { name: z.name })} onClick={() => setShown(z)}>{t('Voir')}</button>
            </div>
          </div>
        ))
      ) : (
        <InfoRow icon="zone" sub={t('Aucune zone. Sur la carte, le cercle hachuré en pose une : boucles et recalculs passent autour.')} />
      )}
      {shown && (
        <Suspense fallback={null}>
          <AreaSheet
            title={shown.name}
            geometry={zoneShape(shown)}
            note={t('Boucles et recalculs passent autour de la zone rouge.')}
            removeLabel={t('Supprimer cette zone')}
            mapStyle={mapStyle}
            onClose={() => setShown(null)}
            onRemove={() => {
              onZones(removeZone(shown.id))
              setShown(null)
            }}
          />
        </Suspense>
      )}
    </PrefsCard>
  )
}

/**
 * Ce que les cartes hors ligne occupent, et de quoi tout reprendre.
 *
 * Un chiffre plutôt qu'une promesse : ces fichiers sont les seuls de l'app à se
 * compter en mégaoctets, et un stockage qui grossit sans qu'on puisse le voir
 * finit par être vidé par iOS — au pire moment, sans prévenir.
 */
function OfflineStorage({ mapStyle }) {
  const [total, setTotal] = useState(() => offline.totalBytes())
  const [count, setCount] = useState(() => offline.storedCount())
  const [zones, setZones] = useState(() => offline.storedZones().length)
  const [offerZones, setOfferZones] = useStored('zonePrompt')
  const [confirm, setConfirm] = useState(false)
  const [picking, setPicking] = useState(false)

  if (!offline.isAvailable()) {
    return (
      <PrefsCard>
        <InfoRow icon="layers" sub={t('Le stockage de l\'appareil ne répond pas : les cartes ne peuvent pas être gardées. Les parcours, eux, restent accessibles.')} />
      </PrefsCard>
    )
  }

  return (
    <PrefsCard foot={t('Les cinq dernières sorties gardent leur carte, au cas où le réseau tombe. Hors ligne, c\'est le fond Nuit qui sert.')}>
      <InfoRow icon="layers" label={t('Parcours avec carte')} value={String(count)} />
      <LinkRow icon="zone" label={<>{t('Zones téléchargées')}<PlusTag /></>} value={String(zones)} onClick={() => requirePlus('offline') && setPicking(true)} />
      <ToggleRow
        icon="download"
        label={t('Proposer la zone au départ')}
        sub={t('Quand une boucle traverse des carrés pas encore téléchargés.')}
        on={offerZones}
        onChange={setOfferZones}
      />
      <InfoRow icon="download" label={t('Espace occupé')} value={offline.formatBytes(total)} />
      {picking && (
        <Suspense fallback={null}>
          <ZoneSheet
            mapStyle={mapStyle}
            onClose={() => {
              setPicking(false)
              setZones(offline.storedZones().length)
              setTotal(offline.totalBytes())
            }}
          />
        </Suspense>
      )}
      {count + zones > 0 &&
        (confirm ? (
          <>
            <ActionRow icon="close" label={t('Annuler')} onClick={() => setConfirm(false)} />
            <ActionRow
              icon="ban"
              danger
              label={t('Vider les cartes')}
              onClick={async () => {
                // Les rues des zones sont épinglées dans le worker : sans ça, elles
                // resteraient sur l'appareil, gardées pour une zone qui n'existe plus.
                // Les carrés en attente partiraient sinon juste après, dans un stockage vidé.
                const { cancelQueue } = await import('./ZoneSheet.jsx')
                cancelQueue()
                const { dropZoneOnDevice } = await import('./engine/client')
                const tiles = offline.zonesStreetTiles()
                if (tiles.length) await dropZoneOnDevice(tiles).catch(() => {})
                await offline.clear()
                setTotal(0)
                setCount(0)
                setZones(0)
                setConfirm(false)
              }}
            />
          </>
        ) : (
          <ActionRow icon="ban" danger label={t('Vider les cartes hors ligne')} onClick={() => setConfirm(true)} />
        ))}
    </PrefsCard>
  )
}

/** Un réglage booléen gardé dans le stockage, vrai par défaut. */
function useStored(key) {
  const [on, setOn] = useState(() => load()[key] !== false)
  return [
    on,
    (value) => {
      setOn(value)
      save({ [key]: value })
    },
  ]
}

/**
 * Ce que l'app fait d'elle-même pendant une sortie. Tout est actif par défaut,
 * parce que c'est ce qu'on attend d'une app de course ; chaque réglage se
 * coupe pour qui court autrement. Lus au départ d'une sortie (`LiveRun.jsx`).
 */
function RunSettings({ poiPrefs, onPoiPrefs }) {
  const [reroute, setReroute] = useStored('autoReroute')
  const [finish, setFinish] = useStored('autoFinish')
  const [pause, setPause] = useStored('autoPause')
  return (
    <PrefsCard
      foot={t('Éteints, « Recalculer » et « Terminer » restent à portée de main.')}
    >
      <ToggleRow
        icon="refresh"
        label={t('Recalcul automatique')}
        on={reroute}
        onChange={setReroute}
      />
      <ToggleRow
        icon="flag"
        label={t('Arrêt automatique à l\'arrivée')}
        on={finish}
        onChange={setFinish}
      />
      <ToggleRow
        icon="pause"
        label={t('Pause automatique')}
        on={pause}
        onChange={setPause}
      />
      {Object.entries(KINDS).map(([kind, k]) => (
        <ToggleRow
          key={kind}
          icon={k.icon}
          label={t('{label} sur le parcours', { label: t(k.label) })}
          on={Boolean(poiPrefs?.[kind])}
          onChange={(on) => onPoiPrefs({ [kind]: on })}
        />
      ))}
    </PrefsCard>
  )
}

/** Ce que montre l'écran en course : les deux cases de chiffres, et s'il reste allumé. */
function ScreenSettings() {
  const [screen, setScreen] = useStored('keepScreenOn')
  const [locked, setLocked] = useStored('lockScreen')
  const [tiles, setTiles] = useState(() => load().liveTiles ?? { mid: 'auto', right: 'auto' })
  const pickTile = (slot) => (key) => {
    const next = { ...tiles, [slot]: key }
    setTiles(next)
    save({ liveTiles: next })
  }
  const tileOptions = LIVE_TILES.map((o) => ({ key: o.key, label: t(o.label) }))
  return (
    <PrefsCard
      foot={t("À droite de la distance. « Auto » montre l'allure ou la vitesse, puis ce qu'il reste.")}
    >
      <PickRow icon="gauge" label={t('Case du milieu')} value={tiles.mid ?? 'auto'} options={tileOptions} onChange={pickTile('mid')} />
      <PickRow icon="flag" label={t('Case de droite')} value={tiles.right ?? 'auto'} options={tileOptions} onChange={pickTile('right')} />
      <ToggleRow
        icon="sun"
        label={t('Écran toujours allumé')}
        sub={t('Coupé, il s\'éteint seul et la batterie dure plus longtemps')}
        on={screen}
        onChange={setScreen}
      />
      <ToggleRow
        icon="lock"
        label={t('Infos sur l\'écran verrouillé')}
        sub={t('Virage, distance et arrivée, aussi dans la Dynamic Island')}
        on={locked}
        onChange={setLocked}
      />
    </PrefsCard>
  )
}

// Au mile quand l'app est en miles : la voix compte alors ses bornes au mile.
const kmEvery = () => [
  { key: 1, label: t('Chaque {v1}', { v1: unitLabel() }) },
  { key: 2, label: t('Tous les 2 {v1}', { v1: unitLabel() }) },
  { key: 0, label: t('Jamais') },
]
const kmSays = () => [
  ['lap', t('Temps du {v1}', { v1: unitLabel() }), 'clock'],
  ['pace', t('Allure'), 'gauge'],
  ['total', t('Temps couru'), 'history'],
]
// « Anticipation des instructions » : quand la voix annonce un virage.
const LEADS = [
  { key: 'early', label: 'Tôt' },
  { key: 'normal', label: 'Moyen' },
  { key: 'late', label: 'Tard' },
]
const VOLUMES = [
  { key: 'low', label: 'Faible' },
  { key: 'medium', label: 'Moyen' },
  { key: 'high', label: 'Fort' },
]
// Ce que devient la musique le temps d'une phrase : baissée, ou en pause.
const MUSIC = [
  { key: 'duck', label: 'Baissée' },
  { key: 'pause', label: 'En pause' },
]
const timeEvery = () => [0, 5, 10, 15, 30].map((n) => ({ key: n, label: n ? t('Toutes les {n} min', { n }) : t('Jamais') }))
const RATES = [
  { key: 'slow', label: 'Lent' },
  { key: 'normal', label: 'Normal' },
  { key: 'fast', label: 'Rapide' },
]

/** Les réglages de la voix, gardés au toucher : deux pages les partagent. */
function useVoicePrefs() {
  const [prefs, setPrefs] = useState(voiceSettings)
  const change = (patch) => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    save({ voice: next })
  }
  return [prefs, change]
}

/**
 * La voix : laquelle, à quelle vitesse, et quand elle annonce.
 *
 * La plainte n° 1 dans les avis des apps concurrentes, c'est la voix : trop
 * bavarde pour les uns, muette pour les autres. Seul le confort se règle : les
 * alertes de traversée, l'écart du parcours et le « maintenant » d'un virage se
 * disent toujours. Lu au départ d'une sortie (`LiveRun.jsx`).
 */
function VoiceSetting() {
  const [prefs, change] = useVoicePrefs()
  const [voices, setVoices] = useState([])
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
    ask(true)
    return () => {
      gone = true
    }
  }, [language])

  const natural = naturalVoices(voices)
  const voiceOptions = [
    { key: null, label: t('Voix du système') },
    ...natural.map((v) => ({ key: v.id, label: v.quality === 'premium' ? t('{name} (premium)', { name: v.name }) : t('{name} (améliorée)', { name: v.name }) })),
  ]

  // Une voix robotique gardée d'avant ce tri n'est plus proposée : on rend la
  // main à celle du système, plutôt que de la garder sans la montrer.
  useEffect(() => {
    if (prefs.voiceId && voices.some((v) => v.id === prefs.voiceId) && !natural.some((v) => v.id === prefs.voiceId)) change({ voiceId: null })
  }, [voices])

  return (
    <PrefsCard>
      {/* Rien à choisir tant qu'iOS n'a que la voix de base : la ligne ne s'affiche pas. */}
      {natural.length > 0 && (
        <PickRow
          icon="volume"
          label={t('Voix utilisée')}
          value={prefs.voiceId ?? null}
          shown={natural.find((v) => v.id === prefs.voiceId)?.name ?? t('Voix du système')}
          options={voiceOptions}
          onChange={(voiceId) => change({ voiceId })}
        />
      )}
      <PickRow icon="volume" label={t('Volume de la voix')} value={prefs.volume ?? 'high'} options={VOLUMES} onChange={(volume) => change({ volume })} />
      <PickRow
        icon="volumeOff"
        label={t('Musique')}
        value={prefs.music ?? 'duck'}
        options={MUSIC}
        onChange={(music) => change({ music })}
      />
      <PickRow icon="gauge" label={t('Débit')} value={prefs.rate ?? 'normal'} options={RATES} onChange={(rate) => change({ rate })} />
      <PickRow
        icon="turnRight"
        label={t('Anticipation des instructions')}
        value={prefs.lead}
        options={LEADS}
        onChange={(lead) => change({ lead })}
      />
      <LinkRow icon="play" label={t('Écouter la voix')} onClick={() => preview()} />
    </PrefsCard>
  )
}

/** Ce que la voix dit en chemin : les bornes, le temps couru, l'écart à l'allure. */
function AnnounceSettings() {
  const [prefs, change] = useVoicePrefs()
  return (
    <PrefsCard
      foot={t('La distance est toujours dite. À vélo, tous les 5 ou 10 km.')}
    >
      <PickRow icon="flag" label={units() === 'mi' ? t('Miles') : t('Kilomètres')} value={prefs.km} options={kmEvery()} onChange={(km) => change({ km })} />
      {prefs.km !== 0 &&
        kmSays().map(([key, label, icon]) => (
          <ToggleRow key={key} icon={icon} label={label} on={prefs[key]} onChange={(on) => change({ [key]: on })} />
        ))}
      <PickRow
        icon="clock"
        label={t('Rappel du temps couru')}
        value={prefs.timeEvery ?? 0}
        options={timeEvery()}
        onChange={(timeEvery) => change({ timeEvery })}
      />
      <ToggleRow
        icon="trendUp"
        label={t('Écart à l\'allure visée')}
        on={prefs.target}
        onChange={(target) => change({ target })}
      />
    </PrefsCard>
  )
}

/**
 * L'écran de verrouillage pendant une sortie guidée.
 *
 * Trois conditions, et il suffit qu'une manque pour que l'écran reste noir
 * sans un mot : iOS assez récent, activités autorisées dans Réglages, extension
 * embarquée. L'app les vérifie, et ne parle que quand ça coince. La signature
 * de l'extension n'est plus contrôlée ici : l'App Store et TestFlight signent
 * toujours l'app et son extension ensemble, et nommer un autre installateur
 * suffit à faire refuser l'app par Apple.
 */
function LockScreenSetting() {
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
 * Quelle version tourne, exactement.
 *
 * Deux numéros, parce qu'ils peuvent différer : celui du **paquet installé**,
 * lu par iOS, et celui de l'**interface** compilée dedans. Une réinstallation
 * ratée laisse le premier en arrière ; un cache tenace, le second. Sans les
 * afficher, on cherche un bogue dans du code que le téléphone n'exécute même
 * pas — c'est arrivé.
 */
function BuildStamp() {
  const web = import.meta.env.VITE_BUILD || null
  const commit = (import.meta.env.VITE_COMMIT || '').slice(0, 7)
  const [app, setApp] = useState(null)

  useEffect(() => {
    if (!isNative()) return
    import('./native').then((n) => n.appVersion()).then(setApp)
  }, [])

  const parts = [
    app ? t('app {version} (build {build})', { version: app.version, build: app.build }) : null,
    web ? `interface build ${web}` : t('interface de développement'),
    commit || null,
  ].filter(Boolean)

  return (
    <p className="muted small">
      {parts.join(' · ')}
      {app && web && app.build !== String(web) && (
        <>
          {' '}— <b>{t('les deux numéros diffèrent')}</b>{' '}{t(': l\'app affiche une interface plus ancienne que celle qu\'elle contient. Ferme-la complètement et rouvre-la ; si ça persiste, réinstalle-la.')}</>
      )}
    </p>
  )
}

/**
 * Où est passé le temps de la dernière recherche.
 *
 * Tout se calcule ici, sur l'appareil, et « c'est long » peut vouloir dire trois
 * choses très différentes : les rues qui arrivent mal, le graphe qui se
 * construit, ou les altitudes qu'un service public met des secondes à rendre.
 * Le détail tient en une ligne et se lit en bas de chez soi, réseau du moment
 * compris — c'est ce qui permet d'aller corriger le bon endroit.
 */
function LastSearch() {
  const last = load().lastSearch
  if (!last) return null
  // Deux décimales sous la seconde : c'est là que se jouent les étapes qu'on
  // cherche à raccourcir, et « 0,0 s » n'apprend rien.
  const s = (v) => `${(v ?? 0).toFixed(v >= 1 ? 1 : 2).replace('.', dec())} s`
  // Les rues préparées en fond ne coûtent rien à la recherche : le dire ainsi
  // évite de lire deux zéros comme une mesure ratée.
  const ready = !last.fetch && !last.graph
  const parts = [
    ready ? t('rues déjà prêtes') : `rues ${s(last.fetch)}`,
    ready ? null : `graphe ${s(last.graph)}`,
    t('itinéraires {v1}', { v1: s(last.routing) }),
    last.elevation ? `altitude ${s(last.elevation)}` : null,
  ].filter(Boolean)
  // D'où venaient les rues : la carte livrée, les archives en ligne, Overpass,
  // ou l'appareil. C'est la première question quand une recherche traîne.
  const venues = last.sources
    ? Object.entries(last.sources)
        .map(([quoi, n]) => `${n} ${quoi}`)
        .join(', ')
    : null

  return (
    <p className="muted small">{t('Dernier calcul : {km} km en {v2} — {v3}{v4}{v5}', { km: last.km, v2: s(last.total), v3: parts.join(' · '), v4: last.nodes ? t(' ({v1} nœuds)', { v1: last.nodes.toLocaleString(locale()) }) : '', v5: venues ? t(' · rues : {venues}', { venues }) : '' })}</p>
  )
}

/**
 * Emporter ses données, et les remettre.
 *
 * Favoris, sorties et réglages vivent dans cet appareil, et nulle part
 * ailleurs : c'est le principe de l'app, mais ça veut dire qu'une
 * réinstallation les emporte. Un fichier suffit à les retrouver — et il se
 * range où l'on veut, sans compte.
 */
function BackupRows({ onRestored }) {
  const [message, setMessage] = useState(null)

  const backup = async () => {
    const stamp = new Date().toISOString().slice(0, 10)
    await saveTextFile(`lacet-sauvegarde-${stamp}.json`, exportAll(), 'application/json')
    setMessage(t('Sauvegarde écrite. Garde-la hors du téléphone si tu comptes réinstaller l’app.'))
  }

  const restore = async (file) => {
    if (!file) return
    try {
      const { favorites, history, left } = importAll(await file.text())
      // L'écran relit tout de suite ce qui vient d'être écrit : laissé à ses
      // listes d'avant, il les aurait réécrites par-dessus à la première occasion.
      onRestored?.()
      // Ce que les plafonds ont laissé dehors se dit, au lieu de disparaître.
      const dehors = [
        left.favorites > 0 && tn('{favorites} favori (plafond de {MAX_FAVORITES})', '{favorites} favoris (plafond de {MAX_FAVORITES})', left.favorites, { favorites: left.favorites, MAX_FAVORITES }),
        left.history > 0 && tn('{history} sortie (plafond de {MAX_HISTORY})', '{history} sorties (plafond de {MAX_HISTORY})', left.history, { history: left.history, MAX_HISTORY }),
        left.places > 0 && tn('{places} départ nommé (plafond de {MAX_PLACES})', '{places} départs nommés (plafond de {MAX_PLACES})', left.places, { places: left.places, MAX_PLACES }),
      ].filter(Boolean)
      setMessage(
        t('Restauré : {favorites} parcours en favori, {history} sorties.', { favorites, history }) +
          (dehors.length ? t(' Pas de place pour {v1}.', { v1: dehors.join(', ') }) : ''),
      )
    } catch (error) {
      setMessage(t(error.message))
    }
  }

  return (
    <PrefsCard foot={message ?? t('Un fichier qui emporte favoris, sorties et réglages — à garder ailleurs avant de supprimer l\'app, qui les effacerait.')}>
      <ActionRow icon="fileExport" label={t('Sauvegarder')} onClick={backup} />
      <ActionRow icon="fileImport" label={t('Restaurer')} accept="application/json,.json" onFile={restore} />
    </PrefsCard>
  )
}

/** Ce que dit la ligne Lacet+ : d'où vient l'accès, ou qu'il n'y en a pas. */
function plusSummary({ channel, subscribed }) {
  if (channel === 'beta') return t('Activé, offert pendant la bêta')
  if (channel === 'store') return subscribed ? t('Abonnement actif') : t('Cartes hors ligne, A à B, survol 3D…')
  return t('Activé, tout est inclus')
}

// La page d'Apple où se gèrent et se résilient les abonnements.
const MANAGE_URL = 'https://apps.apple.com/account/subscriptions'

/**
 * La page Lacet+ de « Mon compte » : l'état, l'offre, la restauration et la
 * résiliation — Apple veut qu'on puisse gérer son abonnement depuis l'app.
 */
function PlusSettings() {
  const plus = usePlus()
  const [note, setNote] = useState('')
  const store = canBuy(plus.channel)
  const manage = () => import('./native').then((m) => m.openExternal(MANAGE_URL))
  const restoreNow = () =>
    restore()
      .then((found) => setNote(found ? t('Abonnement retrouvé.') : t('Aucun abonnement trouvé sur cet identifiant Apple.')))
      .catch(() => setNote(t('L’App Store n’a pas répondu. Réessaie dans un instant.')))
  return (
    <>
      {/* L'état d'abord, en grand : c'est la question qu'on se pose en ouvrant. */}
      <div className="plus__hero">
        <Logo size={76} />
        <b>Lacet+</b>
        <span className={plus.active ? 'plus__state' : ''}>
          {plus.active && <Icon name="check" size={15} />}
          {plus.active ? plusSummary(plus) : t('Plus de boucles, plus de cartes, plus loin.')}
        </span>
        {!plus.active && (
          <button className="btn btn--solid btn--big" onClick={() => openPaywall()}>{t('Voir les offres')}</button>
        )}
      </div>

      <PrefsCard title={plus.active ? t('Inclus avec Lacet+') : t('Ce que Lacet+ ajoute')} foot={t('La note A, B, C, le guidage vocal et le SOS restent gratuits, toujours.')}>
        <Benefits owned={plus.active} />
      </PrefsCard>

      {store && (
        <PrefsCard title={t('Abonnement')}>
          {/* Un testeur a déjà tout : l'offre reste une simple ligne, là pour le
              relecteur d'Apple, que son reçu fait passer pour un testeur. */}
          {plus.active && !plus.subscribed && <ActionRow icon="info" label={t('Voir les offres')} onClick={() => openPaywall()} />}
          {plus.subscribed && <ActionRow icon="sliders" label={t('Gérer l\'abonnement')} onClick={manage} />}
          <ActionRow icon="refresh" label={t('Restaurer mes achats')} sub={note || undefined} onClick={restoreNow} />
        </PrefsCard>
      )}
    </>
  )
}
