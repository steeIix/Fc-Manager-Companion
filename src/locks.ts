// Ballon d'Or podiums you've set yourself and locked in, per season. Stored on the game (so they travel with
// game exports) and applied wherever the Ballon d'Or is shown: Seasons, Hall of fame, honours, the Sim desk.
import { useSyncExternalStore } from 'react'
import { listGames, saveGame, type Game } from './snapshots'

let gameId: string | undefined, locks: Record<string, number[]> = {}, version = 0
const subs = new Set<() => void>()
const emit = () => { version++; subs.forEach(f => f()) }

/** Load the locks of the game that's open (call when the active game changes). */
export async function loadLocks(id: string | undefined) {
  gameId = id; locks = {}
  if (id) { const g = (await listGames()).find(x => x.id === id); if (gameId !== id) return; locks = { ...(g?.ballonLocks ?? {}) } }
  emit()
}
export const locksVersion = () => version
export const lockFor = (season: string): number[] | undefined => locks[season]

/** Lock a podium (1st, 2nd, 3rd: player IDs, the first required) for a season, or unlock it with null. */
export async function setLock(season: string, podium: number[] | null) {
  if (!gameId) throw new Error('Open a game first: locked Ballon d\'Or winners are saved with the game.')
  const g: Game | undefined = (await listGames()).find(x => x.id === gameId); if (!g) throw new Error('Game not found.')
  const next = { ...(g.ballonLocks ?? {}) }
  if (podium && podium.length) next[season] = podium; else delete next[season]
  await saveGame({ ...g, ballonLocks: next })
  locks = next; emit()
}

/** Re-render when locks change; returns a value that changes with them (use it in memo deps). */
export function useLocks(): number {
  return useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => version)
}
