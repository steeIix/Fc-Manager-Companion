// FC 27 competition structure, read from the "mecf" section.
//
// The section holds the game's competition objects (the same model as FIFA's compobj.txt), one 49-byte
// record each: "ff 01 <u16 row> <u16 id> <u8 level> <u16 parent> <7-byte short name> <32-byte long name> ?".
// Levels: 0 world, 1 confederation ("UEFA European FA"), 2 nation ("ENGL"), 3 competition ("C201"),
// 4 stage ("FCE_Round_of_16"), 5 group. A competition's id, truncated to 10 bits, is the competition id
// used by the player-stat records (Serie A is object 1118 → 94).
//
// Standings rows (23 bytes) belong to groups: "ff 01 <u16 row> <u16 group> <u32 team> <u8 slot> hw hd hl hgf hga
// aw ad al agf aga <u8 pts> ?". In a league or league phase pts are points; in a knockout tie pts is 3 for the
// side that went through (a shoot-out counts), so it tells the winner of a drawn tie. Team 0xffffffff = not yet known.
import type { Unpacked } from './parser'

export interface CompObj { id: number; level: number; parent: number; short: string; long: string }
/** One club in a group: home and away W/D/L/GF/GA and points (or the "went through" flag in a tie). team -1 = to be decided. */
export interface GRow { team: number; hw: number; hd: number; hl: number; hgf: number; hga: number; aw: number; ad: number; al: number; agf: number; aga: number; pts: number }
export interface CupGroup { name: string; rows: GRow[] }
export interface CupStage { name: string; kind: 'table' | 'knockout'; groups: CupGroup[] }
/** A cup, continental or international competition as it stands: its stages with tables and ties. */
export interface Cup { comp: number; stages: CupStage[] }
export interface CompInfo { id: number; level3: number; trophy: string; nation?: string; parentLevel: number; stages: string[] }

const NATIONS: Record<string, string> = {
  AUST: 'Austria', BELG: 'Belgium', DENM: 'Denmark', ENGL: 'England', FRAN: 'France', GERM: 'Germany', IREL: 'Rep. Ireland', ITAL: 'Italy',
  NETH: 'Holland', NORW: 'Norway', POLA: 'Poland', PORT: 'Portugal', ROMA: 'Romania', SCOT: 'Scotland', SPAN: 'Spain', SWED: 'Sweden',
  SWIT: 'Switzerland', TURK: 'Turkey', MEXI: 'Mexico', UNIT: 'USA', ASTR: 'Australia', CHNA: 'China', INDI: 'India', KORE: 'Korea',
  SARB: 'Saudi Arabia', ARGE: 'Argentina', BRAZ: 'Brazil', CZEC: 'Czechia', CROA: 'Croatia', GREE: 'Greece', JAPA: 'Japan', UKRA: 'Ukraine',
}
export const nationName = (code?: string) => code ? NATIONS[code] ?? code[0] + code.slice(1).toLowerCase() : ''

function locate(u: Unpacked) {
  const s = u.sections.get('mecf'); if (!s) return null
  const d = new Uint8Array(u.data), dv = new DataView(u.data)
  // The table opens with the World Cup: id 1, level 3, parent 0, short name "C…".
  for (let p = s[0]; p < s[1] - 49; p++)
    if (d[p] === 0xff && d[p + 1] === 1 && d[p + 2] === 1 && d[p + 3] === 0 && d[p + 4] === 1 && d[p + 5] === 0 && d[p + 6] === 3 && d[p + 9] === 0x43) return { d, dv, s, objStart: p }
  return null
}
const text = (d: Uint8Array, a: number, n: number) => { let o = ''; for (let i = 0; i < n && d[a + i]; i++) o += String.fromCharCode(d[a + i]); return o }

export function readCompObjects(u: Unpacked): CompObj[] {
  const m = locate(u); if (!m) return []
  const { d, dv, s } = m, out: CompObj[] = []
  for (let p = m.objStart; p < s[1] - 49 && d[p] === 0xff && d[p + 1] === 1; p += 49)
    out.push({ id: dv.getUint16(p + 4, true), level: d[p + 6], parent: dv.getUint16(p + 7, true), short: text(d, p + 9, 7), long: text(d, p + 16, 32) })
  return out
}

/** Per competition id (10-bit, as in the stats): its nation code, the level of its parent and its stage names. */
export function compInfo(objs: CompObj[]): Map<number, CompInfo> {
  const byId = new Map(objs.map(o => [o.id, o])), out = new Map<number, CompInfo>()
  for (const o of objs) if (o.level === 3) {
    const parent = byId.get(o.parent)
    out.set(o.id & 1023, { id: o.id & 1023, level3: o.id, trophy: o.short, nation: parent?.level === 2 ? parent.short : undefined, parentLevel: parent?.level ?? 0, stages: objs.filter(x => x.parent === o.id).map(x => x.long) })
  }
  return out
}
/** Names by the game's trophy code (the competition object's short name), which doesn't change between careers. */
export const TROPHY_NAMES: Record<string, [string, 'cup' | 'continental' | 'international']> = {
  C223: ['UEFA Champions League', 'continental'], C224: ['UEFA Europa League', 'continental'], C226: ['UEFA Conference League', 'continental'],
  C227: ["UEFA Women's Champions League", 'continental'], C232: ['UEFA Super Cup', 'continental'], C1991: ['FIFA World Cup', 'international'], C980: ['UEFA Euro', 'international'], C981: ['UEFA qualifiers', 'international'],
  C1003: ['Copa Libertadores', 'continental'], C1014: ['Copa Sudamericana', 'continental'], C1015: ['Recopa Sudamericana', 'continental'], C3005: ['AFC Champions League Elite', 'continental'],
  C201: ['FA Cup', 'cup'], C202: ['Carabao Cup', 'cup'], C203: ['EFL Trophy', 'cup'], C228: ['Community Shield', 'cup'], C414: ['Championship play-offs', 'cup'], C360: ['League One play-offs', 'cup'], C361: ['League Two play-offs', 'cup'],
  C233: ['Trophée des Champions', 'cup'], C204: ['Coupe de France', 'cup'], C451: ['Ligue 2 play-offs', 'cup'], C207: ['DFL-Supercup', 'cup'], C206: ['DFB-Pokal', 'cup'],
  C21: ['Bundesliga relegation play-off', 'cup'], C22: ['2. Bundesliga relegation play-off', 'cup'], C365: ['FAI Cup', 'cup'], C211: ['Supercoppa Italiana', 'cup'], C210: ['Coppa Italia', 'cup'], C33: ['Serie B play-offs', 'cup'],
  C314: ['KNVB Beker', 'cup'], C217: ['Norwegian Cup', 'cup'], C366: ['Polish Cup', 'cup'], C218: ['Taça de Portugal', 'cup'], C1004: ['Romanian Cup', 'cup'], C5060: ['Romania European play-offs', 'cup'],
  C219: ['Scottish Cup', 'cup'], C225: ['Supercopa de España', 'cup'], C208: ['Copa del Rey', 'cup'], C354: ['Segunda División play-offs', 'cup'], C220: ['Svenska Cupen', 'cup'], C221: ['Swiss Cup', 'cup'],
  C268: ['Turkish Cup', 'cup'], C212: ['ÖFB-Cup', 'cup'], C81: ['Austria European play-offs', 'cup'], C213: ['Belgian Cup', 'cup'], C215: ['Danish Cup', 'cup'], C216: ['Denmark European play-off', 'cup'],
  C234: ['U.S. Open Cup', 'cup'],
}
/** A name for any non-league competition: the table above, else described from its nation and stages. */
export function describeComp(c: CompInfo): [string, 'cup' | 'continental' | 'international'] {
  const known = TROPHY_NAMES[c.trophy]; if (known) return known
  const country = nationName(c.nation), st = c.stages.join(' ')
  if (c.parentLevel === 2) return [/Promotion_Playoff/.test(st) ? `${country} promotion play-offs` : /European_Playoff/.test(st) ? `${country} European play-offs` : /Friendly/.test(st) ? 'Friendlies' : c.stages.filter(x => !/Setup/.test(x)).length === 1 && /Final/.test(st) ? `${country} Super Cup` : `${country} Cup`, 'cup']
  return [/Friendly/.test(st) ? 'Friendlies' : c.parentLevel === 1 ? 'Continental cup' : 'International tournament', c.parentLevel === 1 ? 'continental' : 'international']
}
export const isLeagueStructure = (c?: CompInfo) => !!c && c.parentLevel === 2 && c.stages.some(s => /League_Stage|Regular_Season|Apertura|Clausura/.test(s))

/** "FCE_Quarter_Finals" → "Quarter-finals". */
export function stageLabel(long: string): string {
  const s = long.replace(/^(FCE|UWCL|NWSL)_/, '').replace(/_/g, ' ').trim()
  const fixed: Record<string, string> = { 'Quarter Finals': 'Quarter-finals', 'Semi Finals': 'Semi-finals', 'League Stage': 'League phase', 'Knockout Playoff': 'Knockout play-offs', 'Playoff Round': 'Play-off round', 'Group Stage': 'Group stage', 'Third Place': 'Third place', 'Qualifying Round': 'Qualifying round' }
  return fixed[s] ?? s
}

/** Standings rows by group id, for the groups asked for. */
export function readGroupRows(u: Unpacked, groups: Set<number>, validTeam: (id: number) => boolean): Map<number, GRow[]> {
  const m = locate(u), out = new Map<number, GRow[]>(); if (!m) return out
  const { d, dv, s } = m
  const ok = (p: number) => {
    if (d[p] !== 0xff || d[p + 1] !== 1) return false
    const team = dv.getUint32(p + 6, true); if (team !== 0xffffffff && !validTeam(team)) return false
    for (let k = 11; k < 21; k++) if (d[p + k] > 120) return false
    return groups.has(dv.getUint16(p + 4, true))
  }
  for (let p = m.objStart; p < s[1] - 23; p++) {
    if (!ok(p) || !(ok(p + 23) || ok(p - 23))) continue   // 23-byte stride tells these from other ff 01 records
    const g = dv.getUint16(p + 4, true), team = dv.getUint32(p + 6, true), x = d.subarray(p + 11, p + 22)
    const r: GRow & { slot: number } = { team: team === 0xffffffff ? -1 : team, slot: d[p + 10], hw: x[0], hd: x[1], hl: x[2], hgf: x[3], hga: x[4], aw: x[5], ad: x[6], al: x[7], agf: x[8], aga: x[9], pts: x[10] }
    const list = out.get(g) ?? out.set(g, []).get(g)!; if (!list.some(y => (y as GRow & { slot: number }).slot === r.slot)) list.push(r)
    p += 22
  }
  for (const list of out.values()) list.sort((a, b) => (a as GRow & { slot: number }).slot - (b as GRow & { slot: number }).slot)
  return out
}

export const played = (r: GRow) => r.hw + r.hd + r.hl + r.aw + r.ad + r.al

/** Every non-league competition with something to show: tables with games played, and knockout ties once drawn. */
export function readCups(u: Unpacked, objs: CompObj[], validTeam: (id: number) => boolean): Cup[] {
  const info = compInfo(objs), groupIds = new Set(objs.filter(o => o.level === 5).map(o => o.id))
  const rows = readGroupRows(u, groupIds, validTeam), out: Cup[] = []
  for (const c of objs) {
    if (c.level !== 3 || isLeagueStructure(info.get(c.id & 1023))) continue
    const stages: CupStage[] = []
    for (const st of objs.filter(o => o.parent === c.id && o.level === 4)) {
      if (/Setup|Pots|Draw/i.test(st.long)) continue
      const groups = objs.filter(o => o.parent === st.id && o.level === 5).map(g => ({ name: g.long.replace(/^FCE_/, '').replace(/_/g, ' '), rows: rows.get(g.id) ?? [] })).filter(g => g.rows.length > 0)
      if (!groups.length) continue
      const knockout = groups.every(g => g.rows.length === 2)
      const anyPlayed = groups.some(g => g.rows.some(r => played(r) > 0)), drawn = groups.some(g => g.rows.some(r => r.team >= 0))
      if (!(anyPlayed || (knockout && drawn))) continue
      // Table stages with nothing played and placeholder rows only are skipped above; empty ties stay as "to be decided".
      stages.push({ name: stageLabel(st.long) || (knockout ? 'Knockout round' : 'Group stage'), kind: knockout ? 'knockout' : 'table', groups })
    }
    if (stages.length) out.push({ comp: c.id & 1023, stages })
  }
  return out
}

/** The tie winner: the side that went through (pts flag), else more goals over both legs. null while unplayed or level. */
export function tieWinner(g: CupGroup): number | null {
  const [a, b] = g.rows; if (!a || !b || a.team < 0 || b.team < 0 || !played(a)) return null
  if (a.pts !== b.pts) return a.pts > b.pts ? 0 : 1
  const ga = a.hgf + a.agf, gb = b.hgf + b.agf
  return ga === gb ? null : ga > gb ? 0 : 1
}

/** Finals: the tie of the last stage named "…Final" (not semi/quarter) in each competition. */
export function finalsOf(cups: Cup[]): { comp: number; winner: number; runnerUp: number; score: string }[] {
  const out: { comp: number; winner: number; runnerUp: number; score: string }[] = []
  for (const c of cups) {
    const st = [...c.stages].reverse().find(s => s.kind === 'knockout' && /(^|\s)Final(s)?$/i.test(s.name) && !/Semi|Quarter|Third/i.test(s.name))
    const g = st?.groups.length === 1 ? st.groups[0] : undefined; if (!g) continue
    const w = tieWinner(g); if (w == null) continue
    const W = g.rows[w], L = g.rows[1 - w]
    out.push({ comp: c.comp, winner: W.team, runnerUp: L.team, score: `${W.hgf + W.agf}–${L.hgf + L.agf}` })
  }
  return out
}

/** Compact form for stored seasons: 12 numbers per row. */
export const packCups = (cups: Cup[]) => cups.map(c => ({ comp: c.comp, stages: c.stages.map(s => ({ name: s.name, kind: s.kind, groups: s.groups.map(g => ({ name: g.name, rows: g.rows.flatMap(r => [r.team, r.hw, r.hd, r.hl, r.hgf, r.hga, r.aw, r.ad, r.al, r.agf, r.aga, r.pts]) })) })) }))
export type PackedCup = ReturnType<typeof packCups>[number]
export const unpackCups = (p: PackedCup[] = []): Cup[] => p.map(c => ({ comp: c.comp, stages: c.stages.map(s => ({ name: s.name, kind: s.kind, groups: s.groups.map(g => {
  const rows: GRow[] = []; for (let i = 0; i + 11 < g.rows.length; i += 12) { const [team, hw, hd, hl, hgf, hga, aw, ad, al, agf, aga, pts] = g.rows.slice(i, i + 12); rows.push({ team, hw, hd, hl, hgf, hga, aw, ad, al, agf, aga, pts }) }
  return { name: g.name, rows } }) })) }))

/**
 * Games played so far in each league's live table (its League_Stage group). For calendar-year leagues the
 * standings reader shows last year's complete table; this tells whether the current year has started.
 */
export function readLeagueLive(u: Unpacked, objs: CompObj[], validTeam: (id: number) => boolean, leagueOf: Map<number, number>): Map<number, number> {
  const stageIds = new Set(objs.filter(o => o.level === 4 && /League_Stage|Regular_Season/.test(o.long)).map(o => o.id))
  const groups = new Set(objs.filter(o => o.level === 5 && stageIds.has(o.parent)).map(o => o.id))
  const out = new Map<number, number>()
  for (const rows of readGroupRows(u, groups, validTeam).values()) {
    const counts = new Map<number, number>(); for (const r of rows) { const l = leagueOf.get(r.team); if (l != null) counts.set(l, (counts.get(l) ?? 0) + 1) }
    const [lg] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? []; if (lg == null) continue
    // Calendar-year leagues hold two tables (last year's complete one and this year's): the live one has fewer games.
    const p = Math.max(0, ...rows.map(played)); out.set(lg, Math.min(out.get(lg) ?? Infinity, p))
  }
  return out
}

/**
 * League tables straight from the competition structure: each League_Stage group whose clubs are one league's,
 * keeping the group with the most games played per league (for calendar-year leagues, last year's full table).
 */
export function readStructureTables(u: Unpacked, objs: CompObj[], validTeam: (id: number) => boolean, leagueOf: Map<number, number>, size: Map<number, number>) {
  const stageIds = new Set(objs.filter(o => o.level === 4 && /League_Stage|Regular_Season/.test(o.long)).map(o => o.id))
  const groups = new Set(objs.filter(o => o.level === 5 && stageIds.has(o.parent)).map(o => o.id))
  const best = new Map<number, { rows: GRow[]; games: number }>()
  for (const rows of readGroupRows(u, groups, validTeam).values()) {
    const real = rows.filter(r => r.team >= 0); if (!real.length) continue
    const counts = new Map<number, number>(); for (const r of real) { const l = leagueOf.get(r.team); if (l != null) counts.set(l, (counts.get(l) ?? 0) + 1) }
    const [lg, n] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? []; if (lg == null) continue
    if (n !== real.length || real.length !== size.get(lg) || new Set(real.map(r => r.team)).size !== real.length) continue
    const games = real.reduce((t, r) => t + played(r), 0), cur = best.get(lg)
    if (games > 0 && (!cur || games > cur.games)) best.set(lg, { rows: real, games })
  }
  const out = new Map<number, { team: number; w: number; d: number; l: number; gf: number; ga: number; points: number }>()
  for (const { rows } of best.values()) for (const r of rows) out.set(r.team, { team: r.team, w: r.hw + r.aw, d: r.hd + r.ad, l: r.hl + r.al, gf: r.hgf + r.agf, ga: r.hga + r.aga, points: r.pts })
  return { out, leagues: new Set(best.keys()) }
}
