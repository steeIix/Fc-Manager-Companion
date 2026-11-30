// FC 27 specifics. The databases inside an FC 27 save use the FC 26 table layout, but several ID
// fields are stored against a different base, and new player fields appeared. Values below were
// worked out by matching ~13,000 players, 749 clubs and ~500 managers present in both games.
import type { Row, Unpacked } from './parser'

/** Growth (development) profiles: EA confirms six; names from community analysis (CMTracker).
 *  Which number is which profile is inferred from the data (ages, potential gaps, example players)
 *  and not yet confirmed in-game, so the UI marks it as "likely". */
export const GROWTH_PROFILES: Record<number, { name: string; blurb: string }> = {
  1: { name: 'Default', blurb: 'Steady improvement, peak around 27–30, gradual decline.' },
  2: { name: 'Complete Technician', blurb: 'Slower development that keeps going; best years around 27–34.' },
  3: { name: 'Explosive Start', blurb: 'Rapid early growth, peak around 22–27; decline can come sooner.' },
  4: { name: 'Meteoric Peak', blurb: 'Fast early growth and a long peak, roughly 22–30.' },
  5: { name: 'Consistent Performer', blurb: 'Normal pace, but holds a high level into the mid-30s.' },
  6: { name: 'Late Bloomer', blurb: 'Slow early years; peak may not arrive until about 30–34.' },
}

/** Subtract these from the parsed value to get the real EA id (players +1, clubs/leagues +2, a manager's club +1). */
const ID_SHIFT: Record<string, Record<string, number>> = {
  players: { playerid: 1 },
  teamplayerlinks: { playerid: 1, teamid: 2 },
  teams: { teamid: 2 },
  leagueteamlinks: { teamid: 2, leagueid: 2, prevleagueid: 2 },
  leagues: { leagueid: 2 },
  manager: { teamid: 1 },
}
/** New FC 27 player fields (by their 4-letter field code). */
const NEW_PLAYER_FIELDS: Record<string, string> = { cmGX: 'wage', OwTX: 'growthprofile', pSzm: 'releaseclause' }

export function normalizeFc27(t: Record<string, Row[]>) {
  for (const [table, fields] of Object.entries(ID_SHIFT)) for (const r of t[table] ?? []) for (const [f, d] of Object.entries(fields)) {
    const v = r[f]; if (typeof v === 'number' && v > 0) r[f] = v - d
  }
  for (const r of t.players ?? []) {
    for (const [code, name] of Object.entries(NEW_PLAYER_FIELDS)) if (code in r) { r[name] = r[code]; delete r[code] }
    // Contract end is stored as a two-digit year in FC 27.
    const c = r.contractvaliduntil; if (typeof c === 'number' && c > 0 && c < 1000) r.contractvaliduntil = 2000 + c
  }
}

/** Last ten match ratings for the players in the "mflp" section (your squad). Ten identical 6.8s mean "no matches yet". */
export function readRecentRatings(u: Unpacked, ids: Set<number>): Map<number, number[]> {
  const out = new Map<number, number[]>(), s = u.sections.get('mflp')
  if (!s) return out
  const d = new Uint8Array(u.data), dv = new DataView(u.data)
  for (let p = s[0]; p + 51 <= s[1]; p++) {
    if (d[p] !== 1 || d[p + 10] !== 1 || d[p + 9] > 5) continue
    const id = dv.getUint32(p + 1, true); if (!ids.has(id) || out.has(id)) continue
    const r: number[] = []
    for (let k = 0; k < 10; k++) { const f = dv.getFloat32(p + 11 + k * 4, true); if (!(f >= 0 && f <= 10.01)) break; r.push(Math.round(f * 10) / 10) }
    if (r.length === 10 && !r.every(x => x === 6.8)) out.set(id, r)
  }
  return out
}

/**
 * The career's current date. FC 27 keeps few news events (none at all right after a season rollover),
 * so the date comes from the "mrdp" section, which starts with the in-game day as yyyymmdd (u32, after
 * a presence byte). Checked on three saves: 30 May 2027, 14 Jun 2027 and 29 Jun 2031.
 */
export function readCareerDate(u: Unpacked): number | null {
  const ok = (v: number) => v >= 20200101 && v <= 20601231 && v % 100 >= 1 && v % 100 <= 31 && Math.floor(v / 100) % 100 >= 1 && Math.floor(v / 100) % 100 <= 12
  const d = new Uint8Array(u.data), dv = new DataView(u.data)
  for (const tag of ['mrdp', 'mkst']) {
    const s = u.sections.get(tag); if (!s) continue
    for (let p = s[0] + 6; p + 5 <= Math.min(s[1], s[0] + 48); p++) if (d[p] === 1 && ok(dv.getUint32(p + 1, true))) return dv.getUint32(p + 1, true)
  }
  return null
}
