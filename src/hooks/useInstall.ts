import { useSyncExternalStore } from 'react'

type InstallEvent = Event & { prompt: () => Promise<void> }
let offer: InstallEvent | null = null
const listeners = new Set<() => void>()
const put = (event: InstallEvent | null) => {
  offer = event
  for (const fn of listeners) fn()
}
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  put(event as InstallEvent)
})
addEventListener('appinstalled', () => put(null))
const ask = () => {
  void offer?.prompt()
  put(null)
}
/** Opens the browser's install question. Browsers offer it only when the editor runs from a website. */
export const useInstall = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => (offer ? ask : null),
  )
