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
})
