import { useState } from 'react'
import { avoidOnDevice } from './engine/client'
import { fieldNotes } from './reports'
import { lineBetween } from './stretches'

/**
 * « Contourner » un passage depuis la fiche, avant de partir.
 *
 * Un doigt, et la boucle change ; celle d'avant reste à portée, avec sa distance
 * et sa note, tant qu'on n'est pas parti : un détour peut coûter plus qu'il ne
 * vaut, et c'est à qui court d'en juger.
 */
export default function useDodge({ selected, request, swap, fail }) {
  const [busy, setBusy] = useState(null)
  // Les boucles d'avant, par l'identifiant de celle qui les remplace ; et les
  // passages sans chemin plus calme, pour ne pas reproposer le bouton.
  const [befores, setBefores] = useState({})
  const [stuck, setStuck] = useState({})
  const before = befores[selected?.id] ?? null

  const dodge = async (passage) => {
    if (busy !== null || !request) return
    const old = selected
    setBusy(passage.from_m)
    try {
      const { route } = await avoidOnDevice({
        passage: { mid: passage.mid, from_m: passage.from_m, length_m: passage.length_m },
        route: { id: old.id, name: old.name, geometry: old.geometry },
        // Relus maintenant : un favori n'a pas de demande qui porte les zones.
        request: { ...request, ...fieldNotes() },
      })
      if (!route) {
        setStuck((s) => ({ ...s, [old.id]: [...(s[old.id] ?? []), passage.from_m] }))
        return
      }
      const line = lineBetween(old.geometry, passage.from_m, passage.from_m + passage.length_m)
      setBefores((b) => ({ ...b, [route.id]: old }))
      swap(old.id, {
        ...route,
        ...(old.destination && { destination: old.destination, roundtrip: old.roundtrip }),
        ...(old.imported && { imported: true, matched: true, hidden: old.hidden }),
        avoided: [...(old.avoided ?? []), line],
        dodged: [...(old.dodged ?? []), { name: passage.name, line }],
      })
    } catch (err) {
      fail(err)
    } finally {
      setBusy(null)
    }
  }

  return { dodge, busy, before, stuck: stuck[selected?.id] ?? [], undo: () => swap(selected.id, before) }
}
