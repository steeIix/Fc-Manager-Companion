// Countries: each nation's best possible XI (any formation), its bench, the real national team (manager, the squad
// he called up), a strength ranking, and a National Team of the Year from the season's international results.
import type { Player, Team, World } from './model'
import { unpackCups, type Cup } from './fc27comps'
import type { SeasonRec } from './season'

/** Formations as rows from attack to goal, left to right. */
export const FORMATIONS: Record<string, string[][]> = {
  '4-3-3': [['LW', 'ST', 'RW'], ['CM', 'CDM', 'CM'], ['LB', 'CB', 'CB', 'RB'], ['GK']],
  '4-2-3-1': [['ST'], ['LW', 'CAM', 'RW'], ['CDM', 'CDM'], ['LB', 'CB', 'CB', 'RB'], ['GK']],
  '4-4-2': [['ST', 'ST'], ['LM', 'CM', 'CM', 'RM'], ['LB', 'CB', 'CB', 'RB'], ['GK']],
  '4-1-2-1-2': [['ST', 'ST'], ['CAM'], ['CM', 'CM'], ['CDM'], ['LB', 'CB', 'CB', 'RB'], ['GK']],
  '3-5-2': [['ST', 'ST'], ['LM', 'CM', 'CDM', 'CM', 'RM'], ['CB', 'CB', 'CB'], ['GK']],
  '3-4-3': [['LW', 'ST', 'RW'], ['LM', 'CM', 'CM', 'RM'], ['CB', 'CB', 'CB'], ['GK']],
  '4-3-2-1': [['ST'], ['CAM', 'CAM'], ['CM', 'CDM', 'CM'], ['LB', 'CB', 'CB', 'RB'], ['GK']],
}

// Close enough to play there at a small cost (3), or in the same line at a bigger one (8).
const NEAR: Record<string, string[]> = {
  RB: ['RWB'], LB: ['LWB'], RWB: ['RB', 'RM'], LWB: ['LB', 'LM'], RM: ['RW', 'RWB'], LM: ['LW', 'LWB'], RW: ['RM', 'RF'], LW: ['LM', 'LF'],
  CM: ['CDM', 'CAM'], CDM: ['CM'], CAM: ['CM', 'CF'], ST: ['CF'], CF: ['ST', 'CAM'], CB: [],
}
const LINE: Record<string, string> = { GK: 'G', CB: 'D', RB: 'D', LB: 'D', RWB: 'D', LWB: 'D', CDM: 'M', CM: 'M', CAM: 'M', RM: 'M', LM: 'M', RW: 'A', LW: 'A', ST: 'A', CF: 'A', RF: 'A', LF: 'A' }
/** How good he'd be in a slot: his overall in one of his positions, a little less next to it, a lot less elsewhere in the line. */
export function slotValue(p: Player, slot: string): number {
  if (p.positions.includes(slot)) return p.ovr
  if ((NEAR[slot] ?? []).some(s => p.positions.includes(s))) return p.ovr - 3
  if (slot !== 'GK' && p.pos !== 'GK' && LINE[slot] === LINE[p.pos]) return p.ovr - 8
  return -1
}

export interface XISlot { slot: string; row: number; col: number; p: Player; value: number }
export interface BestXI { formation: string; xi: XISlot[]; bench: Player[]; avg: number; benchAvg: number; strength: number }

/** Best XI: every formation tried, players placed greedily on the best player-slot pairs; bench of 12 (two keepers). */
export function bestXI(pool: Player[]): BestXI | null {
  const cands = pool.filter(p => p.pos !== 'GK').sort((a, b) => b.ovr - a.ovr).slice(0, 45).concat(pool.filter(p => p.pos === 'GK').sort((a, b) => b.ovr - a.ovr).slice(0, 4))
  if (cands.filter(p => p.pos === 'GK').length < 1 || cands.length < 11) return null
  let best: BestXI | null = null
  for (const [name, rows] of Object.entries(FORMATIONS)) {
    const slots = rows.flatMap((r, ri) => r.map((s, ci) => ({ slot: s, row: ri, col: ci })))
    const pairs: { si: number; p: Player; v: number }[] = []
    slots.forEach((s, si) => { for (const p of cands) { const v = slotValue(p, s.slot); if (v > 0) pairs.push({ si, p, v }) } })
    pairs.sort((a, b) => b.v - a.v)
    const used = new Set<number>(), filled = new Map<number, { p: Player; v: number }>()
    for (const x of pairs) { if (filled.has(x.si) || used.has(x.p.id)) continue; filled.set(x.si, x); used.add(x.p.id); if (filled.size === slots.length) break }
    if (filled.size < slots.length) continue
    const xi = slots.map((s, si) => ({ ...s, p: filled.get(si)!.p, value: filled.get(si)!.v }))
    const avg = xi.reduce((t, x) => t + x.value, 0) / 11
    // Bench: the next two keepers, then the best of the rest, at most one more striker than he needs.
    const rest = cands.filter(p => !used.has(p.id))
    const bench = rest.filter(p => p.pos === 'GK').slice(0, 2).concat(rest.filter(p => p.pos !== 'GK').slice(0, 10))
    const benchAvg = bench.length ? bench.reduce((t, p) => t + p.ovr, 0) / bench.length : 0
    const strength = Math.round((avg * 0.85 + benchAvg * 0.15) * 10) / 10
    if (!best || strength > best.strength) best = { formation: name, xi, bench, avg: Math.round(avg * 10) / 10, benchAvg: Math.round(benchAvg * 10) / 10, strength }
  }
  return best
}

export interface Nation { nation: string; team?: Team; manager?: string; players: Player[]; called: Player[]; best: BestXI | null; topPlayer?: Player }

/** Every men's nation with enough players for a side, matched to its national team (by who it calls up) where the game has one. */
export function nationsOf(world: World): Nation[] {
  const intl = world.leagues.filter(l => l.intl && !l.women && /^International$/i.test(l.name)).flatMap(l => l.teams).filter(t => !t.gender && !t.isSpecial)
  const byNation = new Map<string, Player[]>()
  for (const p of world.players) { if (p.isSpecial || p.gender || !p.nation || p.teamId == null) continue; const l = byNation.get(p.nation) ?? byNation.set(p.nation, []).get(p.nation)!; l.push(p) }
  // National team → nation: the nationality most of its called-up squad has (Netherlands ↔ Holland, Türkiye ↔ Turkey).
  const teamOf = new Map<string, Team>()
  for (const t of intl) { const sq = world.players.filter(p => p.nationalTeam === t.name), c = new Map<string, number>()
    for (const p of sq) c.set(p.nation, (c.get(p.nation) ?? 0) + 1)
    const n = [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? t.name; teamOf.set(n, t) }
  const out: Nation[] = []
  for (const [nation, players] of byNation) {
    if (players.length < 14) continue
    const team = teamOf.get(nation), best = bestXI(players)
    if (!best) continue
    out.push({ nation, team, manager: team ? world.managers.get(team.id) : undefined, players, called: team ? world.players.filter(p => p.nationalTeam === team.name) : [], best,
      topPlayer: players.slice().sort((a, b) => b.ovr - a.ovr)[0] })
  }
  return out.sort((a, b) => (b.best?.strength ?? 0) - (a.best?.strength ?? 0))
}

export interface NationResult { team: number; games: number; w: number; d: number; l: number; gf: number; ga: number; comps: string[]; deepest?: { comp: string; stage: string; big: number; d: number }; score: number; detail: string[] }

/**
 * National Team of the Year: competitive internationals in a season (friendlies left out). Points per game and goal
 * difference per game, plus how far they went in a World Cup or Euro (and other continental tournaments).
 */
export function nationalTeamOfYear(rec: SeasonRec, cups: Cup[] = unpackCups(rec.cups ?? [])): NationResult[] {
  const comps = new Map(rec.comps.map(c => [c.id, c])), out = new Map<number, NationResult>()
  const stageDepth = (n: string) => /qualif|play.?off.?round/i.test(n) ? 0 : /semi/i.test(n) ? 4 : /quarter/i.test(n) ? 3 : /16/.test(n) ? 2 : /knockout|play.?off/i.test(n) ? 1 : /final/i.test(n) ? 5 : 0
  const STAGE = ['group stage', 'knockout round', 'last 16', 'quarter-finals', 'semi-finals', 'final', 'winners']
  for (const cup of cups) {
    const c = comps.get(cup.comp); if (!c || c.kind !== 'international' || /Friendl/i.test(c.name)) continue
    const big = /World Cup/i.test(c.name) ? 2 : /\bEuro\b|Copa Am|Nations Cup|Asian Cup|Gold Cup/i.test(c.name) ? 1.5 : 0
    for (const st of cup.stages) { const d = stageDepth(st.name)
      for (const g of st.groups) for (const r of g.rows) { if (r.team < 0 || r.team === 0xffffffff) continue
        const x = out.get(r.team) ?? out.set(r.team, { team: r.team, games: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, comps: [], score: 0, detail: [] }).get(r.team)!
        const w = r.hw + r.aw, dr = r.hd + r.ad, l = r.hl + r.al
        x.w += w; x.d += dr; x.l += l; x.games += w + dr + l; x.gf += r.hgf + r.agf; x.ga += r.hga + r.aga
        if (!x.comps.includes(c.name)) x.comps.push(c.name)
        if (big && (!x.deepest || big * 10 + d > x.deepest.big * 10 + x.deepest.d)) x.deepest = { comp: c.name, stage: STAGE[d], big, d } } }
    for (const f of rec.finals.filter(f => f.comp === cup.comp)) for (const [t, d] of [[f.winner, 6], [f.runnerUp, 5]] as const) { const x = out.get(t); if (x && big) x.deepest = { comp: c.name, stage: STAGE[d], big, d } }
  }
  for (const x of out.values()) {
    if (x.games < 3) { x.score = -1; continue }
    const ppg = (3 * x.w + x.d) / x.games, gdpg = (x.gf - x.ga) / x.games
    let tour = 0
    if (x.deepest) tour = [0, 3, 8, 14, 22, 32, 45][x.deepest.d] * x.deepest.big / 2
    x.score = Math.round((ppg * 15 + gdpg * 6 + tour + Math.min(x.games, 12) * 0.5) * 10) / 10
    x.detail = [`${x.w}-${x.d}-${x.l} in ${x.games} competitive games (${ppg.toFixed(2)} pts/game), goals ${x.gf}–${x.ga}`]
    if (x.deepest) x.detail.push(`${x.deepest.comp}: ${x.deepest.stage}`)
  }
  return [...out.values()].filter(x => x.score >= 0).sort((a, b) => b.score - a.score)
}
