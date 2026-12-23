import { useState } from 'react'
import Icon from './Icon.jsx'
import { offlineStyleFor } from './mapStyles'
import * as offline from './offlineMaps'

import { t } from './i18n'
/**
 * Rendre la carte d'un parcours disponible hors ligne, ou la retirer.
 *
 * Le téléchargement est **explicite, parcours par parcours**. Le réflexe aurait
 * été de garder automatiquement tous les favoris : c'est justement ce qu'il ne
 * faut pas faire. Quelques mégaoctets partent à chaque fois, souvent sur des
 * données mobiles, et personne n'a demandé à remplir son téléphone avec les
 * quarante boucles gardées depuis six mois. Un geste, un parcours, une taille
 * annoncée ensuite.
 *
 * Le retrait demande une confirmation, non parce que la perte serait grave —
 * tout se retélécharge — mais parce que le moment où l'on touche cette liste
 * est souvent celui où l'on n'a plus de réseau pour la reconstituer.
 */
export default function OfflineControl({ route, mapStyle }) {
  // Certains fonds ne se gardent pas hors ligne (OpenStreetMap l'interdit) : on
  // garde alors le fond par défaut, et la pastille le dit.
  const style = offlineStyleFor(mapStyle)
  const [entry, setEntry] = useState(() => ({
    stored: offline.isStored(route),
    bytes: offline.storedBytes(route),
    zoom: offline.storedZoom(route),
    label: offline.storedStyleLabel(route),
  }))
  const [progress, setProgress] = useState(null)
  const [confirm, setConfirm] = useState(false)
  const [failed, setFailed] = useState(null)

  const refresh = () =>
    setEntry({
      stored: offline.isStored(route),
      bytes: offline.storedBytes(route),
      zoom: offline.storedZoom(route),
      label: offline.storedStyleLabel(route),
    })

  // Une sortie libre n'a pas de tracé : il n'y a pas de carte à délimiter. Une
  // sortie ancienne réduite à son résumé n'en a plus, mais sa carte peut être
  // restée : on la montre encore, pour pouvoir la retirer.
  if (!offline.isAvailable() || (!route.geometry?.length && !entry.stored)) return null

  async function start() {
    setFailed(null)
    setProgress(0)
    try {
      await offline.download(route, style, setProgress)
      refresh()
    } catch (e) {
      setFailed(e.message || t('Le téléchargement a échoué.'))
    } finally {
      setProgress(null)
    }
  }

  if (progress !== null) {
    return (
      <span
        className="offline offline--busy"
        role="progressbar"
        aria-valuenow={Math.round(progress * 100)}
        aria-label={t('Téléchargement de la carte de {name}', { name: route.name })}
      >
        <b>{Math.round(progress * 100)}%</b>
        <i style={{ transform: `scaleX(${progress})` }} />
      </span>
    )
  }

  if (entry.stored) {
    // La carte a été prise avec un fond donné ; sous un autre, elle ne servira
    // pas. Le dire vaut mieux que d'afficher une pastille verte trompeuse.
    const autreFond = entry.label && entry.label !== style.label
    return confirm ? (
      <button
        className="offline offline--warn"
        onClick={async () => {
          await offline.remove(route)
          setConfirm(false)
          refresh()
        }}
        onBlur={() => setConfirm(false)}
        title={t('Confirmer le retrait')}
      >
        <Icon name="close" size={14} />{t('Retirer ?')}</button>
    ) : (
      <button
        className={`offline offline--on ${autreFond ? 'offline--other' : ''}`}
        onClick={() => setConfirm(true)}
        title={
          autreFond
            ? t('Carte gardée pour le fond « {label} » — {v2}', { label: entry.label, v2: offline.formatBytes(entry.bytes) })
            : t('Carte disponible hors ligne — {v1}, zoom {zoom}', { v1: offline.formatBytes(entry.bytes), zoom: entry.zoom })
        }
      >
        <Icon name={autreFond ? 'layers' : 'check'} size={14} />
        {offline.formatBytes(entry.bytes)}
      </button>
    )
  }

  return (
    <button
      className={`offline ${failed ? 'offline--warn' : ''}`}
      onClick={start}
      title={failed || t('Garder le fond « {label} » hors ligne pour ce parcours', { label: style.label })}
      aria-label={t('Rendre {name} disponible hors ligne', { name: route.name })}
    >
      <Icon name={failed ? 'warning' : 'download'} size={14} />
    </button>
  )
}
