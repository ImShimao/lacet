/**
 * Ce que l'app garde, dans Mon compte : les cartes hors ligne, et toutes les
 * données. Des chiffres plutôt qu'une promesse : on voit ce qui prend de la
 * place, et l'on choisit ce qui part.
 */
import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import Icon from './Icon.jsx'
import PlusTag from './PlusTag.jsx'
import { Block, Choice, Danger, Go, Note, Switch } from './AccountParts.jsx'
import { BackupPic, ZonePic } from './AccountPics.jsx'
import * as offline from './offlineMaps'
import { km } from './format'
import { isNative, saveTextFile } from './platform'
import { requirePlus } from './plus'
import { activeReports } from './reports'
import { sketch } from './routeDraw'
import { exportAll, forgetTrim, importAll, MAX_FAVORITES, MAX_HISTORY, save, usage } from './storage'
import { useStored } from './useStored'
import { unitLabel } from './units'
import { dropOldCopy, oldCopyBytes } from './vault'
import { locale, t, tn } from './i18n'

const ZoneSheet = lazy(() => import('./ZoneSheet.jsx'))

/** « 52 Mo » : le nombre en grand, l'unité avec le mot qui suit. */
const split = (bytes) => {
  const [value, unit] = offline.formatBytes(bytes).split(/\s+/)
  return { value, unit: unit ?? '' }
}

/** Le poids total en grand, deux faits à côté, et la part de chacun sur une barre. */
function Weight({ bytes, word, facts, parts }) {
  const { value, unit } = split(bytes)
  const total = parts.reduce((sum, [, size]) => sum + size, 0)
  return (
    <section className="weight" aria-label={t('Espace occupé')}>
      <div className="num">
        <p className="num__big"><b className="num__fixed">{value}</b><span className="num__unit">{t('{unit} de {word}', { unit, word: t(word) })}</span></p>
        <div className="num__side">{facts.filter(Boolean).map(([figure, label]) => <span key={label}><b>{figure}</b><small>{label}</small></span>)}</div>
      </div>
      <div className="weight__bar" aria-hidden="true">
        {total > 0 && parts.map(([label, size], i) => size > 0 && <i key={label} data-tone={i} style={{ flexGrow: size / total }} />)}
      </div>
    </section>
  )
}

// La carte des sorties se garde toute seule au départ (`keepForRun`) : 0, toutes.
const KEEPS = [{ key: 5, label: '5 dernières' }, { key: 20, label: '20' }, { key: 0, label: 'Toutes' }]

/** Les cartes gardées sur le téléphone, pour courir sans réseau. */
export function OfflinePage({ mapStyle, history = [], saved = [] }) {
  // Relu après chaque geste : le journal des cartes vit dans le stockage.
  const [, reread] = useState(0)
  const again = () => reread((n) => n + 1)
  const [offerZones, setOfferZones] = useStored('zonePrompt')
  const [keep, setKeep] = useState(offline.autoKept)
  const [picking, setPicking] = useState(false)
  const known = useMemo(() => new Map([...history, ...saved].map((r) => [offline.keyOf(r), r])), [history, saved])

  if (!offline.isAvailable()) {
    return <div className="notice notice--warn">{t('Le stockage de l\'appareil ne répond pas : les cartes ne peuvent pas être gardées. Les parcours, eux, restent accessibles.')}</div>
  }

  const zones = offline.storedZones().length
  const routes = offline.storedRoutes()
  const sum = (list) => list.reduce((total, r) => total + r.bytes, 0)
  const [zoneBytes, own, auto] = [offline.zonesBytes(), sum(routes.filter((r) => !r.auto)), sum(routes.filter((r) => r.auto))]
  return (
    <>
      <Weight
        bytes={zoneBytes + own + auto}
        word="cartes"
        facts={[[zones, tn('zone', 'zones', zones)], [routes.length, tn('parcours', 'parcours', routes.length)]]}
        parts={[['zones', zoneBytes], ['routes', own], ['runs', auto]]}
      />
      <p className="keyed">
        {[['Zones', zoneBytes], ['Parcours', own], ['Sorties', auto]].map(([label, size], i) => <span key={label}><i data-tone={i} />{t(label)} <b>{offline.formatBytes(size)}</b></span>)}
      </p>
      <button className="tinted" onClick={() => requirePlus('offline') && setPicking(true)}>
        <ZonePic />
        <span><b>{t('Garder une zone')}</b><small>{t('courir sans réseau')}</small></span>
        <PlusTag />
        <Icon name="chevronRight" size={19} />
      </button>
      {routes.length > 0 && (
        <Block title="Parcours gardés">
          <ul className="keptmaps">
            {routes.map(({ key, bytes }) => {
              const route = known.get(key)
              const [name, metres] = key.split('|')
              return (
                <li key={key}>
                  <Shape line={route?.track ?? route?.geometry} />
                  <span><b>{route?.name ?? name}</b><small>{Number(metres) > 0 ? `${km(Number(metres), 1)} ${unitLabel()} · ` : ''}{offline.formatBytes(bytes)}</small></span>
                  <button onClick={() => offline.remove({ key }).then(again)} aria-label={t('Enlever la carte de {name}', { name: route?.name ?? name })}><Icon name="trash" size={21} /></button>
                </li>
              )
            })}
          </ul>
        </Block>
      )}
      <Switch icon="pin" label="Proposer la zone au départ" sub="s'il en manque un bout" on={offerZones} onChange={setOfferZones} />
      <Choice
        title="Garder la carte des sorties"
        options={KEEPS}
        value={keep}
        onChange={(keepMaps) => {
          setKeep(keepMaps)
          save({ keepMaps })
        }}
      />
      {zones + routes.length > 0 && (
        <Danger
          label="Vider les cartes"
          confirm="Tout vider"
          onConfirm={async () => {
            // Les rues des zones sont épinglées dans le worker : sans ça, elles
            // resteraient sur l'appareil, gardées pour une zone qui n'existe plus.
            // Les carrés en attente partiraient sinon juste après, dans un stockage vidé.
            const { cancelQueue } = await import('./ZoneSheet.jsx')
            cancelQueue()
            const { dropZoneOnDevice } = await import('./engine/client')
            const tiles = offline.zonesStreetTiles()
            if (tiles.length) await dropZoneOnDevice(tiles).catch(() => {})
            await offline.clear()
            again()
          }}
        />
      )}
      {picking && (
        <Suspense fallback={null}>
          <ZoneSheet
            mapStyle={mapStyle}
            onClose={() => {
              setPicking(false)
              again()
            }}
          />
        </Suspense>
      )}
    </>
  )
}

/** La forme d'un parcours, ou une icône quand il n'a plus sa trace. */
function Shape({ line }) {
  const drawn = useMemo(() => sketch(line, 46, 46, 6), [line])
  return (
    <span className="keptmaps__shape" aria-hidden="true">
      {drawn ? <svg width="46" height="46" viewBox="0 0 46 46"><path d={drawn.d} /></svg> : <Icon name="routes" size={20} />}
    </span>
  )
}

/** « 28 septembre » */
const dayOf = (at) => new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })

/**
 * Tout ce qui est sur le téléphone, ce que ça pèse, et comment l'emporter.
 *
 * Les cartes et les rues se retéléchargent ; les sorties et les favoris, non.
 * Rien n'y est limité : si le téléphone se remplit, on choisit ce qui part.
 */
export function DataPage({ history = [], zones = [], onPage, onFreeSpace, onOldRuns, onRestored, onClearData }) {
  const [, reread] = useState(0)
  const info = usage()
  const maps = offline.totalBytes()
  const [streets, setStreets] = useState(0)
  const [free, setFree] = useState(null)
  // L'ancien rangement, gardé en double le temps d'être sûr du nouveau.
  const [copy, setCopy] = useState(0)

  useEffect(() => {
    let gone = false
    import('./engine/tilestore').then(({ tileUsage }) => tileUsage().then((u) => !gone && setStreets(u.bytes)))
    navigator.storage?.estimate?.().then(({ quota, usage: used }) => !gone && quota && setFree(Math.max(0, quota - (used || 0)))).catch(() => {})
    return () => {
      gone = true
    }
  }, [])
  useEffect(() => {
    oldCopyBytes().then(setCopy)
  }, [history])

  const runs = info.history.bytes + info.favorites.bytes
  const rows = [
    ['Cartes', null, maps, () => onPage('offline')],
    ['Rues', null, streets],
    ['Sorties', info.history.count, info.history.bytes],
    ['Favoris', info.favorites.count, info.favorites.bytes],
  ]
  const reports = activeReports().length
  return (
    <>
      {info.refusedAt && (
        <div className="notice notice--warn">
          <b>{t('Ton téléphone est plein.')}</b>{' '}{t('Lacet n’a pas pu tout enregistrer. Fais de la place, puis rouvre l’app.')}</div>
      )}
      {info.trimmed && (
        <div className="notice notice--warn">
          <b>{t('De la place a dû être faite le {v1}.', { v1: dayOf(info.trimmed.at) })}</b>{' '}
          {info.trimmed.briefed > 0 && tn('{n} sortie n’a gardé que ses chiffres.', '{n} sorties n’ont gardé que leurs chiffres.', info.trimmed.briefed, { n: info.trimmed.briefed })}{' '}
          {info.trimmed.from > info.trimmed.to && tn('{n} ancienne sortie a été supprimée.', '{n} anciennes sorties ont été supprimées.', info.trimmed.from - info.trimmed.to, { n: info.trimmed.from - info.trimmed.to })}{' '}
          <button
            className="linkish"
            onClick={() => {
              forgetTrim()
              reread((n) => n + 1)
            }}
          >{t('J\'ai lu')}</button>
        </div>
      )}
      <Weight
        bytes={maps + streets + runs}
        word="données"
        facts={[free !== null && [offline.formatBytes(free), t('encore libres')], ['0', t('limite')]]}
        parts={[['maps', maps], ['streets', streets], ['runs', runs]]}
      />
      <ul className="weights">
        {rows.map(([label, count, bytes, open], i) => {
          const inside = (
            <>
              <i data-tone={Math.min(i, 2)} />
              <b>{t(label)}</b>
              <span>{count}</span>
              <em>{offline.formatBytes(bytes)}</em>
              {open && <Icon name="chevronRight" size={18} />}
            </>
          )
          return <li key={label}>{open ? <button onClick={open}>{inside}</button> : <div>{inside}</div>}</li>
        })}
      </ul>
      {info.history.count > 0 && (
        <button className="tinted" onClick={onFreeSpace}>
          <Icon name="box" size={26} />
          <span><b>{t('Faire de la place')}</b><small>{t('supprime ce que tu veux')}</small></span>
          <Icon name="chevronRight" size={19} />
        </button>
      )}
      {copy > 0 && (
        <button
          className="tinted tinted--quiet"
          onClick={async () => {
            await dropOldCopy()
            setCopy(0)
          }}
        >
          <Icon name="archive" size={26} />
          <span><b>{t('Supprimer l’ancienne copie ({size})', { size: offline.formatBytes(copy) })}</b><small>{t('Le double gardé quand l’app a changé de rangement')}</small></span>
        </button>
      )}
      <Backup onRestored={onRestored} />
      <div>
        {isNative() && <Go icon="history" label="Ajouter mes anciennes sorties" onClick={onOldRuns} />}
        {isNative() && <Go icon="warning" label="Passages signalés" value={reports || null} onClick={() => onPage('reports')} />}
        <Go icon="zone" label={<>{t('Zones à éviter')}<PlusTag /></>} value={zones.length || null} onClick={() => onPage('zones')} />
      </div>
      <ClearAll onClearData={onClearData} />
    </>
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
function Backup({ onRestored }) {
  const [message, setMessage] = useState(null)
  // Relire des centaines de sorties prend un instant : un second appui rouvrait la feuille.
  const [saving, setSaving] = useState(false)

  const backup = async () => {
    const stamp = new Date().toISOString().slice(0, 10)
    setSaving(true)
    try {
      const written = await saveTextFile(`lacet-sauvegarde-${stamp}.json`, await exportAll(), 'application/json')
      if (written) setMessage(t('Sauvegarde écrite. Garde-la hors du téléphone si tu comptes réinstaller l’app.'))
    } catch {
      setMessage(t('La sauvegarde n’a pas pu s’écrire : ton téléphone est peut-être plein.'))
    } finally {
      setSaving(false)
    }
  }

  const restore = async (file) => {
    if (!file) return
    try {
      const { favorites, history, left } = importAll(await file.text())
      // L'écran relit tout de suite ce qui vient d'être écrit : laissé à ses
      // listes d'avant, il les aurait réécrites par-dessus à la première occasion.
      onRestored?.()
      // Ce qui n'a pas tenu se dit, au lieu de disparaître : seulement sur un
      // téléphone où les listes n'ont pas pu passer dans leurs propres fichiers.
      const dehors = [
        left.favorites > 0 && tn('{favorites} favori (plafond de {MAX_FAVORITES})', '{favorites} favoris (plafond de {MAX_FAVORITES})', left.favorites, { favorites: left.favorites, MAX_FAVORITES }),
        left.history > 0 && tn('{history} sortie (plafond de {MAX_HISTORY})', '{history} sorties (plafond de {MAX_HISTORY})', left.history, { history: left.history, MAX_HISTORY }),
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
    <div>
      <div className="backup">
        <button onClick={backup} disabled={saving}><BackupPic out /><b>{t('Sauvegarder')}</b><small>{t('dans un fichier')}</small></button>
        {/* Seule une étiquette autour d'un champ caché sait ouvrir le choix de fichier sur iOS. */}
        <label>
          <BackupPic /><b>{t('Restaurer')}</b><small>{t('depuis ce fichier')}</small>
          <input
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            onChange={(e) => {
              restore(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
      </div>
      <p className="backup__said" role="status">{message}</p>
    </div>
  )
}

/** Tout effacer, en deux temps : un appui ne suffit pas à perdre des mois de sorties. */
function ClearAll({ onClearData }) {
  const [done, setDone] = useState(false)
  if (done) return <Note icon="check">{t('Tout est effacé : l\'app repart comme au premier jour.')}</Note>
  return (
    <div>
      <Danger
        label="Tout effacer"
        confirm="Confirmer l'effacement"
        onConfirm={async () => {
          await onClearData()
          setDone(true)
        }}
      />
      <p className="danger-note">{t('Sorties, favoris, réglages, contact, cartes. Sauvegarde avant si tu veux pouvoir revenir en arrière.')}</p>
    </div>
  )
}
