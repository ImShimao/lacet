/**
 * Mon compte : un sommaire d'une seule page, et une page par sujet.
 *
 * Deux onglets cachaient la moitié des réglages, et dix-sept lignes pareilles
 * obligeaient à lire pour trouver. Le sommaire montre maintenant ce qui règle
 * la course en quatre images, puis une ligne par page, avec l'état du moment.
 * Les pages sont dans `AccountRun.jsx`, `AccountPlan.jsx` et `AccountData.jsx`.
 *
 * Tout y est local à l'appareil — c'est le propos de l'écran, et la raison
 * pour laquelle il ne dépend de rien d'autre que du stockage de l'app.
 *
 * La page ouverte est tenue par l'app (`page`, `onPage`) : c'est son en-tête
 * qui porte le retour au sommaire, et l'onglet le referme quand on y revient.
 */

import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import Logo from './Logo.jsx'
import PlusTag from './PlusTag.jsx'
import About, { Legal, Privacy, Sources, Terms } from './About.jsx'
import { DataPage, OfflinePage } from './AccountData.jsx'
import { Block, Go, Note } from './AccountParts.jsx'
import { RunTilePic } from './AccountPics.jsx'
import { HomePage, LanguagePage, LookPage, SearchPage } from './AccountPlan.jsx'
import { AutoPage, SafetyPage, ScreenPage, VoicePage } from './AccountRun.jsx'
import { Gains } from './Paywall.jsx'
import { ActionRow, InfoRow, LinkRow, PrefsCard } from './Prefs.jsx'
import { Avatar, ProfileSettings, useIdentity } from './Profile.jsx'
import GradesPage from './GradesPage.jsx'
import { SECTIONS, isAvailable, parentOf } from './accountSections.js'
import { ACCENTS, THEMES, useAppearance } from './appearance'
import { circlePolygon, zoneShape } from './circle'
import { BLOCK_RADIUS_M } from './engine/blocked'
import * as offline from './offlineMaps'
import { isAndroid } from './android'
import { isNative } from './platform'
import { canBuy, openPaywall, restore, tip, usePlus } from './plus'
import { presets } from './presets'
import { activeReports, kindLabel, removeReport } from './reports'
import { loopCount } from './request'
import { load } from './storage'
import { fromKm, unitLabel } from './units'
import { useSwipeBack } from './useSwipeBack.js'
import { voiceSettings } from './voice'
import { removeZone, updateZone } from './zones'
import { LANGUAGES, dec, lang, locale, t, tn } from './i18n'

// Chargée au premier point relu : MapLibre n'a pas à peser sur l'ouverture de Mon compte.
const AreaSheet = lazy(() => import('./AreaSheet.jsx'))

export default function Account({ page = null, onPage = () => {}, ...props }) {
  const top = useRef(null)
  // Où l'on en était dans le sommaire au moment d'ouvrir une page.
  const summaryAt = useRef(0)
  const scroller = () => top.current?.closest('.side__body') ?? null
  const known = SECTIONS.some((s) => s.key === page)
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
    <div key={known ? page : 'summary'} className={`panel acct mine ${known ? 'acct--page' : ''} ${motion}`} ref={top}>
      {known ? <SectionPage page={page} onPage={onPage} {...props} /> : <Summary onPage={open} {...props} />}
    </div>
  )
}

/** Ce que dit chaque entrée du sommaire : l'état du moment, plutôt qu'une description. */
function summaryOf(key, { params, history, look }) {
  const saved = load()
  switch (key) {
    case 'voice': {
      const { km } = voiceSettings()
      return km === 0 ? t('sans les kilomètres') : km === 2 ? t('tous les 2 {unit}', { unit: unitLabel() }) : t('à chaque {unit}', { unit: unitLabel() })
    }
    case 'screen': {
      const { mid = 'auto', right = 'auto' } = saved.liveTiles ?? {}
      return mid === 'auto' && right === 'auto' ? t('temps, allure') : t('tes deux chiffres')
    }
    case 'run':
      return [['autoPause', 'pause'], ['autoReroute', 'recalcul'], ['autoFinish', 'arrêt']].filter(([k]) => saved[k] !== false).map(([, word]) => t(word)).join(', ') || t('tout est éteint')
    case 'safety':
      return saved.emergencyContact || t('personne à prévenir')
    case 'search':
      return tn('{n} boucle', '{n} boucles', loopCount(params), { n: loopCount(params) })
    case 'home':
      return `${presets(params.sport === 'bike' ? 'bike' : 'run').map((v) => String(v).replace('.', dec())).join(' · ')} ${unitLabel()}`
    case 'appearance':
      return (
        <>
          <i className="mine__swatch" aria-hidden="true" />
          {t(ACCENTS.find((a) => a.key === look.accent)?.label)}, {t(THEMES.find((o) => o.key === look.theme)?.label).toLowerCase()}
        </>
      )
    case 'language':
      return `${LANGUAGES.find((l) => l.key === lang())?.label}, ${unitLabel()}`
    case 'offline': {
      const zones = offline.storedZones().length
      return zones ? tn('{n} zone', '{n} zones', zones, { n: zones }) : null
    }
    case 'data':
      return history.length ? tn('{n} sortie', '{n} sorties', history.length, { n: history.length }) : null
    default:
      return null
  }
}

const RUN_TILES = [['voice', 'Voix'], ['screen', 'Écran de course'], ['run', 'Automatique'], ['safety', "Contact d'urgence"]]
const GROUPS = [
  ['Avant de partir', [['search', 'Recherche', 'search'], ['home', 'Accueil', 'home']]],
  ["L'app", [['appearance', 'Apparence', 'palette'], ['language', 'Langue et unités', 'globe'], ['offline', 'Cartes hors ligne', 'download'], ['data', 'Mes données', 'archive'], ['about', 'À propos', 'info']]],
]

/** Le sommaire : qui l'on est, Lacet+, la course en images, puis une ligne par page. */
function Summary({ onPage, params, history = [] }) {
  // Relu à chaque retour de la page Profil : le sommaire est recréé.
  const [me] = useIdentity()
  const plus = usePlus()
  const state = { params, history, look: useAppearance() }
  const facts = [
    params.weekly_km > 0 && t('{km} {unit} par semaine', { km: Math.round(fromKm(params.weekly_km)), unit: unitLabel() }),
    `${params.weight_kg || 70} ${t('kg')}`,
  ].filter(Boolean)
  return (
    <>
      <button className="mine__who" onClick={() => onPage('profile')}>
        <Avatar photo={me.photo} icon="user" />
        <span>
          <b>{me.name.trim() || t('Ton profil')}</b>
          <small>{facts.join(' · ')}</small>
        </span>
        <Icon name="chevronRight" size={19} />
      </button>

      <button className="tinted" onClick={() => onPage('plus')}>
        <Logo size={46} />
        <span><b>Lacet+</b><small>{plusSummary(plus)}</small></span>
        <Icon name={plus.active ? 'check' : 'chevronRight'} size={20} />
      </button>

      {isNative() && (
        <Block title="En course">
          <div className="mine__tiles">
            {RUN_TILES.map(([key, label]) => (
              <button key={key} onClick={() => onPage(key)}>
                <RunTilePic name={key} />
                <b>{t(label)}</b>
                <small>{summaryOf(key, state)}</small>
              </button>
            ))}
          </div>
        </Block>
      )}

      {GROUPS.map(([title, rows]) => (
        <Block key={title} title={title}>
          <div>
            {rows.filter(([key]) => isAvailable(key)).map(([key, label, icon]) => (
              <Go key={key} icon={icon} label={key === 'offline' ? <>{t(label)}<PlusTag /></> : label} value={summaryOf(key, state)} onClick={() => onPage(key)} />
            ))}
          </div>
        </Block>
      ))}
      {isNative() && !isAndroid() && <Coffee ready={canBuy(plus.channel)} />}
      <Note icon="lock">{t('Sans compte : tout reste sur ton téléphone.')}</Note>
    </>
  )
}

/**
 * « Offrir un café » : un merci par achat dans l'app, qui ne débloque rien ; Lacet+ reste
 * l'abonnement. Tant que l'App Store ne peut pas l'encaisser, la carte le dit et ne se touche pas.
 */
function Coffee({ ready }) {
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState(null)
  const offer = async () => {
    setBusy(true)
    try {
      const result = await tip()
      setSaid({ paid: t('Merci, vraiment. Ça aide Lacet à continuer.'), unavailable: t('Le café n\'est pas encore disponible.') }[result])
    } catch {
      setSaid(t('L’App Store n’a pas répondu. Réessaie dans un instant.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <button className={`tinted ${ready ? '' : 'tinted--quiet'}`} onClick={offer} disabled={!ready || busy}>
      <Icon name="coffee" size={26} />
      <span role="status">
        <b>{t('Offrir un café')}</b>
        <small>{said ?? (ready ? t('Un coup de pouce, sans abonnement') : t('Bientôt, à la sortie sur l’App Store'))}</small>
      </span>
    </button>
  )
}

/** Une page de « Mon compte ». */
function SectionPage({ page, onPage, mapStyle, cycleways = false, onMap = () => {}, params, poiPrefs, onPoiPrefs, onClearData, onProfile, onRestored, zones = [], onZones = () => {}, history = [], saved = [], onOldRuns, onFreeSpace, onReplayTour }) {
  switch (page) {
    case 'profile':
      return <ProfileSettings params={params} history={history} onProfile={onProfile} />
    case 'plus':
      return <PlusSettings />
    case 'voice':
      return <VoicePage />
    case 'screen':
      return <ScreenPage params={params} />
    case 'run':
      return <AutoPage poiPrefs={poiPrefs} onPoiPrefs={onPoiPrefs} />
    case 'safety':
      return <SafetyPage params={params} />
    case 'search':
      return <SearchPage params={params} onProfile={onProfile} />
    case 'home':
      return <HomePage params={params} onProfile={onProfile} />
    case 'appearance':
      return <LookPage mapStyle={mapStyle} cycleways={cycleways} onMap={onMap} />
    case 'language':
      return <LanguagePage />
    case 'offline':
      return <OfflinePage mapStyle={mapStyle} history={history} saved={saved} />
    case 'data':
      return <DataPage history={history} zones={zones} onPage={onPage} onFreeSpace={onFreeSpace} onOldRuns={onOldRuns} onRestored={onRestored} onClearData={onClearData} />
    case 'reports':
      return <MyReports mapStyle={mapStyle} />
    case 'zones':
      return <MyZones zones={zones} onZones={onZones} mapStyle={mapStyle} />
    case 'about':
      return <About version={<BuildStamp />} diagnostic={<LastSearch />} onPage={onPage} onReplayTour={onReplayTour} />
    case 'grades':
      return <GradesPage sport={params.sport} />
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
          ? t('Tes prochaines boucles en tiennent compte. Tout s’efface seul au bout de six mois, « Impraticable » au bout d’un mois.')
          : null
      }
    >
      {items.length ? (
        items.map((r) => (
          <LinkRow
            key={r.id}
            icon="warning"
            label={kindLabel(r.kind)}
            sub={[r.name, t('{day} · voir sur la carte', { day: dayOf(r.at) })].filter(Boolean).join(' · ')}
            onClick={() => setShown(r)}
          />
        ))
      ) : (
        <InfoRow icon="warning" sub={t('Rien de signalé. En course, touche « Signaler » : tes prochaines boucles en tiendront compte.')} />
      )}
      {shown && (
        <Suspense fallback={null}>
          <AreaSheet
            title={kindLabel(shown.kind)}
            sub={t('Signalé le {day}', { day: new Date(shown.at).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) })}
            geometry={shown.line ? { type: 'LineString', coordinates: shown.line } : circlePolygon([shown.lon, shown.lat], BLOCK_RADIUS_M)}
            point={[shown.lon, shown.lat]}
            good={shown.kind === 'walk'}
            note={shown.kind === 'walk' ? t('Un trottoir longe cette rue : tu l’as vu.') : shown.line ? t('La rue en rouge est évitée par tes prochaines boucles.') : t('Le cercle rouge est évité par les boucles et les recalculs.')}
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
                onBlur={(e) => {
                  if (e.target.value === z.name) return
                  const next = updateZone(z.id, { name: e.target.value })
                  e.target.value = next.find((other) => other.id === z.id).name
                  onZones(next)
                }}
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

/** Ce que dit la ligne Lacet+ : d'où vient l'accès, ou ce qu'on y gagnerait. */
function plusSummary({ channel, subscribed }) {
  if (channel === 'beta') return t('Offert pendant la bêta')
  if (channel === 'store') return subscribed ? t('Abonnement actif') : t('Plus de boucles, plus de cartes.')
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
          {plusSummary(plus)}
        </span>
        {!plus.active && <button className="btn btn--solid btn--big" onClick={() => openPaywall()}>{t('Voir les offres')}</button>}
      </div>
      <Gains />
      <Note icon="check">{t('Note A B C, voix et SOS : toujours gratuits')}</Note>
      {canBuy(plus.channel) && (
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
