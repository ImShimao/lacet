/** @vitest-environment jsdom */
import { expect, it, vi } from 'vitest'

/**
 * Emporter un fichier par la feuille de partage.
 *
 * La refermer sans rien choisir n'est pas une panne, mais iOS et Android le signalent
 * comme une erreur : on doit pouvoir la distinguer d'un fichier qui n'a pas pu s'écrire.
 */
const [share, writeFile] = vi.hoisted(() => [vi.fn(), vi.fn()])
vi.mock('@capacitor/share', () => ({ Share: { share } }))
vi.mock('@capacitor/filesystem', async (original) => ({ ...(await original()), Filesystem: { writeFile } }))
const { shareTextFile } = await import('./native')

it('dit si le fichier est parti, si on a refermé la feuille, ou s’il n’a pas pu s’écrire', async () => {
  writeFile.mockResolvedValue({ uri: 'file:///cache/lacet.json' })
  share.mockResolvedValueOnce({ activityType: 'files' })
  expect(await shareTextFile('lacet.json', '{}', 'application/json')).toBe(true)
  share.mockRejectedValueOnce(new Error('Share canceled'))
  expect(await shareTextFile('lacet.json', '{}', 'application/json')).toBe(false)
  writeFile.mockRejectedValueOnce(new Error('No space left on device'))
  await expect(shareTextFile('lacet.json', '{}', 'application/json')).rejects.toThrow('No space')
})
