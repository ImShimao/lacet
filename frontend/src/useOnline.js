import { useSyncExternalStore } from 'react'

const watch = (tell) => {
  window.addEventListener('online', tell)
  window.addEventListener('offline', tell)
  return () => {
    window.removeEventListener('online', tell)
    window.removeEventListener('offline', tell)
  }
}

/** Le téléphone a-t-il du réseau ? Suit les coupures sans attendre une recherche. */
const useOnline = () => useSyncExternalStore(watch, () => navigator.onLine !== false)
export default useOnline
