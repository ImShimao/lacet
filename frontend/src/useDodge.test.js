/** @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * « Contourner » depuis la fiche : la boucle change d'un doigt, et celle d'avant
 * revient d'un autre.
 */

const avoid = vi.hoisted(() => vi.fn())
vi.mock('./engine/client', () => ({ avoidOnDevice: avoid }))
const { default: useDodge } = await import('./useDodge')

const old = { id: 'r0-5000', name: 'Boucle nord', geometry: [[7, 48], [7.02, 48]], destination: { lat: 48, lon: 7.02 } }
const passage = { mid: [7.01, 48], from_m: 700, length_m: 300, kind: 'axe', name: 'Rue X' }

function mount(selected = old) {
  const [swap, fail] = [vi.fn(), vi.fn()]
  const hook = renderHook((props) => useDodge(props), { initialProps: { selected, request: { sport: 'run' }, swap, fail } })
  return { ...hook, swap, fail, show: (route) => hook.rerender({ selected: route, request: { sport: 'run' }, swap, fail }) }
}

beforeEach(() => {
  avoid.mockReset()
})

describe('contourner un passage depuis la fiche', () => {
  it('remplace la boucle, garde celle d’avant, et la rend', async () => {
    avoid.mockResolvedValue({ route: { id: 'r100-5100', geometry: old.geometry } })
    const { result, swap, show } = mount()
    await act(() => result.current.dodge(passage))
    const [id, route] = swap.mock.calls[0]
    expect(id).toBe(old.id)
    expect(route.destination).toBe(old.destination)
    expect(route.avoided).toHaveLength(1)
    show(route)
    expect(result.current.before).toBe(old)
    act(() => result.current.undo())
    expect(swap).toHaveBeenLastCalledWith('r100-5100', old)
  })

  it('la boucle d’un ami reste sans son départ', async () => {
    avoid.mockResolvedValue({ route: { id: 'r100-5100', geometry: old.geometry } })
    const { result, swap } = mount({ ...old, imported: true, hidden: true })
    await act(() => result.current.dodge(passage))
    expect(swap.mock.calls[0][1]).toMatchObject({ imported: true, hidden: true })
  })

  it('sans chemin plus calme, ne touche à rien et le retient', async () => {
    avoid.mockResolvedValue({ route: null })
    const { result, swap } = mount()
    await act(() => result.current.dodge(passage))
    expect(swap).not.toHaveBeenCalled()
    expect(result.current.stuck).toEqual([700])
  })

  it('un moteur en panne le dit, et laisse réessayer', async () => {
    avoid.mockRejectedValue(new Error('réseau'))
    const { result, fail } = mount()
    await act(() => result.current.dodge(passage))
    expect(fail).toHaveBeenCalled()
    expect(result.current.busy).toBeNull()
    expect(result.current.stuck).toEqual([])
  })
})
