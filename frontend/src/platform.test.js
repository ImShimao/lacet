/** @vitest-environment jsdom */
/**
 * Hors de l'app, un fichier se télécharge : le partage de Capacitor n'existe
 * pas dans un navigateur d'ordinateur, et l'export GPX de la version web ne
 * faisait rien.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveTextFile } from './platform'

describe('saveTextFile hors de l\'app', () => {
  afterEach(() => vi.restoreAllMocks())

  it('télécharge le fichier sous son nom, sans passer par le partage natif', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:gpx')
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      expect(this.download).toBe('boucle.gpx')
      expect(this.href).toBe('blob:gpx')
    })
    await saveTextFile('boucle.gpx', '<gpx/>', 'application/gpx+xml')
    expect(click).toHaveBeenCalledOnce()
    expect(URL.createObjectURL.mock.calls[0][0].type).toBe('application/gpx+xml')
    expect(document.querySelector('a[download]')).toBeNull()
  })

  it('sur un téléphone, ouvre le menu de partage avec le fichier, sans télécharger', async () => {
    window.matchMedia = vi.fn(() => ({ matches: true }))
    navigator.canShare = vi.fn(() => true)
    navigator.share = vi.fn(async () => {})
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await saveTextFile('boucle.gpx', '<gpx/>', 'application/gpx+xml')
    const [{ files }] = navigator.share.mock.calls[0]
    expect(files[0].name).toBe('boucle.gpx')
    expect(click).not.toHaveBeenCalled()

    // Refermé sans rien choisir : pas de téléchargement en prime.
    navigator.share = vi.fn(async () => {
      throw Object.assign(new Error('annulé'), { name: 'AbortError' })
    })
    await saveTextFile('boucle.gpx', '<gpx/>', 'application/gpx+xml')
    expect(click).not.toHaveBeenCalled()
    delete window.matchMedia
  })
})
