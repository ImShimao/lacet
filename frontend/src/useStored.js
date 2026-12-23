import { useState } from 'react'
import { load, save } from './storage'

/** Un réglage booléen gardé dans le stockage, vrai par défaut. */
export function useStored(key) {
  const [on, setOn] = useState(() => load()[key] !== false)
  return [
    on,
    (value) => {
      setOn(value)
      save({ [key]: value })
    },
  ]
}
