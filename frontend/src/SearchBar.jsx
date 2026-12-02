import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import { searchPlaces } from './api'
import { recentPlaces, rememberPlace } from './storage'
import { km } from './format'
import { unitLabel } from './units'

import { t } from './i18n'
// L'air entre la liste et le clavier, et la hauteur de deux lignes, gardée même
// sur un écran minuscule.
const KEYBOARD_GAP = 12
const MIN_LIST = 120

/**
 * Recherche d'un point de départ, n'importe où dans le monde : une adresse,
 * une ville, ou un lieu par son nom — « macdo guebwiller », « one fitness ».
 * `near` est là où l'on est : les lieux proches passent devant, et chacun dit
 * à quelle distance il se trouve.
 *
 * Vide, le champ propose les derniers départs choisis. On revient courir aux
 * mêmes endroits, et les retaper était d'autant plus pénible que c'est souvent
 * en déplacement — parfois sans réseau, là où rien ne répondrait.
 *
 * Le champ se pilote entièrement au clavier. Ce n'est pas un raffinement : on
 * arrive ici en tapant une adresse, les doigts sur les touches, et il faut
 * pouvoir choisir sans attraper la souris. La version précédente l'interdisait
 * de deux façons — `Entrée` ne faisait rien, et passer au clavier sur un
 * résultat le faisait disparaître, puisque quitter le champ fermait la liste
 * avant qu'on ait pu l'atteindre.
 */
export default function SearchBar({ onPick, onPickOther = null, other = null, near = null, label = t('Chercher un lieu de départ') }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [open, setOpen] = useState(false)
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

  useEffect(() => {
    if (query.trim().length < 3) {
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
        setOpen(true)
      } catch (error) {
        // Une frappe qui continue annule la précédente : ce n'est pas une
        // panne, et l'annoncer ferait clignoter une erreur à chaque lettre.
        if (error?.name === 'AbortError') return
        setResults([])
        setAnswered(asked)
        setFailed(true)
        setOpen(true)
      } finally {
        if (controller.current === mine) setSearching(false)
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [query])

  const clear = () => {
    setQuery('')
    setResults([])
    setAnswered(null)
    setFailed(false)
    setOpen(false)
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
    rememberPlace({ label: place.short, sub: place.kind || place.label || '', lat: place.lat, lon: place.lon, ...street })
    setRecents(recentPlaces())
    setQuery('')
    setResults([])
    setAnswered(null)
    setFailed(false)
    setOpen(false)
    // Le départ est choisi : le clavier de l'iPhone se range. Le champ restait
    // actif — la liste garde le focus pour que le clic l'atteigne —, et le
    // clavier couvrait « Trouver ma boucle », le geste suivant.
    field.current?.blur()
  }

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      setOpen(false)
      return
    }
    if (!shown.length) return

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      // Sinon le curseur saute au début ou à la fin du texte saisi pendant
      // qu'on parcourt la liste.
      event.preventDefault()
      setOpen(true)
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
  const shown = memories
    ? recents.map((place) => ({ ...place, short: place.label, label: place.sub, kind: null }))
    : results
  const visible = open && (shown.length > 0 || empty)

  // Le clavier de l'iPhone recouvre la page sans la réduire : seul
  // `visualViewport` dit ce qui reste visible. La liste s'arrête là et défile —
  // ses dernières lignes passaient sous les touches, hors d'atteinte.
  const list = useRef(null)
  useLayoutEffect(() => {
    const view = window.visualViewport
    if (!visible || !view) return undefined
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
  }, [visible])

  return (
    <div className="search">
      <Icon name="search" size={16} className="search__icon" />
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
        placeholder={`${label}…`}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => setOpen(true)}
        // Un champ déjà actif ne redonne pas le focus : sans ce clic, après
        // avoir choisi un départ, retoucher le champ ne rouvrait rien.
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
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
            <Icon name="close" size={13} />
          </button>
        )
      )}
      {visible && (
        <div ref={list} className="search__results" id="search-results" role="listbox">
          {memories && shown.length > 0 && <p className="search__title">{t('Départs récents')}</p>}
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
            <div className="search__item" key={`${place.lat},${place.lon},${i}`}>
            <button
              id={`search-result-${i}`}
              role="option"
              aria-selected={i === active}
              className={`search__row ${i === active ? 'search__row--on' : ''}`}
              // Empêche le champ de perdre le focus : sans ça, `blur` fermait la
              // liste avant que le clic ne l'atteigne, et il fallait un délai
              // arbitraire pour rattraper la course.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(place)}
            >
              <span className="search__name">
                <span>{place.short}</span>
                {place.distance_m != null && <small>{distanceText(place.distance_m)}</small>}
              </span>
              {(place.kind || place.label) && (
                <em>{[place.kind, place.label].filter(Boolean).join(' · ')}</em>
              )}
            </button>
            {/* L'autre bout, d'un toucher : comme « Itinéraire » dans Plans.
                Sans lui, faire d'un lieu cherché l'arrivée demandait de passer
                en « Aller à… » d'abord, puis de chercher à nouveau. */}
            {onPickOther && other && (
              <button
                type="button"
                className="search__other"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(place, onPickOther)}
                aria-label={t(other.aria, { name: place.short })}
              >
                <Icon name={other.icon} size={17} />
                <span>{t(other.label)}</span>
              </button>
            )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** « 350 m », « 2,4 km », « 38 km » : la précision qui sert à choisir. */
function distanceText(metres) {
  if (metres < 950) return `${Math.max(50, Math.round(metres / 50) * 50)} m`
  return `${km(metres, metres < 20_000 ? 1 : 0)} ${unitLabel()}`
}
