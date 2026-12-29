import { useSyncExternalStore } from 'react'
import { player } from '../engine/playback/player'
export function useClock() {
  return useSyncExternalStore(player.subscribe, player.snapshot)
}
