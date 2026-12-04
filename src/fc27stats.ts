// FC 27 season statistics and standings, read from the "mecf" (competitions) section.
//
// Player stats: a counted block of 64-byte records, one per player per competition this season.
// Worked out from a save edited with the Live Editor (Esposito's UCL goals/assists) and checked
// against in-game squad totals for five Real Madrid players and the LaLiga table. Bit layout
// (LSB-first): 8–25 club/nation id+1 · 26–44 player id+1 · 45–54 competition id · byte 9 u16
// sum of match ratings ×10 · byte 12 goals · 105–110 yellows · 111–113 reds · 117–123 apps ·
// 124–130 rated matches (short sub appearances get no rating) · 131–137 assists · 162–167 clean sheets.
// The average is the rating sum over rated matches, truncated to one decimal like the game shows it.
//
// Standings: rows "ff 01 <u16 row> <2 bytes> <u32 team> <u8 slot> hw hd hl hgf hga aw ad al agf aga pts".
// FC 27 only writes league tables to the database at season end, so mid-season tables come from here.
import type { Row, Unpacked } from './parser'
import { describeComp, isLeagueStructure, nationName, type CompInfo } from './fc27comps'

/** avg is shown like the game (truncated to one decimal); rating is the exact average, for sorting. */
export interface CompStat { comp: number; team: number; apps: number; goals: number; assists: number; cs: number; yellows: number; reds: number; avg: number | null; rating: number | null; rated: number; rsum: number }
export interface Competition { id: number; name: string; kind: 'league' | 'cup' | 'continental' | 'international'; leagueId?: number; teams: number; nation?: string }
export interface Standing { team: number; w: number; d: number; l: number; gf: number; ga: number; points: number }

/** Names for competitions that aren't a single domestic league (ids are the game's own, stable across careers). */
const COMP_NAMES: Record<number, [string, Competition['kind']]> = {
  135: ['UEFA Champions League', 'continental'], 234: ['UEFA Europa League', 'continental'], 313: ['UEFA Conference League', 'continental'],
  132: ['UEFA Super Cup', 'continental'], 387: ["UEFA Women's Champions League", 'continental'],
  1: ['FIFA World Cup', 'international'], 85: ['UEFA Euro', 'international'],
  511: ['FA Cup', 'cup'], 627: ['Carabao Cup', 'cup'], 746: ['EFL Trophy', 'cup'], 508: ['Community Shield', 'cup'],
  298: ['Copa del Rey', 'cup'], 290: ['Supercopa de España', 'cup'], 950: ['DFB-Pokal', 'cup'], 945: ['DFL-Supercup', 'cup'], 40: ['Coppa Italia', 'cup'], 35: ['Supercoppa Italiana', 'cup'],
  864: ['Coupe de France', 'cup'], 861: ['Trophée des Champions', 'cup'], 112: ['KNVB Beker', 'cup'], 453: ['Belgian Cup', 'cup'], 463: ['Turkish Cup', 'cup'],
}

function mecf(u: Unpacked) { const s = u.sections.get('mecf'); return s ? { d: new Uint8Array(u.data), dv: new DataView(u.data), s } : null }

/** Locate the counted block of 64-byte player-stat records. */
function findStatsBlock(d: Uint8Array, dv: DataView, [from, to]: [number, number]) {
  for (let p = from + 7; p < to - 64; p++) {
    if (d[p - 7] !== 1 || d[p - 6] !== 1 || d[p - 5] !== 1 || d[p] !== 1) continue
    const n = dv.getUint32(p - 4, true); if (n < 500 || n > 400000 || p + n * 64 > to) continue
    if (d[p + 64] === 1 && d[p + 128] === 1 && d[p + (n - 1) * 64] === 1 && d[p + (n >> 1) * 64] === 1) return { start: p, n }
  }
  return null
}

export function readSeasonStats(u: Unpacked): Map<number, CompStat[]> {
  const out = new Map<number, CompStat[]>(), m = mecf(u); if (!m) return out
  const { d, dv, s } = m, blk = findStatsBlock(d, dv, s); if (!blk) return out
  const rd = (p: number, b: number, w: number) => { let v = 0; for (let k = 0; k < w; k++) { const x = b + k; v += ((d[p + (x >> 3)] >> (x & 7)) & 1) * 2 ** k } return v }
  for (let r = 0; r < blk.n; r++) {
    const p = blk.start + r * 64, comp = rd(p, 45, 10), team = rd(p, 8, 18) - 1, pid = rd(p, 26, 19) - 1
    if (!comp || team < 0 || pid <= 0) continue
    const apps = rd(p, 117, 7), rated = rd(p, 124, 7), rsum = dv.getUint16(p + 9, true)
    const st: CompStat = { comp, team, apps, goals: d[p + 12], assists: rd(p, 131, 7), cs: rd(p, 162, 6), yellows: rd(p, 105, 6), reds: rd(p, 111, 3), avg: rated ? Math.floor(rsum / rated) / 10 : null, rating: rated ? rsum / rated / 10 : null, rated, rsum }
    ;(out.get(pid) ?? out.set(pid, []).get(pid)!).push(st)
  }
  return out
}

/** Name every competition seen in the stats: a domestic league if its clubs are exactly one league, else from the table above. */
export function nameCompetitions(stats: Map<number, CompStat[]>, t: Record<string, Row[]>, info?: Map<number, CompInfo>): Map<number, Competition> {
  const teamsBy = new Map<number, Set<number>>()
  for (const list of stats.values()) for (const s of list) (teamsBy.get(s.comp) ?? teamsBy.set(s.comp, new Set()).get(s.comp)!).add(s.team)
  const leagueOf = new Map<number, number>(), leagueSize = new Map<number, number>(), leagueName = new Map<number, string>()
  for (const l of t.leagueteamlinks ?? []) { leagueOf.set(l.teamid as number, l.leagueid as number); leagueSize.set(l.leagueid as number, (leagueSize.get(l.leagueid as number) ?? 0) + 1) }
  for (const l of t.leagues ?? []) leagueName.set(l.leagueid as number, String(l.leaguename ?? ''))
  const out = new Map<number, Competition>()
  for (const [id, teams] of teamsBy) {
    const lgs = new Set([...teams].map(x => leagueOf.get(x))), lg = lgs.size === 1 ? [...lgs][0] : undefined
    const known = COMP_NAMES[id], ci = info?.get(id)
    // With the save's competition structure: a cup is a cup even when its clubs are exactly one league's
    // (Taça de Portugal, ÖFB-Cup with only top-flight clubs tracked).
    if (ci && !isLeagueStructure(ci)) { const [name, kind] = known && !/ cup$| Super Cup$/.test(known[0]) ? known : describeComp(ci); out.set(id, { id, name, kind, teams: teams.size, nation: nationName(ci.nation) || undefined }) }
    else if (known) out.set(id, { id, name: known[0], kind: known[1], teams: teams.size })
    else if (lg != null && leagueSize.get(lg) === teams.size && !/international/i.test(leagueName.get(lg) ?? '')) out.set(id, { id, name: (leagueName.get(lg) ?? `League ${lg}`).replace(/\s*\(\d\)$/, ''), kind: 'league', leagueId: lg, teams: teams.size })
    else {
      // Unknown id: describe it from its clubs (country from their league names, "Super Cup" for two-club finals).
      const names = [...teams].map(x => leagueName.get(leagueOf.get(x) ?? -1) ?? '')
      const intl = names.some(n => /international/i.test(n)), countries = new Set(names.map(n => n.split(' ')[0]).filter(Boolean))
      const country = countries.size === 1 ? [...countries][0] : ''
      const name = intl ? 'International tournament' : country ? `${country} ${teams.size === 2 ? 'Super Cup' : 'cup'}` : 'Club tournament'
      out.set(id, { id, name, kind: intl ? 'international' : country ? 'cup' : 'continental', teams: teams.size })
    }
  }
  return out
}

/** Current league tables: for each league, the run of standings rows that covers exactly its clubs, preferring the one with most games. */
export function readLeagueTables(u: Unpacked, t: Record<string, Row[]>): Map<number, Standing> {
  const out = new Map<number, Standing>(), m = mecf(u); if (!m) return out
  const { d, dv, s } = m
  const leagueOf = new Map<number, number>(), size = new Map<number, number>()
  for (const l of t.leagueteamlinks ?? []) { leagueOf.set(l.teamid as number, l.leagueid as number); size.set(l.leagueid as number, (size.get(l.leagueid as number) ?? 0) + 1) }
  type R = Standing & { row: number; league: number; played: number }
  const rows: R[] = []
  for (let p = s[0]; p < s[1] - 24; p++) {
    if (d[p] !== 0xff || d[p + 1] !== 1) continue
    const team = dv.getUint32(p + 6, true), league = leagueOf.get(team); if (league == null) continue
    const x = d.subarray(p + 11, p + 21), pts = d[p + 21]
    if (pts !== 3 * (x[0] + x[5]) + x[1] + x[6]) continue
    rows.push({ team, row: dv.getUint16(p + 2, true), league, w: x[0] + x[5], d: x[1] + x[6], l: x[2] + x[7], gf: x[3] + x[8], ga: x[4] + x[9], points: pts, played: x[0] + x[1] + x[2] + x[5] + x[6] + x[7] })
  }
  const best = new Map<number, { rows: R[]; games: number }>()
  for (let i = 0; i < rows.length;) {
    let j = i + 1; while (j < rows.length && rows[j].league === rows[i].league && rows[j].row === rows[j - 1].row + 1) j++
    const run = rows.slice(i, j), lg = rows[i].league
    if (run.length === size.get(lg) && new Set(run.map(r => r.team)).size === run.length) {
      const games = run.reduce((a, r) => a + r.played, 0), cur = best.get(lg)
      if (!cur || games > cur.games) best.set(lg, { rows: run, games })
    }
    i = j
  }
  for (const { rows: run, games } of best.values()) if (games > 0) for (const r of run) out.set(r.team, { team: r.team, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga, points: r.points })
  return out
}

/**
 * Cup and continental finals. The finalists are the two clubs with the most games in the competition; the
 * final is the last pair of consecutive standings rows holding exactly those two with a game played.
 * Draws decided on penalties can't be told apart, so those finals are left out.
 */
export function readFinals(u: Unpacked, stats: Map<number, CompStat[]>, comps: Map<number, Competition>, validTeam: (id: number) => boolean, today?: Date): { comp: number; winner: number; runnerUp: number; score: string }[] {
  const m = mecf(u); if (!m) return []
  const { d, dv, s } = m
  type R = { row: number; team: number; pts: number; gf: number; ga: number; p: number }
  const rows: R[] = []
  for (let p = s[0]; p < s[1] - 24; p++) {
    if (d[p] !== 0xff || d[p + 1] !== 1) continue
    const team = dv.getUint32(p + 6, true); if (!validTeam(team)) continue
    const x = d.subarray(p + 11, p + 21), pts = d[p + 21]; if (pts !== 3 * (x[0] + x[5]) + x[1] + x[6]) continue
    rows.push({ row: dv.getUint16(p + 2, true), team, pts, gf: x[3] + x[8], ga: x[4] + x[9], p: x[0] + x[1] + x[2] + x[5] + x[6] + x[7] })
  }
  const teamGames = new Map<number, Map<number, number>>()
  for (const list of stats.values()) for (const st of list) { const m2 = teamGames.get(st.comp) ?? teamGames.set(st.comp, new Map()).get(st.comp)!; m2.set(st.team, Math.max(m2.get(st.team) ?? 0, st.apps)) }
  const out: { comp: number; winner: number; runnerUp: number; score: string }[] = []
  for (const [comp, games] of teamGames) {
    if (comps.get(comp)?.kind === 'league') continue
    const ranked = [...games].sort((a, b) => b[1] - a[1]); if (ranked.length < 2) continue
    // Only a played final counts. Without a date per match, decide from who has played most:
    // the two finalists alone at the top (super cups, most domestic cups), a finished World Cup/Euro
    // (finalists and third-place sides level), or a continental cup once the season has reached its end.
    const kind = comps.get(comp)?.kind, mo = today ? today.getUTCMonth() + (today.getUTCDate() >= 15 ? 0.5 : 0) : 12
    const decisive = ranked.length === 2 || ranked[1][1] > (ranked[2]?.[1] ?? -1)
    const top = ranked.filter(r => r[1] === ranked[0][1]).length
    const intlDone = kind === 'international' && ranked[0][1] >= 7 && top <= 4
    const lateSeason = kind === 'continental' && mo >= 4.5 && mo < 7
    if (!decisive && !intlDone && !lateSeason) continue
    const cands = (decisive ? ranked.slice(0, 2) : ranked.filter(r => r[1] >= ranked[1][1]).slice(0, 4)).map(r => r[0])
    let found: [R, R] | null = null
    for (let i = 0; i + 1 < rows.length; i++) { const a = rows[i], b = rows[i + 1]
      // a final is one match (or two legs): cumulative group/league-phase rows have more games
      if (b.row !== a.row + 1 || a.team === b.team || !cands.includes(a.team) || !cands.includes(b.team) || !a.p || !b.p || a.p !== b.p || a.p > 2) continue
      if (!(a.team === ranked[0][0] || b.team === ranked[0][0])) continue
      found = [a, b] }
    if (!found) continue
    const [a, b] = found, win = a.pts !== b.pts ? (a.pts > b.pts ? a : b) : a.gf !== b.gf ? (a.gf > b.gf ? a : b) : null
    if (!win) continue
    const lose = win === a ? b : a
    out.push({ comp, winner: win.team, runnerUp: lose.team, score: `${win.gf}–${win.ga}` })
  }
  return out
}
