import type { World } from './model'
import { seasonLabel } from './model'
import { recFromWorld, seasonKeyOf, type SeasonRec } from './season'
export interface PSnap { id: number; n: string; ovr: number; pot: number; age: number; birth?: string; contract?: number | null; pos: string; t: number; team: string; v: number; g: number; ar?: string; rk?: number }
/** ovr = the game's stored rating; cr = Companion squad rating (saves from v30 on). */
export interface TSnap { id: number; n: string; ovr: number; v: number; lg: string; cr?: number; rk?: number }
export interface Snapshot {
  /** Game version of the save (26 when missing). */
  ver?: number
  /** Season this save belongs to ("2031/32"); a game keeps one save per season. */
  seasonKey?: string
  /** The season's stats, tables, finals and managers (v38+; older saves get it from Re-read saved files). */
  rec?: SeasonRec
  events?: { p: number; f: number; t: number; d: number; k: string }[]; order?: number; history?: HistoryFinish[]; id: string; gameId?: string; label: string; fileName: string; savedAt: number; asOf: number; season: number; manager: string; clubId: number; club: string; players: PSnap[]; teams: TSnap[] }
export type SnapMeta = Omit<Snapshot, 'players' | 'teams'> & { playerCount: number }
export interface HistoryFinish { season: number; team: number; league: number; position: number; completed: boolean }
export interface Game { historyPositions?: Record<string, number>; /** Ballon d'Or podiums you've set and locked, per season key (1st, 2nd, 3rd player IDs). */ ballonLocks?: Record<string, number[]>; id: string; name: string; createdAt: number; shortlist: number[] }
export interface SavedFile { id: string; gameId: string; name: string; data: ArrayBuffer }
const DB = 'fc26-companion'
export function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 4)
    r.onupgradeneeded = () => {
      const db = r.result
      if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('games')) db.createObjectStore('games', { keyPath: 'id' }).put({ id: 'legacy', name: 'My first game / existing snapshots', createdAt: Date.now(), shortlist: [] })
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' })
      const store = r.transaction!.objectStore('snapshots'), all = store.getAll()
      // v4: index snapshots by game so a game's saves load without reading every other game's.
      if (!store.indexNames.contains('gameId')) store.createIndex('gameId', 'gameId')
      all.onsuccess = () => {
        const counts = new Map<string,number>()
        const sorted = (all.result as Snapshot[]).sort((a,b) => a.savedAt - b.savedAt || a.id.localeCompare(b.id))
        for (const s of sorted) { const gameId = s.gameId || 'legacy', order = (counts.get(gameId) ?? 0) + 1; counts.set(gameId,order); store.put(recordedSnapshot({ ...s, gameId, order })) }
      }
    }
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); resolve(r.result) }; r.onerror = () => reject(r.error)
    r.onblocked = () => reject(new Error('Close other Companion tabs, then try again.'))
  })
}
export async function transact<T>(stores: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T>): Promise<T> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode); let result: T
    t.oncomplete = () => { db.close(); resolve(result) }
    t.onabort = t.onerror = () => { db.close(); reject(t.error || new Error('Could not store data. Check browser storage space.')) }
    try { const r = work(t); r.onsuccess = () => { result = r.result } } catch (e) { t.abort(); reject(e) }
  })
}
const tx = <T,>(store: string, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>) => transact([store], mode, t => work(t.objectStore(store)))
export function fromWorld(w: World, fileName: string, gameId = 'legacy'): Snapshot {
  const c = w.career
  return { id: crypto.randomUUID(), ver: w.version, seasonKey: seasonKeyOf(w), rec: recFromWorld(w), gameId, label: '', fileName, savedAt: Date.now(), asOf: c.asOf.getTime(), season: c.season, manager: c.manager, clubId: c.clubId, club: c.club?.name ?? '',
    events: w.events.map(e => ({ p: e.playerId, f: e.fromId, t: e.toId, d: e.date, k: e.kind })),
    players: w.players.map(p => ({ id: p.id, n: p.name, ovr: p.ovr, pot: p.pot, age: p.age, birth: p.birth, contract: p.contractUntil || null, pos: p.pos, t: p.teamId, team: p.team, v: p.value, g: p.gender, ar: p.archetype.label, rk: p.rank })),
    history: c.history.map(h => ({ season: Number(h.season), team: Number(h.teamid), league: Number(h.leagueid), position: Number(h.tableposition), completed: Number(h.season) < c.season })),
    teams: w.teams.map(t => ({ id: t.id, n: t.name, ovr: t.game.ovr, v: t.squadValue, lg: t.league, ...(t.rating ? { cr: t.rating.score } : {}), ...(t.ratingRank ? { rk: t.ratingRank } : {}) })) }
}
export const saveSnapshot = (s: Snapshot) => tx('snapshots', 'readwrite', st => st.put(recordedSnapshot({ ...s, gameId: s.gameId || 'legacy' }))).finally(invalidateSnapshots)
export const saveWithFile = async (s: Snapshot, data: ArrayBuffer) => {
  const gameId = s.gameId || 'legacy', mine = await allSnapshots(gameId)
  const order = mine.find(x => x.id === s.id)?.order ?? Math.max(0, ...mine.map(x => x.order ?? 0)) + 1
  return transact(['snapshots', 'files'], 'readwrite', t => {
    t.objectStore('files').put({ id: s.id, gameId: s.gameId, name: s.fileName, data })
    return t.objectStore('snapshots').put(recordedSnapshot({ ...s, gameId, order }))
  }).finally(invalidateSnapshots)
}
export const deleteSnapshot = (id: string) => transact(['snapshots', 'files'], 'readwrite', t => { t.objectStore('files').delete(id); return t.objectStore('snapshots').delete(id) }).finally(invalidateSnapshots)
export const getSnapshot = (id: string) => tx<Snapshot | undefined>('snapshots', 'readonly', st => st.get(id))
export const getSavedFile = (id: string) => tx<SavedFile | undefined>('files', 'readonly', st => st.get(id))
/** Which of these snapshots still have their original save file stored (reads keys only). */
export async function storedFileIds(): Promise<Set<string>> { return new Set((await tx<IDBValidKey[]>('files', 'readonly', st => st.getAllKeys())).map(String)) }
/** Remove stored save files (15 MB each); the snapshots' comparison data stays. */
export const dropSavedFiles = (ids: string[]) => transact(['files'], 'readwrite', t => { const st = t.objectStore('files'); for (const id of ids.slice(1)) st.delete(id); return st.delete(ids[0]) })
// Snapshots are large (every player in the world), so each game's list is read from IndexedDB once
// per tab and shared by every screen; any write clears it here and, via BroadcastChannel, in other tabs.
const cache = new Map<string, Promise<Snapshot[]>>()
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('fc26-snapshots') : null
channel?.addEventListener('message', () => cache.clear())
export function invalidateSnapshots() { cache.clear(); channel?.postMessage('changed') }
const bySnapshotOrder = (a: Snapshot, b: Snapshot) => (a.order ?? 0) - (b.order ?? 0) || a.savedAt - b.savedAt || a.id.localeCompare(b.id)
export function allSnapshots(gameId = 'legacy'): Promise<Snapshot[]> {
  let hit = cache.get(gameId)
  if (!hit) {
    hit = tx<Snapshot[]>('snapshots', 'readonly', st => st.indexNames.contains('gameId') ? st.index('gameId').getAll(gameId) : st.getAll())
      .then(all => all.filter(s => (s.gameId || 'legacy') === gameId).sort(bySnapshotOrder))
    hit.catch(() => cache.delete(gameId))
    cache.set(gameId, hit)
  }
  return hit
}
/** A snapshot's players by id (built once per snapshot). */
const playerMaps = new WeakMap<Snapshot, Map<number, PSnap>>()
export function snapPlayer(s: Snapshot, id: number) { let m = playerMaps.get(s); if (!m) { m = new Map(s.players.map(p => [p.id, p])); playerMaps.set(s, m) } return m.get(id) }
export async function listSnapshots(gameId = 'legacy'): Promise<SnapMeta[]> { return (await allSnapshots(gameId)).map(({ players, teams, ...m }) => ({ ...m, playerCount: players.length })) }
export async function renameSnapshot(id: string, label: string) { const s = await getSnapshot(id); if (s) await saveSnapshot({ ...s, label }) }
export const listGames = () => tx<Game[]>('games', 'readonly', s => s.getAll())
const putGame = (g: Game) => tx('games', 'readwrite', s => s.put(g))
/** Save a game. A copy that doesn't carry the locked Ballon d'Or podiums (an older copy held in the UI) keeps the stored ones. */
export async function saveGame(g: Game) {
  if (!('ballonLocks' in g)) { const old = (await listGames()).find(x => x.id === g.id); if (old?.ballonLocks) g = { ...g, ballonLocks: old.ballonLocks } }
  return putGame(g)
}
export async function toggleTarget(gameId: string, id: number) {
  return transact(['games'], 'readwrite', t => {
    const s = t.objectStore('games'), r = s.get(gameId)
    r.addEventListener('success', () => { const g: Game = r.result; if (!g) { t.abort(); return }; g.shortlist = g.shortlist.includes(id) ? g.shortlist.filter(x => x !== id) : [...g.shortlist, id]; s.put(g) })
    return r
  })
}
export async function exportGame(game: Game) {
  game = (await listGames()).find(x => x.id === game.id) ?? game   // the stored copy, with everything locked in
  const snapshots = await allSnapshots(game.id)
  const files = (await Promise.all(snapshots.map(s => getSavedFile(s.id)))).filter((f): f is SavedFile => !!f)
  const encoded = await Promise.all(files.map(f => new Promise<{ id: string; name: string; data: string }>((resolve, reject) => {
    const r = new FileReader(); r.onerror = () => reject(r.error); r.onload = () => resolve({ id: f.id, name: f.name, data: String(r.result).split(',')[1] }); r.readAsDataURL(new Blob([f.data]))
  })))
  return JSON.stringify({ format: 'fc26-companion-game', version: 1, game, snapshots, files: encoded })
}
export function validateBundle(value: unknown): { game: Game; snapshots: Snapshot[]; files: { id: string; name: string; data: string }[] } {
  const x = value as any
  const str = (v: unknown) => typeof v === 'string'
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
  if (!x || x.format !== 'fc26-companion-game' || x.version !== 1 || !x.game || !str(x.game.name) || !Array.isArray(x.game.shortlist) || !x.game.shortlist.every(num) || !Array.isArray(x.snapshots) || !Array.isArray(x.files)) throw new Error('Not a supported Companion game export.')
  if (x.game.historyPositions !== undefined && (!x.game.historyPositions || typeof x.game.historyPositions !== 'object' || Array.isArray(x.game.historyPositions) || !Object.entries(x.game.historyPositions).every(([k,v]) => /^\d+:\d+:\d+$/.test(k) && typeof v==='number' && Number.isInteger(v) && v>=1 && v<=100))) throw new Error('Invalid history corrections.')
  const ids = new Set<string>()
  for (const s of x.snapshots) {
    if (!s || !str(s.id) || ids.has(s.id) || !['label','fileName','manager','club'].every(k => str(s[k])) || !['asOf','savedAt','season','clubId'].every(k => num(s[k])) || !Array.isArray(s.players) || !Array.isArray(s.teams)) throw new Error('Invalid or duplicate snapshot in export.')
    if (s.order !== undefined && (!Number.isInteger(s.order) || s.order < 1)) throw new Error('Invalid save order.')
    if (s.history !== undefined && (!Array.isArray(s.history) || !s.history.every((h:any) => h && ['season','team','league','position'].every(k=>num(h[k])) && typeof h.completed === 'boolean'))) throw new Error('Invalid history records.')
    ids.add(s.id)
    const playerIds = new Set<number>()
    for (const p of s.players) { if (!p || !['id','ovr','pot','t','g'].every(k => num(p[k])) || !['age','v'].every(k => p[k] === null || num(p[k])) || (p.birth !== undefined && !str(p.birth)) || (p.contract !== undefined && p.contract !== null && !num(p.contract)) || !['n','pos','team'].every(k => str(p[k])) || playerIds.has(p.id)) throw new Error('Invalid player in export.'); playerIds.add(p.id) }
    for (const t of s.teams) if (!t || !['id','ovr'].every(k => num(t[k])) || (t.cr !== undefined && !num(t.cr)) || (t.rk !== undefined && !num(t.rk)) || !(t.v === null || num(t.v)) || !['n','lg'].every(k => str(t[k]))) throw new Error('Invalid club in export.')
  }
  const fileIds = new Set<string>()
  for (const f of x.files) { if (!f || !ids.has(f.id) || fileIds.has(f.id) || !str(f.name) || !str(f.data)) throw new Error('Invalid saved file in export.'); fileIds.add(f.id) }
  return x
}
export async function importGame(text: string): Promise<Game> {
  const x = validateBundle(JSON.parse(text)), id = crypto.randomUUID()
  const g: Game = { id, name: x.game.name + ' (imported)', createdAt: Date.now(), shortlist: [...new Set(x.game.shortlist)], historyPositions: x.game.historyPositions }
  const ids = new Map(x.snapshots.map(s => [s.id, crypto.randomUUID()]))
  const files = x.files.map(f => { const decoded = atob(f.data); if (!decoded.startsWith('FBCHUNKS')) throw new Error('A saved file in this export is not an FC career save.'); return { id: ids.get(f.id)!, gameId: id, name: f.name, data: Uint8Array.from(decoded, c => c.charCodeAt(0)).buffer } })
  await transact(['games','snapshots','files'], 'readwrite', t => {
    const ordered = x.snapshots.slice().sort((a,b) => a.order != null && b.order != null ? a.order - b.order : a.savedAt - b.savedAt)
    ordered.forEach((s,i) => t.objectStore('snapshots').put(recordedSnapshot({ ...s, order: i + 1, id: ids.get(s.id)!, gameId: id })))
    for (const f of files) t.objectStore('files').put(f)
    return t.objectStore('games').put(g)
  })
  invalidateSnapshots()
  return g
}

export function recordedSnapshot(s: Snapshot): Snapshot {
  const { dateSource, originalAsOf, derivedDataStale, ...rest } = s as Snapshot & {dateSource?: string; originalAsOf?: number; derivedDataStale?: boolean}
  return { ...rest }
}
/** A save's season: stored key, else from its date (FC 27) or the career's season count (FC 26). */
export function keyOf(s: { seasonKey?: string; ver?: number; asOf: number; season: number }): string {
  if (s.seasonKey) return s.seasonKey
  if ((s.ver ?? 26) === 27) { const d = new Date(s.asOf), y = d.getUTCFullYear(), start = d.getUTCMonth() >= 6 ? y : y - 1; return `${start}/${String(start + 1).slice(2)}` }
  return seasonLabel(s.season)
}
export const snapshotTitle = (s: { order?: number; label: string; seasonKey?: string; ver?: number; asOf?: number; season?: number }) =>
  `${s.asOf != null ? keyOf(s as { asOf: number; season: number }) : `Save ${s.order ?? '?'}`}${s.label ? ` · ${s.label}` : ''}`

/**
 * One save per season: the latest save of a season replaces the earlier ones (their stored files go too).
 * Returns what was removed. A save without club stats never replaces one that has them.
 */
export async function keepOnePerSeason(gameId: string): Promise<string[]> {
  const all = await allSnapshots(gameId), groups = new Map<string, Snapshot[]>()
  for (const s of all) { const k = keyOf(s); (groups.get(k) ?? groups.set(k, []).get(k)!).push(s) }
  const removed: string[] = []
  const hasStats = (s: Snapshot) => (s.rec?.stats.length ?? 0) > 0
  for (const [k, list] of groups) {
    if (list.length < 2) continue
    const keep = list.slice().sort((a, b) => Number(hasStats(b)) - Number(hasStats(a)) || b.asOf - a.asOf || b.savedAt - a.savedAt)[0]
    // Keep track of managers the replaced saves had, so a mid-season change still shows in the season review.
    if (keep.rec) {
      const current = new Map(keep.rec.managers.map(m => [m[0], m[1]])), past = new Map((keep.rec.pastManagers ?? []).map(m => [m[0] + ':' + m[1], m]))
      for (const s of list.slice().sort((a, b) => a.asOf - b.asOf)) if (s !== keep && s.asOf < keep.asOf) for (const m of [...(s.rec?.managers ?? []), ...(s.rec?.pastManagers ?? [])])
        if (current.get(m[0]) !== m[1] && !past.has(m[0] + ':' + m[1])) past.set(m[0] + ':' + m[1], m)
      if (past.size) await saveSnapshot({ ...keep, rec: { ...keep.rec, pastManagers: [...past.values()] } })
    }
    for (const s of list) if (s !== keep) { await deleteSnapshot(s.id); removed.push(`${k} (${new Date(s.asOf).toISOString().slice(0, 10)})`) }
  }
  return removed
}
export const historyKey = (season:number,team:number,league:number) => `${season}:${team}:${league}`
export function recoverFinish(history: HistoryFinish[], season:number,team:number,league:number): number | null {
  const positions = new Set(history.filter(h=>h.completed && h.season===season && h.team===team && h.league===league && h.position>0).map(h=>h.position))
  return positions.size===1 ? [...positions][0] : null
}
export const setHistoryPosition = (gameId:string, key:string, position:number | null) => transact(['games'],'readwrite',t=>{
  if (position !== null && (!Number.isInteger(position) || position<1 || position>100)) throw new Error('Enter a position from 1 to 100.')
  const store=t.objectStore('games'),r=store.get(gameId)
  r.addEventListener('success',()=>{ const g:Game=r.result; if(!g){t.abort();return}; const historyPositions={...g.historyPositions}; if(position===null)delete historyPositions[key];else historyPositions[key]=position;store.put({...g,historyPositions}) })
  return r
})
