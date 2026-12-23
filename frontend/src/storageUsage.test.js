/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it } from 'vitest'
import { forgetTrim, load, save, usage } from './storage'

/**
 * Savoir ce qu'on garde, et l'apprendre quand ça déborde.
 *
 * L'app sacrifie des sorties anciennes quand le navigateur refuse d'écrire.
 * C'est défendable ; le faire sans que personne l'apprenne ne l'est pas. Ces
 * tests tiennent les deux bouts : la mesure doit être juste, et l'élagage doit
 * laisser une trace lisible.
 */

const sortie = (i, avecTrace = true) => ({
  id: 'h' + i,
  name: 'Boucle ' + i,
  ranAt: new Date(2026, 8, 1 + i).toISOString(),
  actual_distance_m: 10_000,
  actual_duration_s: 3600,
  track: avecTrace ? Array.from({ length: 200 }, (_, k) => [7.2 + k / 1e4, 47.9]) : null,
})

describe('le poids de ce qui est gardé', () => {
  beforeEach(() => localStorage.clear())

  it('dit combien il y en a, et ce qu’ils pèsent', () => {
    save({ history: [sortie(1), sortie(2, false)], favorites: [{ id: 'f', geometry: [] }] })
    const u = usage()
    expect(u.history.count).toBe(2)
    expect(u.favorites.count).toBe(1)
    // La trace pèse l'essentiel d'une sortie enregistrée.
    expect(u.history.bytes).toBeGreaterThan(20 * JSON.stringify(sortie(2, false)).length)
  })

  it('laisse une trace lisible quand il a fallu élaguer', () => {
    // Un stockage qui refuse tout ce qui dépasse une taille : le navigateur
    // plein, en somme.
    const donnees = new Map()
    const petit = {
      getItem: (k) => donnees.get(k) ?? null,
      setItem: (k, v) => {
        if (v.length > 25_000) throw new DOMException('QuotaExceededError')
        donnees.set(k, v)
      },
      removeItem: (k) => donnees.delete(k),
      clear: () => donnees.clear(),
    }
    const vrai = globalThis.localStorage
    Object.defineProperty(globalThis, 'localStorage', { value: petit, configurable: true })
    try {
      // D'abord alléger : les traces des plus anciennes partent, pas une sortie.
      save({ history: Array.from({ length: 40 }, (_, i) => sortie(i)) })
      let u = usage()
      expect(u.trimmed).toMatchObject({ from: 40, to: 40, briefed: 35 })
      expect(load().history).toHaveLength(40)
      expect(load().history[4].track).toHaveLength(200)
      expect(load().history[5].track).toBeUndefined()
      expect(load().history[39].actual_distance_m).toBe(10_000)
      forgetTrim()
      expect(usage().trimmed).toBeNull()

      // Des résumés seulement, trop nombreux : là, il faut supprimer — les
      // plus anciens, et le dire.
      save({ history: Array.from({ length: 400 }, (_, i) => sortie(i, false)).map(({ track, ...s }) => s) })
      u = usage()
      expect(u.trimmed.from).toBe(400)
      expect(u.trimmed.to).toBeLessThan(400)
      expect(u.trimmed.briefed).toBe(0)
      // Les plus récentes sont celles qui restent.
      expect(load().history[0].id).toBe('h0')
      forgetTrim()

      // Et quand même l'élagage ne suffit pas, il n'y a plus de disque où
      // noter quoi que ce soit : l'échec se garde alors en mémoire, sans quoi
      // l'écran laisserait croire que tout est enregistré.
      save({ history: Array.from({ length: 40 }, (_, i) => sortie(i)), favorites: [{ gros: 'x'.repeat(30_000) }] })
      expect(usage().refusedAt).not.toBeNull()
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { value: vrai, configurable: true })
    }
  })
})
