/**
 * Mes parcours : les sorties déjà faites et les favoris.
 *
 * Séparé d'`App.jsx` parce que rien d'autre ne s'en sert : le bilan des
 * sorties, le calcul d'allure et la commande de carte hors ligne ne parlent
 * qu'à cet écran. Les garder au milieu du reste obligeait à traverser le
 * classement des itinéraires pour trouver le bouton qui télécharge une carte.
 */

import { oldGrade } from './regrade'
import { load, locked, save } from './storage'
import { useMemo, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import { Mark } from './Logo.jsx'
import { isAndroid } from './android'
import { duration, haversine, km, pace } from './format'
import * as offline from './offlineMaps'
import { sketch } from './routeDraw'
import OfflineControl from './OfflineControl.jsx'
import { RenameField } from './RunDetail.jsx'
import { Lace } from './Progress.jsx'
import { LoopShape } from './RouteCards.jsx'
import { metres } from './SafetyPanel.jsx'
import { weeksOf } from './progress'
import { capitalize, minutes } from './runFormat'
import { monthChallenge, streaks } from './streaks'
import { goalProgress, monthKey, monthLabel, monthName } from './monthSummary'
import { paceLabel, unitLabel } from './units'

import { t, tn, locale } from './i18n'
import { routeName } from './stepText'
export default function Library({ saved, history, here = null, runs = true, initialView, onOpen, onOpenRun, onImport, importProgress, onExplore, onRename, onForget, profile, mapStyle, onOldRuns = null, onProgress = null, onReport = null }) {
  // S'ouvrir sur ce qui existe : un premier favori gardé avant toute sortie
  // tombait sinon sur « Aucune sortie enregistrée », et semblait perdu. Un avis
  // qui y mène (« 40 favoris, c'est le plafond ») ouvre là où il le dit.
  const [view, setView] = useState(
    // Hors de l'app, pas de sortie enregistrée : seulement les favoris.
    () => (runs ? (initialView ?? (history.length === 0 && saved.length > 0 ? 'saved' : 'history')) : 'saved'),
  )
  // Les filtres de l'historique : quelle activité, quel mois. Les totaux
  // suivent — « combien ai-je couru en août » est la question qu'on se pose.
  const [sport, setSport] = useState('all')
  const [month, setMonth] = useState('all')
  // « Retrouver » : un mot, une activité, un mois. Replié, il ne filtre plus rien.
  const [finding, setFinding] = useState(false)
  const [text, setText] = useState('')
  const [sort, setSort] = useState('recent')
  const stopFinding = () => {
    setFinding(false)
    setText('')
    setSort('recent')
    setSport('all')
    setMonth('all')
  }
  const months = useMemo(() => [...new Set(history.map((r) => monthKey(r.ranAt)).filter(Boolean))], [history])
  const words = plain(text)
  const named = (r) => !words || plain(routeName(r.name)).includes(words)
  const shown = history.filter(
    (r) => named(r) && (sport === 'all' || (r.sport || 'run') === sport) && (month === 'all' || monthKey(r.ranAt) === month),
  )
  const paceS = (r) => (r.actual_duration_s > 0 && r.actual_distance_m >= 1000 ? r.actual_duration_s / r.actual_distance_m : Infinity)
  const sorted = sort === 'recent' ? shown : [...shown].sort(sort === 'long' ? (a, b) => (b.actual_distance_m || 0) - (a.actual_distance_m || 0) : (a, b) => paceS(a) - paceS(b))
  // Les favoris ont leur propre tri, gardé d'une visite à l'autre : on en ouvre
  // un, on revient, et la liste n'a pas bougé. « Récents » est leur ordre de garde.
  const [favSort, setFavSort] = useState(() => load().favoriteSort ?? 'recent')
  const away = (r) => (here && r.geometry?.length ? haversine(here, r.geometry[0]) : Infinity)
  const favOrder = {
    near: here && ((a, b) => away(a) - away(b)),
    distance: (a, b) => a.distance_m - b.distance_m,
    name: (a, b) => routeName(a.name).localeCompare(routeName(b.name), locale(), { numeric: true }),
  }
  const favBy = favOrder[favSort] ? favSort : 'recent'
  const favs = saved.filter(named)
  if (favBy !== 'recent') favs.sort(favOrder[favBy])
  const all = view === 'history' ? sorted : favs
  // Soixante lignes d'abord : l'historique n'a pas de limite, et chacune
  // dessine sa vignette et interroge sa carte hors ligne. La suite vient au
  // bouton, en bas de liste.
  const [limit, setLimit] = useState(PAGE)
  const rows = all.slice(0, limit)
  // Comptés une fois pour toute la liste, et non refaits à chaque ligne : les
  // parcours qui partagent une carte hors ligne (`keyOf`), et les sorties de
  // chaque mois. Refaits ligne par ligne, mille sorties coûtaient un million de
  // comparaisons à chaque rendu.
  const shared = useMemo(() => {
    const counts = new Map()
    for (const r of [...saved, ...history]) counts.set(offline.keyOf(r), (counts.get(offline.keyOf(r)) ?? 0) + 1)
    return counts
  }, [saved, history])
  const byMonth = useMemo(() => {
    const groups = new Map()
    for (const r of shown) groups.set(monthKey(r.ranAt), [...(groups.get(monthKey(r.ranAt)) ?? []), r])
    return groups
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, sport, month, words])

  // Un filtre qui ne rend rien n'est pas un premier passage : des sorties existent.
  const filtered = view === 'history' ? history.length > 0 : saved.length > 0
  // Peu de favoris : la liste d'abord, puis de quoi en garder d'autres.
  const few = view === 'saved' && saved.length > 0 && saved.length < FEW

  return (
    <div className="panel">
      <div className="libhead">
      {runs && <div className="seg">
        <button aria-pressed={view === 'history'} onClick={() => setView('history')}>
          {/* « (0) » sur un compte vide n'apprend rien : le compte vient avec la première. */}{t('Sorties{v1}', { v1: history.length > 0 && ` ${history.length}` })}</button>
        <button aria-pressed={view === 'saved'} onClick={() => setView('saved')}>{t('Favoris{v1}', { v1: saved.length > 0 && ` ${saved.length}` })}</button>
      </div>}
      {(history.length > 0 || saved.length > 0) && (
        <button className="findbtn" onClick={finding ? stopFinding : () => setFinding(true)} aria-expanded={finding} aria-label={finding ? t('Fermer') : t('Retrouver')}>
          <Icon name={finding ? 'close' : 'search'} size={22} />
        </button>
      )}
      </div>

      {view === 'history' && history.length > 0 && !finding && (
        <>
          <Week history={history} goalKm={profile?.weekly_km} />
          <Tiles history={history} goalKm={profile?.monthly_km} onProgress={onProgress} />
        </>
      )}

      {finding && (
        <input className="field findname" type="search" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Un nom, une rue…')} aria-label={t('Retrouver')} />
      )}
      {finding && view === 'history' && (
        <div className="histfilter">
          <div className="chips" role="radiogroup" aria-label={t('Activité')}>
            {/* Sans icône : à 390 px, elles prenaient la place du nom du mois, à côté. */}
            {[
              ['all', t('Tout')],
              ['run', t('Course')],
              ['bike', t('Vélo')],
            ].map(([key, label]) => (
              <button key={key} role="radio" aria-checked={sport === key} className={`chip ${sport === key ? 'chip--on' : ''}`} onClick={() => setSport(key)}>
                {label}
              </button>
            ))}
          </div>
          <select className="histfilter__month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t('Mois')}>
            <option value="all">{t('Tous les mois')}</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </div>
      )}
      {finding && view === 'history' && (
        <div className="seg" role="radiogroup" aria-label={t('Trier')}>
          {[['recent', t('Récentes')], ['long', t('Longues')], ['fast', t('Rapides')]].map(([key, label]) => (
            <button key={key} role="radio" aria-checked={sort === key} aria-pressed={sort === key} onClick={() => setSort(key)}>{label}</button>
          ))}
        </div>
      )}

      {/* En tête, et non au bout de la liste : avec beaucoup de favoris, il fallait
          l'y chercher. Caché pendant une recherche, où le clavier prend la place,
          mais jamais démonté : un import en cours garde ce qu'il affiche. */}
      {view === 'saved' && onImport && (
        <div hidden={finding}>
          <ImportRow onImport={onImport} progress={importProgress} />
        </div>
      )}
      {view === 'saved' && saved.length > 1 && (
        <div className="seg" role="radiogroup" aria-label={t('Trier')}>
          {[['recent', t('Récents')], ['near', t('Proches')], ['distance', t('Distance')], ['name', t('Nom')]]
            .filter(([key]) => key !== 'near' || here)
            .map(([key, label]) => (
              <button
                key={key}
                role="radio"
                aria-checked={favBy === key}
                onClick={() => {
                  setFavSort(key)
                  save({ favoriteSort: key })
                }}
              >{label}</button>
            ))}
        </div>
      )}

      {rows.length === 0 ? (
        <div className={`empty ${filtered ? '' : 'empty--first'}`}>
          {filtered ? (
            <span className="empty__icon">
              <Icon name="routes" size={22} />
            </span>
          ) : (
            // Le fil de la marque traverse l'écran, comme à l'ouverture de l'app. La
            // clé le redessine en passant des sorties aux favoris.
            <svg key={view} className="launch__mark" viewBox="-60 0 184 64" aria-hidden="true">
              <Mark logo={{ ink: 'var(--surface)', line: 'var(--accent)' }} />
            </svg>
          )}
          {/* Un titre court, puis une ligne : le bouton dessous dit déjà où aller. */}
          {filtered ? (
            <p>{view === 'history' ? t('Aucune sortie pour ce filtre.') : t('Aucun favori à ce nom.')}</p>
          ) : view === 'history' ? (
            <>
              <b>{locked() ? t('Tes sorties sont à l’abri') : t('Pas encore de sortie')}</b>
              <p>{locked() ? t('Mais leur rangement ne s’ouvre pas. Ferme Lacet, puis rouvre-la.') : t('Chaque sortie s\'enregistre ici, avec son temps et sa trace.')}</p>
            </>
          ) : (
            <>
              <b>{t('Aucun favori')}</b>
              <p>{t('Le cœur, sous une proposition, la garde ici.')}</p>
            </>
          )}
          {/* Un écran vide qui dit « va ailleurs » sans y mener laisse chercher
              l'onglet du regard : le bouton y emmène. Pas pour un filtre qui ne
              rend rien — il y a déjà des sorties, et l'on veut changer de filtre. */}
          {onExplore && !filtered && (
            <button className="btn btn--primary" onClick={onExplore}>
              <Icon name="search" size={17} />{t('Trouver une boucle')}</button>
          )}
        </div>
      ) : (
        <>
          <div className={view === 'history' ? 'list list--runs' : 'favs'}>
            {rows.map((r, i) => view === 'saved' ? (
              <Favorite key={offline.keyOf(r)} route={r} shared={shared.get(offline.keyOf(r)) > 1} away={favBy === 'near' ? away(r) : null} mapStyle={mapStyle} onOpen={() => onOpen(r)} onRename={onRename} onForget={onForget} />
            ) : (
              // Une clé qui suit la ligne, pas sa place : retirer une ligne
              // faisait sinon hériter la suivante de sa confirmation ouverte.
              <div key={r.ranAt || offline.keyOf(r)} className="list__group">
              {sort === 'recent' && monthKey(r.ranAt) !== monthKey(rows[i - 1]?.ranAt) && (
                <MonthHeader
                  label={monthName(monthKey(r.ranAt))}
                  runs={byMonth.get(monthKey(r.ranAt)) ?? []}
                  onReport={onReport && monthKey(r.ranAt) ? () => onReport(monthKey(r.ranAt)) : null}
                />
              )}
              <Item
                route={r}
                shared={shared.get(offline.keyOf(r)) > 1}
                mapStyle={mapStyle}
                dated={sort !== 'recent'}
                onOpen={() => onOpenRun(r)}
                onRename={onRename}
                onForget={onForget}
              />
              </div>
            ))}
          </div>
          {all.length > rows.length && (
            <button className="btn" onClick={() => setLimit(limit + PAGE)}>{t('Afficher les suivantes ({v1})', { v1: all.length - rows.length })}</button>
          )}
        </>
      )}

      {few && (
        <div className="empty empty--first empty--more">
          <svg className="launch__mark" viewBox="-60 0 184 64" aria-hidden="true">
            <Mark logo={{ ink: 'var(--surface)', line: 'var(--accent)' }} />
          </svg>
          <p>{t('Le cœur, sous une proposition, la garde ici.')}</p>
          {onExplore && (
            <button className="btn btn--primary" onClick={onExplore}>
              <Icon name="search" size={17} />{t('Trouver une boucle')}</button>
          )}
        </div>
      )}

      {view === 'history' && onOldRuns && (
        <div className="import">
          <button className="btn" onClick={onOldRuns}>
            <Icon name="history" size={17} />{t('Ajouter mes anciennes sorties')}</button>
          <p className="muted small">{t('Celles de ta montre ou de ton ancienne app.')}</p>
        </div>
      )}
    </div>
  )
}

const PAGE = 60
// En dessous, la liste tient en haut de l'écran : la place restante invite à en garder d'autres.
const FEW = 3

/**
 * Une ligne de la liste, qu'on glisse vers la gauche pour la renommer ou la
 * retirer.
 *
 * Un favori gardait à vie son nom automatique, et le retirer demandait de
 * l'ouvrir sur la carte pour décocher son cœur. Le geste est celui de Mail ou
 * de Rappels, et c'est le **défilement natif** qui le fait : la ligne est un
 * ruban plus large qu'elle, aimanté sur ses deux bords (`scroll-snap`). L'élan,
 * le seuil et le retour en place sont ceux d'iOS, sans une ligne pour les
 * imiter, et les deux boutons sont de vrais boutons, que VoiceOver et le
 * clavier atteignent sans glisser.
 *
 * Une sortie reçoit le même geste : la supprimer obligeait à ouvrir son bilan
 * et à descendre jusqu'en bas.
 */
function Item({ route, dated = false, shared: partagee, mapStyle, onOpen, onRename, onForget }) {
  const [naming, setNaming] = useState(false)
  const [asking, setAsking] = useState(false)
  const ruban = useRef(null)
  // `scrollTo` manque à certains environnements (jsdom) : la ligne reste
  // alors ouverte, sans casser le geste suivant.
  const refermer = () => ruban.current?.scrollTo?.({ left: 0, behavior: 'smooth' })
  // La carte hors ligne suit la clé du parcours (`keyOf`) : un favori et les
  // sorties faites dessus la partagent. Elle ne part qu'avec la dernière
  // ligne qui la montre (`shared`, compté une fois dans `Library`).

  if (asking) {
    return (
      <Forget
        route={route}
        run
        shared={partagee}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          const carte = offline.isStored(route) && !partagee
          onForget(route)
          if (carte) offline.remove(route).catch(() => {})
        }}
      />
    )
  }

  const contenu = (
    <>
      <Thumb line={route.track ?? (route.traced ? route.geometry : null)} sport={route.sport || 'run'} />
      {/* Le nom d'abord, sur toute la largeur ; les chiffres dessous. Côte à côte,
          ils le coupaient à « Boucle ouest · Boul… ». */}
      <span className="list__text">
        {naming ? (
          <RenameField
            name={routeName(route.name)}
            label={t('Nom de la sortie')}
            autoFocus
            onRename={(nom) => onRename(route, nom)}
            onDone={() => setNaming(false)}
          />
        ) : (
          <span className="list__name">{routeName(route.name)}</span>
        )}
        <em>{`${dated ? shortDate(route.ranAt) : dayLabel(route.ranAt)} · ${duration(route.actual_duration_s)} · ${paceOf(route)}${paceLabel()}`}</em>
      </span>
      {/* La distance à droite, en gras, comme un montant sur un relevé de
          compte : c'est le chiffre qu'on cherche en parcourant la liste. */}
      <span className="list__km">
        <span><b>{km(route.actual_distance_m, 1)}</b> {unitLabel()}</span>
        {route.grade ? <span className={`grade grade--${route.grade}`}>{route.grade}</span> : <span className="grade grade--free">{t('libre')}</span>}
      </span>
    </>
  )

  return (
    <div className="list__item" ref={ruban}>
      <div className="list__main">
        {/* Le champ ne peut pas vivre dans un bouton : un toucher pour placer
            le curseur ouvrirait le parcours. */}
        {naming ? (
          <div className="list__row list__row--naming">{contenu}</div>
        ) : (
          // Ouverte, la ligne se referme au toucher au lieu de s'ouvrir : on
          // touche à côté des boutons, pas pour partir ailleurs.
          <button className="list__row" onClick={() => (ruban.current?.scrollLeft > 4 ? refermer() : onOpen())}>
            {contenu}
          </button>
        )}
      </div>
      {onRename && onForget && (
        <div className="list__acts">
          <OfflineControl route={route} mapStyle={mapStyle} />
          <button
            className="list__act"
            onClick={() => {
              refermer()
              setNaming(true)
            }}
          >{t('Renommer')}</button>
          <button
            className="list__act list__act--warn"
            onClick={() => {
              refermer()
              setAsking(true)
            }}
          >
            {t('Supprimer')}
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Un favori : son dessin d'abord, qu'on reconnaît mieux qu'un nom. Les trois
 * points ouvrent ses gestes ; un glissé ne se devine pas sur une vignette.
 */
function Favorite({ route, shared, away, mapStyle, onOpen, onRename, onForget }) {
  // `menu`, `naming`, `asking`, ou rien.
  const [mode, setMode] = useState(null)
  if (mode === 'asking') {
    return (
      <Forget
        route={route}
        shared={shared}
        onCancel={() => setMode(null)}
        onConfirm={() => {
          const carte = offline.isStored(route) && !shared
          onForget(route)
          if (carte) offline.remove(route).catch(() => {})
        }}
      />
    )
  }
  const grade = route.grade ? <span className={`grade grade--${route.grade}`}>{route.grade}</span> : <span className="grade grade--free">{t('libre')}</span>
  return (
    <div className="fav">
      <button className="fav__open" onClick={onOpen} aria-label={routeName(route.name)}>
        <LoopShape geometry={route.geometry} size={96} />
      </button>
      <div className="fav__side">
        {grade}
        <OfflineControl route={route} mapStyle={mapStyle} />
      </div>
      {onRename && onForget && (
        <button className="fav__more" onClick={() => setMode(mode === 'menu' ? null : 'menu')} aria-expanded={mode === 'menu'} aria-label={t('Plus de gestes')}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
        </button>
      )}
      {mode === 'naming' ? (
        <RenameField name={routeName(route.name)} label={t('Nom du favori')} autoFocus onRename={(nom) => onRename(route, nom)} onDone={() => setMode(null)} />
      ) : (
        <span className="fav__name">{routeName(route.name)}</span>
      )}
      {mode === 'menu' ? (
        <div className="fav__acts">
          <button onClick={() => setMode('naming')}>{t('Renommer')}</button>
          <button className="fav__drop" onClick={() => setMode('asking')}>{t('Retirer')}</button>
        </div>
      ) : (
        <span className="fav__km">
          <b>{km(route.distance_m, 1)} {unitLabel()}</b>{' '}<i>+{Math.round(route.ascent_m || 0)}&nbsp;m</i>
          {away !== null && <em>{t('à {v1} d’ici', { v1: metres(away) })}</em>}
          {oldGrade(route) && <em>{t('ancienne note')}</em>}
        </span>
      )}
    </div>
  )
}

/**
 * Le retrait, confirmé : un favori retiré ne se retrouve qu'en refaisant la
 * recherche qui l'avait trouvé, une sortie supprimée plus du tout.
 *
 * La carte hors ligne y est nommée. Partie sans un mot, elle manquerait le jour
 * où l'on n'a plus de réseau pour la reprendre ; restée sans un mot, elle
 * occuperait des mégaoctets qu'aucune ligne ne permet plus de libérer.
 */
function Forget({ route, run, shared, onCancel, onConfirm }) {
  const stored = offline.isStored(route)
  return (
    <div className="list__confirm" role="group" aria-label={run ? t('Supprimer la sortie') : t('Retirer le favori')}>
      <p>
        {run ? (
          <>{t('Supprimer')}{' '}<b>{routeName(route.name)}</b>{t(', la sortie du {v1} ? Ses kilomètres quittent les totaux.', { v1: dayLabel(route.ranAt) })}</>
        ) : (
          <>{t('Retirer')}{' '}<b>{routeName(route.name)}</b>{' '}{t('des favoris ?')}</>
        )}
        {stored &&
          (shared
            ? t(' Sa carte hors ligne reste : une autre ligne de Mes parcours la montre.')
            : t(' Sa carte hors ligne ({v1}) part avec.', { v1: offline.formatBytes(offline.storedBytes(route)) }))}
      </p>
      <div className="row">
        <button className="btn" onClick={onCancel}>{t('Annuler')}</button>
        <button className="btn btn--primary" onClick={onConfirm}>
          {run ? t('Supprimer') : t('Retirer')}
        </button>
      </div>
    </div>
  )
}

/**
 * Faire entrer le parcours d'un autre.
 *
 * La trace d'un ami, une course balisée, un tracé dessiné ailleurs. Ce qui
 * entre est **un tracé, rien de plus** : le fichier ne dit pas les rues, donc
 * les rues qu'il emprunte. Lacet les reconnaît (voir `engine/matcher.js`) et le
 * parcours devient alors comparable à une boucle calculée ici. Quand la
 * reconnaissance échoue — un chemin absent du réseau, un fichier de bateau —,
 * le tracé est gardé tel quel et l'app dit qu'elle n'a rien pu juger.
 */
function ImportRow({ onImport, progress = null }) {
  const [erreur, setErreur] = useState(null)
  // Pendant l'import : le nom et le dessin du fichier, dès qu'il est lu.
  const [enCours, setEnCours] = useState(null)
  const champ = useRef(null)

  const choisir = async (event) => {
    const fichier = event.target.files?.[0]
    // Le champ garde son fichier : sans ça, réimporter le même après une
    // correction ne déclencherait rien.
    event.target.value = ''
    if (!fichier) return
    setErreur(null)
    setEnCours({ name: fichier.name.replace(/\.gpx$/i, ''), line: null })
    try {
      await onImport(fichier, (line, name) => setEnCours({ name, line }))
    } catch (err) {
      setErreur(t(err.message))
    } finally {
      setEnCours(null)
    }
  }

  if (enCours) return <ImportProgress {...enCours} progress={progress} />

  return (
    <div className="import import--bare">
      <input
        ref={champ}
        type="file"
        // Android ne connaît pas l'extension .gpx : filtré, il grisait tous ces fichiers.
        accept={isAndroid() ? undefined : '.gpx,application/gpx+xml,application/xml,text/xml'}
        onChange={choisir}
        hidden
      />
      <button className="tinted" onClick={() => champ.current?.click()}>
        <Icon name="fileImport" size={26} />
        <span><b>{t('Importer un GPX')}</b><small>{t('le tracé d’un ami ou d’une course')}</small></span>
        <Icon name="chevronRight" size={19} />
      </button>
      {erreur && <p className="muted small import__error">{erreur}</p>}
    </div>
  )
}

/** Ce que fait l'import, étape par étape : les mêmes que la recherche, dites pour un fichier. */
const IMPORT_STAGES = {
  data: 'Lecture des rues du coin',
  download: 'Téléchargement des rues',
  graph: 'Assemblage des rues',
  elevation: 'Calcul du relief',
}

/**
 * L'attente d'un import. On reste sur cet onglet pendant que les rues se
 * reconnaissent — parfois dix secondes —, et la barre de la recherche vit dans
 * Explorer : rien ne bougeait ici, et l'app semblait avoir avalé le fichier.
 * Le tracé du fichier se dessine, puis une lueur le parcourt tant que Lacet
 * cherche les rues qu'il emprunte : on voit que c'est bien le bon fichier, et
 * qu'il se passe quelque chose.
 */
function ImportProgress({ name, line, progress }) {
  const drawn = useMemo(() => sketch(line, 64, 44, 5), [line])
  const stage = progress?.stage
  const fraction = stage === 'download' ? (progress?.fraction ?? 0) : 0
  const label = !line ? t('Lecture du fichier') : t(IMPORT_STAGES[stage] ?? 'Reconnaissance des rues')
  return (
    <div className="import import--busy" role="status" aria-label={t('Import de {name} : {label}', { name, label })}>
      <span className="import__trace" aria-hidden="true">
        {drawn ? (
          <svg viewBox="0 0 64 44" width="64" height="44">
            <path d={drawn.d} className="import__line" pathLength="1" />
            <path d={drawn.d} className="import__scan" pathLength="1" />
            <circle cx={drawn.start[0]} cy={drawn.start[1]} r="2.6" className="import__start" />
          </svg>
        ) : (
          <Icon name="fileImport" size={20} />
        )}
      </span>
      <span className="import__text">
        <b>{name}</b>
        <span>
          {label}…{fraction > 0 && ` ${Math.round(fraction * 100)} %`}
        </span>
      </span>
      <div className={`progress__bar ${fraction ? '' : 'progress__bar--busy'}`}>
        <i style={fraction ? { transform: `scaleX(${Math.max(0.04, fraction)})` } : undefined} />
      </div>
    </div>
  )
}


/** Sans accents ni majuscules : « foret » trouve « Forêt ». */
const plain = (text) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

/**
 * La semaine : ses kilomètres en grand, et l'objectif s'il y en a un, un trait par
 * sortie. À pied ou à vélo selon ce qu'on y a fait le plus : les additionner ne
 * dirait rien.
 */
function Week({ history, goalKm = 0 }) {
  const { sport, week } = useMemo(() => {
    const both = ['run', 'bike'].map((sport) => ({ sport, week: weeksOf(history, sport) }))
    return both[1].week.m > both[0].week.m ? both[1] : both[0]
  }, [history])
  // L'objectif est réglé une fois, toutes activités confondues : son compte aussi.
  const done = useMemo(() => goalProgress(history).week_m, [history])
  const goal = goalKm > 0 ? goalKm * 1000 : 0
  const left = goal - done
  return (
    <section className="week" aria-label={t('Cette semaine')}>
      <p className="week__big"><b>{km(week.m, 1)}</b><span>{sport === 'bike' ? t('{unit} à vélo cette semaine', { unit: unitLabel() }) : t('{unit} cette semaine', { unit: unitLabel() })}</span></p>
      <p><b>{week.count}</b><span>{week.count > 1 ? t('sorties') : t('sortie')}</span><b>{minutes(Math.round(week.time_s / 60))}</b><span>{t('temps')}</span></p>
      {goal > 0 && (
        <div className="week__goal">
          <div className="week__bar" role="progressbar" aria-label={t('Objectif de la semaine')} aria-valuemin={0} aria-valuemax={goalKm} aria-valuenow={Math.round(done / 100) / 10}>
            {[...week.runs].reverse().map((r) => <i key={r.ranAt} style={{ flexBasis: `${(100 * r.actual_distance_m) / Math.max(goal, done)}%` }} />)}
          </div>
          <span>{left > 0 ? <>{t('Encore')} <b>{km(left, 1)} {unitLabel()}</b></> : <b>{t('Objectif atteint')}</b>}</span>
          <span>{t('Objectif')} <b>{km(goal, 0)} {unitLabel()}</b></span>
        </div>
      )}
    </section>
  )
}

/** La série, le défi du mois et la progression : trois dessins, qui ouvrent la même page. */
function Tiles({ history, goalKm = 0, onProgress }) {
  const sport = history[0]?.sport === 'bike' ? 'bike' : 'run'
  const s = useMemo(() => streaks(history), [history])
  const c = useMemo(() => monthChallenge(history, sport), [history, sport])
  const bars = useMemo(() => weeksOf(history, sport).bars, [history, sport])
  const top = Math.max(1, ...bars.map((b) => b.m))
  const goal = goalKm > 0 ? goalKm : c.target
  const month = new Date().toLocaleDateString(locale(), { month: 'short' })
  // Les jours d'affilée se disent tant qu'aucune semaine ne s'enchaîne.
  const days = s.weeks.current < 2 && s.days.current >= 2
  const n = days ? s.days.current : s.weeks.current
  return (
    <div className="tiles">
      <button onClick={onProgress}>
        <span className="tiles__pic">{n > 0 ? <Lace n={Math.min(n, 5)} /> : <Icon name="flame" size={26} />}</span>
        <b>{days ? tn('{n} jour', '{n} jours', n, { n }) : tn('{n} semaine', '{n} semaines', n, { n })}</b>
        <span>{t('d’affilée')}</span>
      </button>
      <button onClick={onProgress}>
        <span className="tiles__pic">
          <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
            <circle cx="22" cy="22" r="17" />
            <circle cx="22" cy="22" r="17" pathLength="100" strokeDasharray={`${goal ? Math.min(100, (100 * c.km) / goal) : 100} 100`} />
          </svg>
        </span>
        <b>{km(c.km * 1000, 0)} {unitLabel()}</b>
        <span>{goal ? t('sur {goal} en {month}', { goal: km(goal * 1000, 0), month }) : month}</span>
      </button>
      <button onClick={onProgress}>
        <span className="tiles__pic tiles__bars" aria-hidden="true">{bars.map((b) => <i key={+b.from} style={{ height: `${Math.max(4, (100 * b.m) / top)}%` }} />)}</span>
        <b>{t('Progression')}</b>
        <span>{t('12 semaines')}</span>
      </button>
    </div>
  )
}

/**
 * La vignette d'une ligne : le dessin de la sortie ou du parcours, qu'on
 * reconnaît d'un coup d'œil bien mieux qu'un nom — « Boucle sud-ouest », il y
 * en a dix. Sans trace gardée, l'icône du sport.
 */
function Thumb({ line, sport }) {
  const drawn = useMemo(() => sketch(line, 52, 52, 8), [line])
  if (!drawn) {
    return (
      <span className="list__sport" aria-hidden="true">
        <Icon name={sport === 'bike' ? 'bike' : sport ? 'run' : 'routes'} size={17} />
      </span>
    )
  }
  return (
    <span className="list__sport" aria-hidden="true">
      <svg viewBox="0 0 52 52" width="52" height="52">
        <path d={drawn.d} />
        <circle cx={drawn.start[0]} cy={drawn.start[1]} r="3" />
      </svg>
    </span>
  )
}

const shortDate = (iso) => new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: '2-digit' })

/** « Hier », « Mardi » dans la semaine, « Dim. 13 » avant : le mois est en tête du bloc. */
function dayLabel(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const days = Math.round((new Date().setHours(12, 0, 0, 0) - new Date(d).setHours(12, 0, 0, 0)) / 864e5)
  if (days === 0 || days === 1) return capitalize(new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(-days, 'day'))
  return capitalize(d.toLocaleDateString(locale(), days > 1 && days < 7 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric' }))
}

/** L'en-tête d'un mois : combien de sorties, de kilomètres, et son bilan. */
function MonthHeader({ label, runs, onReport }) {
  const distance = runs.reduce((m, r) => m + (r.actual_distance_m || 0), 0)
  return (
    <div className="monthhead">
      <b>{label}</b>
      <span>{t('{runs} · {v3} {v4}', { runs: tn('{length} sortie', '{length} sorties', runs.length, { length: runs.length }), v3: km(distance, 1), v4: unitLabel() })}</span>
      {onReport && (
        <button className="monthhead__report" onClick={onReport}>{t('Bilan')}<Icon name="chevronRight" size={15} /></button>
      )}
    </div>
  )
}

function paceOf(entry) {
  const d = entry.actual_distance_m || 0
  if (d < 100) return '—'
  return pace((entry.actual_duration_s || 0) / (d / 1000))
}
