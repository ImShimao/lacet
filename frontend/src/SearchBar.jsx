import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { RELIEFS, TERRAINS } from './FiltersSheet.jsx'
import Icon from './Icon.jsx'
import { GroundPic, ReliefPic } from './Pictos.jsx'
import PlusTag from './PlusTag.jsx'
import { heardOf, readPhrase, without } from './phrase'
import { lengthText } from './request'
import { minutes } from './runFormat'
import { searchPlaces } from './api'
import { forgetPlace, recentPlaces, rememberPlace } from './storage'
import { km } from './format'
import { unitLabel } from './units'
import { CATEGORIES, fold } from './engine/geocode'
import { haversineM } from './engine/geo'

import { lang, t } from './i18n'
// L'air entre la liste et le clavier, et la hauteur de deux lignes, gardée même
// sur un écran minuscule.
const KEYBOARD_GAP = 12
const MIN_LIST = 120
// Les lieux de l'appareil qui répondent à la frappe passent devant ceux du
// réseau, mais n'en prennent pas toute la place.
const LOCAL_MAX = 3
// Un lieu trouvé à moins de ça d'un lieu déjà proposé de l'appareil est le même.
const SAME_M = 120

/**
 * Recherche d'un lieu, n'importe où dans le monde : une adresse, une ville, ou
 * un lieu par son nom — « macdo guebwiller », « one fitness ». `near` est là où
 * l'on est : les lieux proches passent devant, et chacun dit à quelle distance il
 * se trouve. Une page entière, comme dans Plans : sur la carte, le clavier de
 * l'iPhone ne laissait que trois lignes à la liste.
 *
 * Vide, elle propose les derniers départs choisis. On revient courir aux mêmes
 * endroits, et les retaper était d'autant plus pénible que c'est souvent en
 * déplacement — parfois sans réseau, là où rien ne répondrait.
 *
 * On peut aussi y écrire sa demande, « 15 km vallonné » (`onAsk`, `phrase.js`) :
 * chaque chose comprise devient une vignette, qu'une croix retire.
 *
 * Le champ se pilote entièrement au clavier. Ce n'est pas un raffinement : on
 * arrive ici en tapant une adresse, les doigts sur les touches, et il faut
 * pouvoir choisir sans attraper la souris.
 */
export default function SearchBar({
  onPick,
  onPickOther = null,
  other = null,
  near = null,
  places = [],
  onHere = null,
  onMap = null,
  onClose = null,
  onAsk = null,
  onKeep = null,
  searches = [],
  onSearch = null,
  onForgetSearch = null,
  hint = null,
  label = t('Chercher un lieu de départ'),
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [active, setActive] = useState(0)
  const [searching, setSearching] = useState(false)
  // Les départs déjà choisis, relus une fois : la liste ne change qu'ici.
  const [recents, setRecents] = useState(() => recentPlaces())
  // Ce qu'on a cherché quand la liste est revenue, et si ça s'est mal passé.
  // Sans ça, « aucun lieu de ce nom » et « pas de réseau » se ressemblaient :
  // dans les deux cas, rien ne s'affichait, et on retapait la même chose.
  const [answered, setAnswered] = useState(null)
  const [failed, setFailed] = useState(false)
  const controller = useRef(null)
  const field = useRef(null)
  // Lue au moment de chercher, sans relancer la recherche à chaque relevé GPS.
  const nearRef = useRef(near)
  nearRef.current = near

  // Ce qu'on a compris d'une demande écrite, moins les vignettes retirées ;
  // `null` tant que ce n'est qu'un lieu. Écrites en français seulement.
  const [dropped, setDropped] = useState([])
  useEffect(() => setDropped([]), [query])
  const wish = useMemo(() => {
    if (!onAsk || query.trim().length < 3 || lang() !== 'fr') return null
    const read = readPhrase(query)
    if (read.lieuSeul || read.seance) return null
    const asked = heardOf(read).some((h) => !['place', 'stop', 'goal', 'lost'].includes(h.kind))
    return asked ? dropped.reduce(without, read) : null
  }, [query, dropped, onAsk])
  // Un mot pas compris revient tel qu'il a été tapé, accents compris.
  const typed = (word) => query.split(/[\s,;]+/).find((w) => fold(w) === word) ?? word
  const heard = wish ? heardOf(wish).map((h) => (h.kind === 'lost' ? { ...h, label: typed(h.label) } : h)) : []
  const [asking, setAsking] = useState(false)
  const [missing, setMissing] = useState(null)
  useEffect(() => setMissing(null), [query])
  const ask = async () => {
    setAsking(true)
    try {
      await onAsk(wish)
    } catch (error) {
      setMissing(error.message)
    } finally {
      setAsking(false)
    }
  }

  useEffect(() => {
    if (query.trim().length < 3 || wish) {
      setResults([])
      setSearching(false)
      setAnswered(null)
      setFailed(false)
      return undefined
    }
    // On attend que la frappe se calme avant d'interroger, et on annule la
    // précédente : chaque lettre n'a pas à partir sur le réseau.
    setSearching(true)
    const timer = setTimeout(async () => {
      controller.current?.abort()
      controller.current = new AbortController()
      // Cette requête-ci, pour la distinguer de celles qui la remplaceront : la
      // frappe qui continue annule la précédente, dont la fin éteignait le
      // témoin d'activité alors que la nouvelle cherchait encore.
      const mine = controller.current
      const asked = query.trim()
      try {
        setResults(await searchPlaces(query, controller.current.signal, nearRef.current))
        setActive(0)
        setAnswered(asked)
        setFailed(false)
      } catch (error) {
        // Une frappe qui continue annule la précédente : ce n'est pas une
        // panne, et l'annoncer ferait clignoter une erreur à chaque lettre.
        if (error?.name === 'AbortError') return
        setResults([])
        setAnswered(asked)
        setFailed(true)
      } finally {
        if (controller.current === mine) setSearching(false)
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [query, Boolean(wish)])

  const clear = () => {
    setQuery('')
    setResults([])
    setAnswered(null)
    setFailed(false)
    controller.current?.abort()
    // Le champ garde le curseur : on efface pour retaper, pas pour partir.
    field.current?.focus()
  }

  // `pick` : le geste principal (le départ, ou l'arrivée en trajet) ; le bouton
  // de droite d'une ligne passe `onPickOther`, l'autre bout du trajet.
  const choose = (place, pick = onPick) => {
    // La rue de l'adresse suit le lieu : c'est sur elle que la boucle partira.
    const street = place.street ? { street: place.street } : {}
    pick({ lat: place.lat, lon: place.lon, label: place.short, ...street })
    // Un départ nommé a déjà sa place ; le garder aussi en récent le montrerait deux fois.
    if (place.source !== 'saved') {
      rememberPlace({ label: place.short, sub: place.kind || place.label || '', lat: place.lat, lon: place.lon, ...street })
      setRecents(recentPlaces())
    }
    setQuery('')
    setResults([])
    setAnswered(null)
    setFailed(false)
    // Le départ est choisi : le clavier de l'iPhone se range. Le champ restait
    // actif — la liste garde le focus pour que le clic l'atteigne —, et le
    // clavier couvrait « Trouver ma boucle », le geste suivant.
    field.current?.blur()
  }

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      onClose?.()
      return
    }
    if (wish) {
      if (event.key === 'Enter') ask()
      return
    }
    if (!shown.length) return

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      // Sinon le curseur saute au début ou à la fin du texte saisi pendant
      // qu'on parcourt la liste.
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = (active + step + shown.length) % shown.length
      setActive(next)
      document.getElementById(`search-result-${next}`)?.scrollIntoView?.({ block: 'nearest' })
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      choose(shown[Math.min(active, shown.length - 1)])
    }
  }

  // La réponse concerne bien ce qui est tapé en ce moment : sinon, effacer une
  // lettre laisserait « aucun lieu » affiché sous une recherche en cours.
  const empty = answered !== null && answered === query.trim() && results.length === 0
  // Champ vide : on propose les départs déjà choisis plutôt qu'une liste vide.
  // C'est le cas le plus fréquent — on revient courir aux mêmes endroits — et
  // le seul qui marche sans réseau.
  const memories = query.trim().length < 3
  // Ce que l'appareil connaît déjà : les départs nommés, puis les récents.
  // Champ vide, tout ; en tapant, ce qui répond à la frappe — comme l'historique
  // de Plans, qui revient avant que le réseau ait répondu, et même sans lui.
  const saved = places.map((p) => ({ short: p.name, label: t('Départ nommé'), lat: p.lat, lon: p.lon, street: p.street, source: 'saved' }))
  const recent = recents.map((p) => ({ ...p, short: p.label, label: p.sub, kind: null, source: 'recent' }))
  const local = memories
    ? [...saved, ...recent]
    : [...saved, ...recent].filter((p) => matches(`${p.short} ${p.label}`, query)).slice(0, LOCAL_MAX)
  const found = memories ? [] : results.filter((r) => !local.some((p) => haversineM([p.lon, p.lat], [r.lon, r.lat]) < SAME_M))
  const shown = [...local, ...found]
  const chips = memories && near ? CATEGORIES : []
  const visible = !wish && (shown.length > 0 || empty || chips.length > 0)

  const forget = (place) => {
    forgetPlace(place)
    setRecents(recentPlaces())
  }
  // Un genre de lieu, d'un toucher : la recherche le traite comme si on l'avait
  // tapé (voir `categoryOf`), le champ garde le clavier pour préciser.
  const browse = (category) => {
    setQuery(t(category.label))
    field.current?.focus()
  }

  // Le clavier de l'iPhone recouvre la page sans la réduire : seul
  // `visualViewport` dit ce qui reste visible. La liste s'arrête là et défile —
  // ses dernières lignes passaient sous les touches, hors d'atteinte.
  const list = useRef(null)
  useLayoutEffect(() => {
    const view = window.visualViewport
    if (!view) return undefined
    const fit = () => {
      const room = view.offsetTop + view.height - list.current.getBoundingClientRect().top - KEYBOARD_GAP
      list.current.style.maxHeight = `${Math.max(MIN_LIST, room)}px`
    }
    fit()
    view.addEventListener('resize', fit)
    view.addEventListener('scroll', fit)
    return () => {
      view.removeEventListener('resize', fit)
      view.removeEventListener('scroll', fit)
    }
  }, [])

  return (
    <div className="search">
      <div className="search__field">
        <button type="button" className="search__back" onClick={onClose} aria-label={t('Fermer la recherche')}><Icon name="chevronLeft" size={24} /></button>
      <input
        ref={field}
        type="search"
        // iOS met une majuscule au premier mot et corrige « macdo » en
        // « mac do » : sur un nom de lieu, les deux gênent.
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="off"
        enterKeyHint="search"
        value={query}
        placeholder={onAsk && lang() === 'fr' ? 'Un lieu, ou « 10 km plat »' : `${label}…`}
        autoFocus
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
        aria-label={label}
        role="combobox"
        aria-expanded={visible}
        aria-controls="search-results"
        aria-autocomplete="list"
        aria-activedescendant={visible ? `search-result-${active}` : undefined}
      />
      {searching && query.trim().length >= 3 ? (
        <span className="search__spinner" aria-hidden="true" />
      ) : (
        query.length > 0 && (
          <button
            type="button"
            className="search__clear"
            // Sans ça, le champ perd le focus avant que le clic n'arrive, et la
            // liste se referme sous le doigt.
            onMouseDown={(e) => e.preventDefault()}
            onClick={clear}
            aria-label={t('Effacer la recherche')}
            title={t('Effacer')}
          >
            <Icon name="close" size={15} />
          </button>
        )
      )}
      </div>
      <div ref={list} className="search__body">
      {memories && (onHere || onMap) && (
        <div className="search__fast">
          {onHere && <button type="button" onClick={onHere}><Icon name="locate" size={21} />{t('Ma position')}</button>}
          {onMap && <button type="button" onClick={onMap}><Icon name="pin" size={21} />{t('Sur la carte')}</button>}
        </div>
      )}
      {memories && searches.length > 0 && (
        <section className="kept">
          <h2>{t('Mes recherches')}</h2>
          <div className="kept__row">
            {searches.map((s) => (
              <div key={s.id}>
                <button type="button" onClick={() => onSearch(s)}>
                  <b>{s.params.mode === 'duration' ? minutes(s.params.duration_min) : <>{lengthText(s.params)} <small>{unitLabel()}</small></>}</b>
                  <span>{s.name}</span>
                  <i>
                    <Icon name={(TERRAINS[s.params.sport] ?? TERRAINS.run).find((x) => x.key === s.params.surface)?.icon} size={20} />
                    <Icon name={s.params.climb_m != null ? 'trendUp' : RELIEFS.find((x) => x.key === s.params.elevation)?.icon} size={20} />
                  </i>
                </button>
                <button type="button" className="kept__drop" onClick={() => onForgetSearch(s.id)} aria-label={t('Oublier {name}', { name: s.name })}><Icon name="close" size={14} /></button>
              </div>
            ))}
          </div>
        </section>
      )}
      {wish && (
        <section className="wish">
          <h2>{t('Ta demande')}</h2>
          <div className="pics">
            {heard.map((h, i) => (
              <button type="button" key={`${h.kind}-${i}`} data-lost={h.kind === 'lost' || undefined} onClick={() => setDropped((d) => [...d, h])} aria-label={t('Retirer {name}', { name: h.icon || ['lost', 'ground', 'relief'].includes(h.kind) ? h.label : [h.value, h.unit, h.label].filter(Boolean).join(' ') })}>
                {h.kind === 'ground' ? <GroundPic surface={h.value} /> : h.kind === 'relief' ? <ReliefPic relief={h.value} /> : (
                  <span className="wish__big">{h.kind === 'lost' ? '?' : h.icon ? <Icon name={h.icon} size={34} /> : <><b>{h.value}</b>{h.unit && <small>{h.unit}</small>}</>}</span>
                )}
                <b>{h.label}</b>
                <i><Icon name="close" size={13} /></i>
              </button>
            ))}
          </div>
          {heard.some((h) => h.kind === 'lost') && (
            <p>{t('{words} : pas compris. La recherche se fait sans.', { words: heard.filter((h) => h.kind === 'lost').map((h) => `« ${h.label} »`).join(', ') })}</p>
          )}
          {missing && <p className="notice notice--error" role="alert">{missing}</p>}
          <button type="button" className="btn btn--primary btn--big" onClick={ask} disabled={asking || !heard.some((h) => h.kind !== 'lost')}>{t('Trouver ma boucle')}</button>
          {onKeep && <button type="button" className="wish__keep" onClick={() => onKeep(wish)}><Icon name="heart" size={20} />{t('Garder cette recherche')}</button>}
        </section>
      )}
      {hint && !memories && !wish && found.length > 0 && <p className="search__hint">{hint}</p>}
      {visible && (
        <div className="search__results" id="search-results" role="listbox">
          {chips.length > 0 && (
            <div className="search__chips" role="group" aria-label={t('Autour de toi')}>
              {chips.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className="search__chip"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => browse(c)}
                >
                  <i><Icon name={c.icon} size={21} /></i>
                  <span>{t(c.label)}</span>
                </button>
              ))}
            </div>
          )}
          {/* La rue n'existe dans aucune base : on montre sa commune, sans la
              faire passer pour l'adresse tapée. */}
          {!memories && found[0]?.approx && (
            <p className="search__empty">{t('Adresse introuvable telle quelle. Voici sa commune : choisis-la, puis ajuste le départ sur la carte.')}</p>
          )}
          {empty && (
            <p className="search__empty">
              {failed
                ? // Tout se calcule sur l'appareil, sauf ceci : trouver un lieu
                  // par son nom demande un annuaire, et il est en ligne. Les
                  // départs déjà choisis, eux, sont là — d'où le rappel.
                  t('La recherche de lieux n’a pas répondu.{v1} le départ à la main sur la carte.', { v1: recents.length ? t(' Vide le champ pour retrouver tes derniers départs, ou place') : t(' Sans réseau, place') })
                : t('Aucun lieu trouvé pour « {answered} ». Essaie le nom de la commune, ou place le départ à la main sur la carte.', { answered })}
            </p>
          )}
          {shown.map((place, i) => (
            <Fragment key={`${place.source},${place.lat},${place.lon},${i}`}>
            {memories && place.source === 'recent' && shown[i - 1]?.source !== 'recent' && (
              <div className="search__title">
                <span>{t('Départs récents')}</span>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => forget(null)}>
                  {t('Tout effacer')}
                </button>
              </div>
            )}
            <div className="search__item">
            <button
              id={`search-result-${i}`}
              role="option"
              aria-selected={i === active}
              // Le nom d'un seul tenant pour VoiceOver : le gras le coupait en
              // morceaux (« Col », « mar »).
              aria-label={[place.short, place.kind, place.label, place.distance_m != null && distanceText(place.distance_m)]
                .filter(Boolean)
                .join(', ')}
              className={`search__row ${i === active ? 'search__row--on' : ''}`}
              // Empêche le champ de perdre le focus : sans ça, `blur` fermait la
              // liste avant que le clic ne l'atteigne, et il fallait un délai
              // arbitraire pour rattraper la course.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(place)}
            >
              <i className="search__kind"><Icon name={iconOf(place)} size={20} /></i>
              <span className="search__text">
                <span className="search__name">
                  <span>
                    {memories
                      ? place.short
                      : highlight(place.short, query).map(([part, on], k) => (on ? <b key={k}>{part}</b> : part))}
                  </span>
                  {place.distance_m != null && <small>{distanceText(place.distance_m)}</small>}
                </span>
                {/* Une adresse placée d'après le registre des entreprises : le
                    bon quartier, pas forcément le bon bâtiment — on le dit,
                    pour qu'on ajuste le repère au besoin. */}
                {(place.kind || place.label || place.rough) && (
                  <em>{[place.kind, place.label, place.rough && t('position approchée')].filter(Boolean).join(' · ')}</em>
                )}
              </span>
            </button>
            {memories && place.source === 'recent' && (
              <button
                type="button"
                className="search__forget"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => forget(place)}
                aria-label={t('Oublier {name}', { name: place.short })}
              >
                <Icon name="close" size={13} />
              </button>
            )}
            {/* L'autre bout, d'un toucher : comme « Itinéraire » dans Plans.
                Sans lui, faire d'un lieu cherché l'arrivée demandait de passer
                en « Aller à… » d'abord, puis de chercher à nouveau. */}
            {onPickOther && other && !memories && (
              <button
                type="button"
                className="search__other"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(place, onPickOther)}
                aria-label={t(other.aria, { name: place.short })}
              >
                <Icon name={other.icon} size={17} />
                <span>{t(other.label)}</span>
                {other.plus && <PlusTag />}
              </button>
            )}
            </div>
            </Fragment>
          ))}
        </div>
      )}
      </div>
    </div>
  )
}

/** « 350 m », « 2,4 km », « 38 km » : la précision qui sert à choisir. */
export function distanceText(metres) {
  if (metres < 950) return `${Math.max(50, Math.round(metres / 50) * 50)} m`
  return `${km(metres, metres < 20_000 ? 1 : 0)} ${unitLabel()}`
}

// L'icône d'une ligne : d'où vient le lieu, sinon son genre.
const KIND_ICONS = {
  Parc: 'forest', Jardin: 'forest', Forêt: 'forest', Bois: 'forest', 'Réserve naturelle': 'forest',
  Sommet: 'mountain', 'Point de vue': 'view',
  Stade: 'run', Piste: 'run', 'Centre sportif': 'run', 'Salle de sport': 'run', 'Terrain de sport': 'run',
  Lac: 'water', Piscine: 'water', 'Point d’eau': 'water', Fontaine: 'water',
  Rue: 'road', Adresse: 'road', Gare: 'train', Parking: 'parking', Point: 'locate',
}
function iconOf(place) {
  if (place.source === 'saved') return 'heart'
  if (place.source === 'recent') return 'history'
  return KIND_ICONS[place.kind] ?? 'pin'
}

const queryWords = (query) => fold(query).split(/[^a-z0-9]+/).filter((w) => w.length >= 2)

/** Chaque mot tapé commence un mot du texte : « gueb col » trouve « Guebwiller, Colmar ». */
export function matches(text, query) {
  const asked = queryWords(query)
  if (!asked.length) return false
  const said = fold(text).split(/[^a-z0-9]+/)
  return asked.every((w) => said.some((s) => s.startsWith(w)))
}

/**
 * Le nom découpé en morceaux `[texte, tapé]`, pour mettre en gras ce qui
 * répond à la frappe, comme Google Maps : on voit pourquoi un lieu est là.
 * Accents et majuscules ignorés — « ecole » marque « École ».
 */
export function highlight(text, query) {
  const asked = queryWords(query)
  const chars = [...text]
  // Chaque caractère plié séparément, pour retrouver le caractère d'origine.
  const owner = []
  let flat = ''
  chars.forEach((c, i) => {
    const f = fold(c)
    flat += f
    for (let k = 0; k < f.length; k += 1) owner.push(i)
  })
  const on = chars.map(() => false)
  for (const w of asked) {
    for (let at = flat.indexOf(w); at !== -1; at = flat.indexOf(w, at + 1)) {
      // Au début d'un mot seulement : « or » ne marque pas le milieu de « Colmar ».
      if (at > 0 && /[a-z0-9]/.test(flat[at - 1])) continue
      for (let k = at; k < at + w.length; k += 1) on[owner[k]] = true
    }
  }
  const parts = []
  chars.forEach((c, i) => {
    if (parts.length && parts[parts.length - 1][1] === on[i]) parts[parts.length - 1][0] += c
    else parts.push([c, on[i]])
  })
  return parts
}
