/**
 * « Avant de partir » et l'allure de l'app, dans Mon compte : la recherche,
 * l'accueil, l'apparence, la langue. Appliqués au toucher, sans bouton
 * « Appliquer » : l'écran change sous le doigt, et c'est ce qu'on vient voir.
 */
import { Suspense, lazy, useState } from 'react'
import Icon from './Icon.jsx'
import Logo, { getLogo, setLogo } from './Logo.jsx'
import Home from './Home.jsx'
import PlusTag from './PlusTag.jsx'
import PresetChips from './PresetChips.jsx'
import { Block, Choice, Note, PicChoice, Switch } from './AccountParts.jsx'
import { AccentPic, PresetsPic, RoadSidePic, SkyPic, SlopePic, ThemePic } from './AccountPics.jsx'
import { Segmented } from './Controls.jsx'
import { COUNTS, MOMENTS, OPTIONAL_FILTERS } from './FiltersSheet.jsx'
import { ACCENTS, TEXT_SIZES, THEMES, setAppearance, useAppearance } from './appearance'
import { LOGOS } from './logos'
import { FREE_LOOPS, requirePlus } from './plus'
import { presets } from './presets'
import { loopCount } from './request'
import { load, save } from './storage'
import { setUnits, toKm, unitLabel, units } from './units'
import { LANGUAGE_CHOICES, languageChoice, setLang, t } from './i18n'

// Chargée avec la page : MapLibre n'a pas à peser sur l'ouverture de Mon compte.
const MapTiles = lazy(() => import('./MapTiles.jsx'))

// Le côté de la route où l'on court — `side` dans le moteur, voir `keepSide`.
// La gauche d'abord : c'est ce que demande le code de la route (R412-36).
const SIDES = [
  { key: 'left', label: 'À gauche', sub: 'tu les vois' },
  { key: 'right', label: 'À droite', sub: 'dans ton dos' },
  { key: 'any', label: 'Peu importe', sub: 'au plus calme' },
].map((o) => ({ ...o, pic: <RoadSidePic side={o.key} /> }))

// La pente maximale, à vélo — `max_grade` dans le moteur, en pour cent ici :
// au-delà, une rue coûte bien plus cher (`STEEP_FACTOR`). 0 : libre.
const GRADES = [0, 8, 6, 4].map((key) => ({ key, label: key ? `${key} %` : 'Peu importe', pic: <SlopePic grade={key} /> }))

// Ce que l'accueil propose à l'ouverture de l'app : lu par `App.jsx`.
const LAUNCH_GOALS = [
  { key: 'last', label: 'Le dernier' },
  { key: 'loop', label: 'Boucle' },
  { key: 'journey', label: 'Aller à…' },
]

/** Ce que cherche Lacet, une fois pour toutes. Ce qui change d'une sortie à l'autre est dans les filtres. */
export function SearchPage({ params, onProfile }) {
  const [goal, setGoal] = useState(() => load().launchGoal ?? 'last')
  const count = loopCount(params)
  // Un 8, un 12 ou un 16 choisi dans une version d'avant garde sa place.
  const counts = COUNTS.some((c) => c.key === count) ? COUNTS : [...COUNTS, { key: count, label: String(count) }].sort((a, b) => a.key - b.key)
  return (
    <>
      <Choice
        title="Boucles proposées"
        // Au-delà de trois, Lacet+ : le choix reste visible, et ouvre l'offre.
        options={counts.map((c) => ({ key: c.key, label: c.key > FREE_LOOPS ? <>{c.label}<PlusTag /></> : c.label }))}
        value={count}
        onChange={(next) => (next <= FREE_LOOPS || requirePlus('count')) && onProfile({ count: next })}
      />
      <PicChoice
        title="Moment"
        hint="la nuit, rues éclairées d'abord"
        options={MOMENTS.map((m) => ({ ...m, pic: <SkyPic kind={m.key} /> }))}
        value={params.time_of_day ?? 'auto'}
        onChange={(time_of_day) => onProfile({ time_of_day })}
      />
      <PicChoice title="Côté de la route" options={SIDES} value={params.side ?? 'left'} onChange={(side) => onProfile({ side })} />
      <PicChoice title="À vélo, pente maximale" className="fours" options={GRADES} value={params.max_grade ?? 0} onChange={(max_grade) => onProfile({ max_grade })} />
      {/* « Aller à… » retiré de l'accueil, il ne reste que « Boucle » sur quoi ouvrir. */}
      {!params.hiddenFilters?.includes('journey') && (
        <Choice
          title="À l'ouverture"
          options={LAUNCH_GOALS}
          value={goal}
          onChange={(launchGoal) => {
            setGoal(launchGoal)
            save({ launchGoal })
          }}
        />
      )}
    </>
  )
}

// « Boucle » n'est pas un choix : c'est le cœur de l'app, l'accueil la garde.
const TABS = [
  { key: 'loop', label: 'Boucle', icon: 'repeat' },
  { key: 'workout', label: 'Séance', icon: 'gauge' },
  { key: 'journey', label: 'Aller à…', icon: 'flag' },
  { key: 'free', label: 'Libre', icon: 'play' },
]
const SHOWN = [
  { key: 'presets', label: 'Raccourcis' },
  { key: 'sport', label: 'Sport', icon: 'bike' },
  { key: 'terrain', label: 'Terrain', icon: 'forest' },
  { key: 'relief', label: 'Relief', icon: 'rolling' },
]

/**
 * L'accueil, tel qu'il sera : l'aperçu est l'accueil lui-même, qu'on ne touche
 * pas. Masquer un filtre le remet à sa valeur par défaut : un réglage qu'on ne
 * voit plus ne doit pas continuer d'agir en douce (voir `OPTIONAL_FILTERS`).
 */
export function HomePage({ params, onProfile }) {
  const [sport, setSport] = useState(params.sport ?? 'run')
  // Les raccourcis vivent dans leur propre rangement : l'aperçu se relit quand ils changent.
  const [, reread] = useState(0)
  const hidden = params.hiddenFilters ?? []
  const last = presets(sport).at(-1)
  const toggle = (key) =>
    onProfile(
      hidden.includes(key)
        ? { hiddenFilters: hidden.filter((k) => k !== key) }
        : { hiddenFilters: [...hidden, key], ...OPTIONAL_FILTERS.find((f) => f.key === key)?.reset },
    )
  const fours = (choices) => (
    <div className="fours">
      {choices.map(({ key, label, icon }) => (
        <button key={key} aria-pressed={!hidden.includes(key)} disabled={key === 'loop'} onClick={() => toggle(key)}>
          {icon ? <Icon name={icon} size={28} /> : <PresetsPic />}
          <b>{t(label)}</b>
        </button>
      ))}
    </div>
  )
  return (
    <>
      <Segmented
        options={[
          { key: 'run', label: <><Icon name="run" size={20} />{t('Course')}</> },
          { key: 'bike', label: <><Icon name="bike" size={20} />{t('Vélo')}</> },
        ]}
        value={sport}
        onChange={setSport}
      />
      {/* `inert` : on la regarde, le doigt et VoiceOver passent à la suite. */}
      <div className="demo demo--home" inert="" aria-hidden="true">
        <Home
          key={`${sport}${last}`}
          start={{}}
          params={{ ...params, sport, mode: 'distance', range_km: null, distance_km: Math.round(toKm(last) * 1000) / 1000 }}
          onQuickParams={() => {}}
          onOpenFilters={() => {}}
          onWorkout={() => {}}
          onFreeRun={() => {}}
        />
      </div>
      {/* De haut en bas, comme sur l'accueil : les onglets, les raccourcis, les boutons. */}
      <Block title="Onglets affichés" hint="« Boucle » reste toujours">{fours(TABS)}</Block>
      <PresetChips key={sport} kind={sport} title="Distances" unit={unitLabel()} onChange={() => reread((n) => n + 1)} />
      <PresetChips kind="duration" title="Durées" unit="min" />
      <Block title="Boutons affichés">{fours(SHOWN)}</Block>
      <Note>{t('Un filtre caché reprend son réglage habituel.')}</Note>
      <Switch icon="sun" label="L’idée du jour" sub="une boucle prête, d’après ton mois et la météo" on={!hidden.includes('idea')} onChange={() => toggle('idea')} />
    </>
  )
}

/** L'apparence : le thème, la couleur, la taille du texte, la carte et le logo, en images. */
export function LookPage({ mapStyle, cycleways, onMap }) {
  const look = useAppearance()
  return (
    <>
      <PicChoice title="Thème" options={THEMES.map(({ key, label }) => ({ key, label, pic: <ThemePic theme={key} /> }))} value={look.theme} onChange={(theme) => setAppearance({ theme })} />
      <PicChoice title="Couleur" className="fours" options={ACCENTS.map((a) => ({ ...a, pic: <AccentPic accent={a.key} /> }))} value={look.accent} onChange={(accent) => setAppearance({ accent })} />
      <Choice
        title="Taille du texte"
        options={TEXT_SIZES.map((o) => ({ key: o.key, title: o.label, label: <span className={`aa aa--${o.key}`}>Aa</span> }))}
        value={look.text}
        onChange={(text) => setAppearance({ text })}
      />
      <Block title="Carte">
        <Suspense fallback={null}>
          <MapTiles value={mapStyle} onChange={(key) => onMap(key, cycleways)} />
        </Suspense>
        <Switch icon="bike" label="Pistes cyclables" on={cycleways} onChange={(on) => onMap(mapStyle, on)} />
      </Block>
      <LogoChoice />
    </>
  )
}

/** Le logo de l'app : son icône sur l'écran d'accueil, et celui qui se trace à l'ouverture. */
function LogoChoice() {
  const [chosen, setChosen] = useState(() => getLogo().key)
  return (
    <Block title="Logo" plus>
      <div className="logos" role="radiogroup" aria-label={t('Logo de l\'app')}>
        {LOGOS.map((logo, i) => (
          <button
            key={logo.key}
            role="radio"
            aria-checked={logo.key === chosen}
            aria-label={t(logo.label)}
            onClick={() => {
              if (logo.key === chosen || (i > 0 && !requirePlus('logos'))) return
              setChosen(logo.key)
              setLogo(logo.key)
            }}
          >
            <Logo logo={logo} size={46} />
          </button>
        ))}
      </div>
    </Block>
  )
}

const UNITS = [{ key: 'km', label: 'Kilomètres' }, { key: 'mi', label: 'Miles' }]

export function LanguagePage() {
  // Gardés ici : l'unité se lit au rendu partout ailleurs, et passer à « Auto »
  // quand l'iPhone parle déjà la même langue ne redessinerait rien.
  const [unit, setUnit] = useState(units)
  const [choice, setChoice] = useState(languageChoice)
  return (
    <>
      <Segmented
        options={UNITS}
        value={unit}
        onChange={(value) => {
          setUnits(value)
          setUnit(value)
        }}
      />
      <div className="langs" role="radiogroup" aria-label={t('Langue')}>
        {LANGUAGE_CHOICES.map((l) => (
          <button
            key={l.key}
            role="radio"
            aria-checked={l.key === choice}
            onClick={() => {
              setLang(l.key)
              setChoice(l.key)
            }}
          >
            <b>{l.key === 'auto' ? t('Comme l\'iPhone') : l.label}</b>
            {l.key === choice && <Icon name="check" size={22} />}
          </button>
        ))}
      </div>
      <Note icon="volume">{t('La voix parle la même langue que l\'app.')}</Note>
    </>
  )
}
