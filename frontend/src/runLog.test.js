import { describe, expect, it } from 'vitest'
import { COLUMNS, batteryUse, logEvent, logPhone, logSample, screenOnSeconds } from './runLog'

/** Le journal d'une sortie : ce qu'on relit au PC quand la batterie ou le GPS déçoit. */
describe('le journal de la sortie', () => {
  it('garde un relevé toutes les dix secondes, rang pour rang avec ses colonnes', () => {
    const diag = {}
    for (let t = 0; t <= 30; t += 1) logSample(diag, { t, m: t * 3, accuracy: 4.6, speed: 3.04, alt: null, baro: 251.26, along: t * 3, screenOn: t < 15 })
    expect(diag.samples.map((row) => row[0])).toEqual([0, 10, 20, 30])
    expect(diag.samples[1]).toEqual([10, 30, 5, 3, null, 251.3, 30, 1, 0])
    expect(diag.samples[0]).toHaveLength(COLUMNS.samples.length)
    expect(screenOnSeconds(diag)).toBe(20)
  })

  it('dit la batterie au départ et à l’arrivée, et si le téléphone chargeait', () => {
    const diag = {}
    logPhone(diag, null, 0, true)
    expect(batteryUse(diag)).toBeNull()
    logPhone(diag, { battery: 82, charging: false, lowPower: false, thermal: 0, brightness: 60, model: 'iPhone15,2', ios: '18.2' }, 0, true)
    expect(batteryUse(diag)).toBeNull()
    // Un niveau que l'iPhone ne connaît pas n'est pas un zéro.
    logPhone(diag, { charging: false }, 60, false)
    logPhone(diag, { battery: 74, charging: false, lowPower: true, thermal: 1, brightness: 60 }, 120, false)
    expect(batteryUse(diag)).toEqual({ from: 82, to: 74, charged: false })
    expect(diag.battery.at(-1)).toHaveLength(COLUMNS.battery.length)
  })

  it('complète le journal d’une sortie reprise, gardée avant lui', () => {
    const diag = { fixes: 3 }
    logEvent(diag, 'resume', 40, 120.4)
    expect(diag.events).toEqual([{ t: 40, m: 120, type: 'resume' }])
  })
})
