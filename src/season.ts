// Seasons: one record per season per game (stats, tables, finals, managers), and the awards built from it.
import type { World } from './model'
import type { Competition } from './fc27stats'
import { seasonLabel } from './model'

export interface Final { comp: number; winner: number; runnerUp: number; score: string }
/** What a season keeps. stats is flat, 11 numbers per row: player, team, comp, apps, goals, assists, cs, yellows, reds, rating sum ×10, rated matches. */
export interface SeasonRec {
  key: string; asOf: number; comps: Competition[]; stats: number[]
  tables: { league: number; name: string; rows: number[] }[]   // rows: team, w, d, l, gf, ga, pts (7 per club, in table order)
  finals: Final[]; managers: [number, string][]
}
export interface SRow { pid: number; team: number; comp: number; apps: number; goals: number; assists: number; cs: number; yellows: number; reds: number; rsum: number; rated: number }
export interface TableRow { team: number; pos: number; w: number; d: number; l: number; gf: number; ga: number; pts: number; p: number }
export interface Person { name: string; pos: string; age: number }

/** "2031/32". FC 27 dates the season from the save's day; a June save with club stats already cleared belongs to the next season. */
export function seasonKeyOf(w: World): string {
  if (w.version !== 27) return seasonLabel(w.career.season)
  const d = w.career.asOf, y = d.getUTCFullYear(), m = d.getUTCMonth()
  const clubStats = w.players.some(p => p.seasonStats?.some(s => w.competitions.get(s.comp)?.kind !== 'international'))
  const start = m >= 6 || (m === 5 && !clubStats) ? y : y - 1
  return `${start}/${String(start + 1).slice(2)}`
}

export function recFromWorld(w: World): SeasonRec {
  const stats: number[] = []
  for (const p of w.players) for (const s of p.seasonStats ?? []) stats.push(p.id, s.team, s.comp, s.apps, s.goals, s.assists, s.cs, s.yellows, s.reds, s.rsum, s.rated)
  const tables = w.leagues.filter(l => !l.intl && l.teams.some(t => t.played > 0)).map(l => ({
    league: l.id, name: l.name,
    rows: l.teams.slice().sort((a, b) => (a.tablePos || 99) - (b.tablePos || 99)).flatMap(t => [t.id, t.w, t.d, t.l, t.gf, t.ga, t.points]),
  }))
  return { key: seasonKeyOf(w), asOf: w.career.asOf.getTime(), comps: [...w.competitions.values()], stats, tables, finals: w.finals ?? [], managers: [...(w.managers ?? new Map()).entries()] }
}

export function rowsOf(rec: SeasonRec): SRow[] {
  const out: SRow[] = [], s = rec.stats
  for (let i = 0; i + 10 < s.length; i += 11) out.push({ pid: s[i], team: s[i + 1], comp: s[i + 2], apps: s[i + 3], goals: s[i + 4], assists: s[i + 5], cs: s[i + 6], yellows: s[i + 7], reds: s[i + 8], rsum: s[i + 9], rated: s[i + 10] })
  return out
}
export function tableOf(rec: SeasonRec, league: number): TableRow[] {
  const t = rec.tables.find(x => x.league === league); if (!t) return []
  const out: TableRow[] = []
  for (let i = 0; i + 6 < t.rows.length; i += 7) { const [team, w, d, l, gf, ga, pts] = t.rows.slice(i, i + 7); out.push({ team, pos: out.length + 1, w, d, l, gf, ga, pts, p: w + d + l }) }
  return out
}
export const avgOf = (r: { rated: number; rsum: number }) => r.rated ? r.rsum / r.rated / 10 : 0
export const shownAvg = (r: { rated: number; rsum: number }) => r.rated ? Math.floor(r.rsum / r.rated) / 10 : 0

// ---- Table zones: the usual real-world outcomes for each league position (UEFA's extra European Performance Spots aren't modelled).
export type Zone = 'champion' | 'ucl' | 'uclq' | 'uel' | 'uecl' | 'promo' | 'promoPO' | 'relegPO' | 'releg'
export const ZONE_LABEL: Record<Zone, string> = { champion: 'Champion', ucl: 'Champions League', uclq: 'Champions League qualifying', uel: 'Europa League', uecl: 'Conference League', promo: 'Promotion', promoPO: 'Promotion play-offs', relegPO: 'Relegation play-off', releg: 'Relegation' }
const Z = (spec: [number, number, Zone][]) => spec
const ZONES: [RegExp, [number, number, Zone][]][] = [
  [/England Premier/, Z([[1, 4, 'ucl'], [5, 5, 'uel'], [6, 6, 'uecl'], [-3, -1, 'releg']])],
  [/Spain Primera/, Z([[1, 4, 'ucl'], [5, 5, 'uel'], [6, 6, 'uecl'], [-3, -1, 'releg']])],
  [/Italy Serie A/, Z([[1, 4, 'ucl'], [5, 5, 'uel'], [6, 6, 'uecl'], [-3, -1, 'releg']])],
  [/Germany 1\. Bundesliga/, Z([[1, 4, 'ucl'], [5, 5, 'uel'], [6, 6, 'uecl'], [-3, -3, 'relegPO'], [-2, -1, 'releg']])],
  [/France Ligue 1/, Z([[1, 3, 'ucl'], [4, 4, 'uclq'], [5, 5, 'uel'], [6, 6, 'uecl'], [-3, -3, 'relegPO'], [-2, -1, 'releg']])],
  [/Holland Eredivisie|Portugal Primeira/, Z([[1, 1, 'ucl'], [2, 2, 'uclq'], [3, 3, 'uel'], [4, 4, 'uecl'], [-3, -3, 'relegPO'], [-2, -1, 'releg']])],
  [/Belgium Pro League/, Z([[1, 1, 'ucl'], [2, 2, 'uclq'], [3, 3, 'uel'], [4, 4, 'uecl'], [-2, -1, 'releg']])],
  [/Turkey Süper Lig|Scotland Premiership|Austria Bundesliga|Switzerland Super League|Denmark Superliga|Norway Eliteserien|Sweden Allsvenskan|Poland Ekstraklasa/, Z([[1, 1, 'uclq'], [2, 2, 'uel'], [3, 3, 'uecl'], [-2, -1, 'releg']])],
  [/England Championship|England League One/, Z([[1, 2, 'promo'], [3, 6, 'promoPO'], [-3, -1, 'releg']])],
  [/England League Two/, Z([[1, 3, 'promo'], [4, 7, 'promoPO'], [-2, -1, 'releg']])],
  [/Germany 2\. Bundesliga|Spain Segunda|Italy Serie B|France Ligue 2/, Z([[1, 2, 'promo'], [3, 3, 'promoPO'], [-3, -1, 'releg']])],
]
export function zoneOf(leagueName: string, pos: number, size: number): Zone | null {
  if (pos === 1 && !/Championship|League One|League Two|Segunda|Serie B|Ligue 2|2\. Bundesliga|3\. Liga/.test(leagueName)) return 'champion'
  const z = ZONES.find(([re]) => re.test(leagueName))?.[1]; if (!z) return null
  for (const [a, b, zone] of z) { const from = a < 0 ? size + a + 1 : a, to = b < 0 ? size + b + 1 : b; if (pos >= from && pos <= to) return zone }
  return null
}

// ---- Awards
export interface Ranked { pid: number; team: number; score: number; value: string; detail?: string[] }
export interface TeamRanked { team: number; score: number; value: string; detail: string[]; manager?: string }
export interface LeagueAwards { comp: Competition; leagueId: number; champion?: number; finished: boolean; pots: Ranked[]; boot: Ranked[]; playmaker: Ranked[]; glove: Ranked[]; young: Ranked[] }
export interface SeasonAwards { leagues: LeagueAwards[]; ballon: Ranked[]; kopa: Ranked[]; yashin: Ranked[]; muller: Ranked[]; cruyff: TeamRanked[]; club: TeamRanked[]; uclWinner?: number }

/** Kiarika Career Mode Overhaul (FC 27 v1.2) Ballon d'Or bonuses. */
export const KIARIKA = { ucl: 35, league: 30, top1: 45, top2: 28, ast1: 40, ast2: 25 }

/** How much a league's results weigh for Club and Coach of the Year (1 = the big five). */
export function leagueWeight(name: string): number {
  const tier = Number(name.match(/\((\d)\)$/)?.[1] ?? 1)
  const big5 = /England|Spain|Italy|Germany|France/.test(name)
  if (tier === 1) return big5 ? 1 : /Holland|Portugal/.test(name) ? 0.7 : /Belgium|Turkey|Scotland|Saudi|Brazil|Argentina|Mexico|USA|MLS/.test(name) ? 0.55 : 0.4
  return tier === 2 && big5 ? 0.35 : 0.2
}

export function computeAwards(rec: SeasonRec, people: Map<number, Person>): SeasonAwards {
  const rows = rowsOf(rec), comps = new Map(rec.comps.map(c => [c.id, c]))
  const isGK = (pid: number) => people.get(pid)?.pos === 'GK'
  const age = (pid: number) => people.get(pid)?.age ?? 99
  const finalOf = (pred: (c: Competition) => boolean) => rec.finals.filter(f => { const c = comps.get(f.comp); return c && pred(c) })
  const ucl = finalOf(c => c.name === 'UEFA Champions League')[0]?.winner
  const cupWins = new Map<number, string[]>()
  for (const f of rec.finals) { const c = comps.get(f.comp); if (c && c.kind !== 'international') (cupWins.get(f.winner) ?? cupWins.set(f.winner, []).get(f.winner)!).push(c.name) }

  // Per-league races
  const leagues: LeagueAwards[] = []
  const champions = new Map<number, number>(), leagueTop = new Map<number, { goals: number[]; assists: number[] }>()
  for (const comp of rec.comps.filter(c => c.kind === 'league' && c.leagueId != null)) {
    const lr = rows.filter(r => r.comp === comp.id), table = tableOf(rec, comp.leagueId!)
    const games = table.length ? Math.max(...table.map(t => t.p)) : Math.max(0, ...lr.map(r => r.apps))
    const finished = table.length > 0 && table.every(t => t.p === (table.length - 1) * 2)
    const minApps = Math.max(3, Math.round(games * 0.5))
    const champ = table[0]?.team; if (champ != null && finished) champions.set(comp.leagueId!, champ)
    const mk = (r: SRow, score: number, value: string): Ranked => ({ pid: r.pid, team: r.team, score, value })
    const top = <T extends SRow>(xs: T[], f: (r: T) => number, v: (r: T) => string, n = 10) => xs.map(r => mk(r, f(r), v(r))).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, n)
    const boot = top(lr, r => r.goals * 1000 - r.apps, r => `${r.goals}`)
    const playmaker = top(lr, r => r.assists * 1000 - r.apps, r => `${r.assists}`)
    leagueTop.set(comp.id, { goals: [...new Set(lr.map(r => r.goals))].sort((a, b) => b - a).slice(0, 2), assists: [...new Set(lr.map(r => r.assists))].sort((a, b) => b - a).slice(0, 2) })
    leagues.push({
      comp, leagueId: comp.leagueId!, champion: champ, finished,
      pots: top(lr.filter(r => r.apps >= minApps), r => avgOf(r), r => shownAvg(r).toFixed(2)),
      boot, playmaker,
      glove: top(lr.filter(r => isGK(r.pid)), r => r.cs * 1000 - r.apps, r => `${r.cs}`),
      young: top(lr.filter(r => r.apps >= minApps && age(r.pid) < 21), r => avgOf(r), r => shownAvg(r).toFixed(2)),
    })
  }

  // Player totals across all competitions (club + national team)
  const tot = new Map<number, { team: number; apps: number; goals: number; assists: number; cs: number; rsum: number; rated: number; club: SRow[] }>()
  for (const r of rows) { const t = tot.get(r.pid) ?? tot.set(r.pid, { team: r.team, apps: 0, goals: 0, assists: 0, cs: 0, rsum: 0, rated: 0, club: [] }).get(r.pid)!
    t.apps += r.apps; t.goals += r.goals; t.assists += r.assists; t.cs += r.cs; t.rsum += r.rsum; t.rated += r.rated
    if (comps.get(r.comp)?.kind !== 'international') { t.club.push(r); if (r.apps >= (t.club.find(x => x.team === t.team)?.apps ?? 0)) t.team = r.team } }

  // Ballon d'Or: Kiarika's bonuses + a performance base so the whole field is ranked.
  const ballon: Ranked[] = []
  const byPid = new Map<number, SRow[]>(); for (const r of rows) (byPid.get(r.pid) ?? byPid.set(r.pid, []).get(r.pid)!).push(r)
  const intlFinals = finalOf(c => c.kind === 'international')
  for (const [pid, t] of tot) {
    if (t.apps < 10) continue
    const detail: string[] = []; let k = 0
    for (const r of t.club) { const c = comps.get(r.comp); if (!c) continue
      if (c.kind === 'league' && champions.get(c.leagueId!) === r.team && r.apps >= 10) { k += KIARIKA.league; detail.push(`${c.name} champion +${KIARIKA.league}`) }
      if (c.name === 'UEFA Champions League' && ucl === r.team && r.apps >= 3) { k += KIARIKA.ucl; detail.push(`Champions League winner +${KIARIKA.ucl}`) }
      const lt = leagueTop.get(r.comp)
      if (lt && c.kind === 'league') {
        if (r.goals > 0 && r.goals === lt.goals[0]) { k += KIARIKA.top1; detail.push(`${c.name} top scorer +${KIARIKA.top1}`) } else if (r.goals > 0 && r.goals === lt.goals[1]) { k += KIARIKA.top2; detail.push(`${c.name} 2nd top scorer +${KIARIKA.top2}`) }
        if (r.assists > 0 && r.assists === lt.assists[0]) { k += KIARIKA.ast1; detail.push(`${c.name} top assists +${KIARIKA.ast1}`) } else if (r.assists > 0 && r.assists === lt.assists[1]) { k += KIARIKA.ast2; detail.push(`${c.name} 2nd assists +${KIARIKA.ast2}`) }
      } }
    const avg = t.rated ? t.rsum / t.rated / 10 : 6.5
    const perf = 2 * t.goals + 1.5 * t.assists + 20 * (avg - 6.8) + (isGK(pid) ? 1.5 * t.cs : 0)
    const intlWin = intlFinals.filter(f => (byPid.get(pid) ?? []).some(r => r.comp === f.comp && r.team === f.winner && r.apps >= 2))
    let bonus = 0; for (const f of intlWin) { bonus += 25; detail.push(`${comps.get(f.comp)?.name} winner +25`) }
    detail.unshift(`Performance ${perf.toFixed(0)} (${t.goals} G, ${t.assists} A, ${avg.toFixed(2)} avg${isGK(pid) ? `, ${t.cs} CS` : ''})`)
    ballon.push({ pid, team: t.team, score: Math.round((k + perf + bonus) * 10) / 10, value: `${Math.round(k + perf + bonus)}`, detail })
  }
  ballon.sort((a, b) => b.score - a.score)
  const kopa = ballon.filter(b => age(b.pid) < 21).slice(0, 10)
  const yashin = [...tot].filter(([pid, t]) => isGK(pid) && t.apps >= 10).map(([pid, t]) => {
    const avg = t.rated ? t.rsum / t.rated / 10 : 6.5, titles = ballon.find(b => b.pid === pid)?.detail?.filter(d => /champion|winner/.test(d)).length ?? 0
    return { pid, team: t.team, score: 3 * t.cs + 25 * (avg - 6.5) + 15 * titles, value: `${t.cs} CS · ${(Math.floor(avg * 10) / 10).toFixed(2)}` } }).sort((a, b) => b.score - a.score).slice(0, 10)
  const muller = [...tot].map(([pid, t]) => ({ pid, team: t.team, score: t.goals * 1000 - t.apps, value: `${t.goals}` })).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 10)

  // Club of the Year and Coach of the Year (Johan Cruyff Trophy)
  const managers = new Map(rec.managers)
  const teamScores: TeamRanked[] = []
  const teamsInTables = rec.tables.flatMap(t => tableOf(rec, t.league).map(r => ({ league: t.league, name: t.name, size: t.rows.length / 7, ...r })))
  for (const r of teamsInTables) {
    if (r.p === 0) continue
    const detail: string[] = []; let s = 0
    const done = r.p === (r.size - 1) * 2, wt = leagueWeight(r.name)
    // League form counts by the league's strength: a title in Norway is not a title in Spain.
    if (done && r.pos === 1) { s += 40 * wt; detail.push(`${r.name.replace(/\s*\(\d\)$/, '')} champions`) }
    const ppg = (3 * r.w + r.d) / r.p; s += ppg * 15 * wt
    for (const c of cupWins.get(r.team) ?? []) { const v = c === 'UEFA Champions League' ? 40 : /Europa League/.test(c) ? 20 : /Conference/.test(c) ? 12 : /Super Cup|Supercup|Shield|Supercoppa|Trophée/.test(c) ? 4 : 12 * wt; s += v; detail.push(`${c} winners`) }
    teamScores.push({ team: r.team, score: s, value: `${(3 * r.w + r.d)} pts · ${r.pos}${['th', 'st', 'nd', 'rd'][r.pos % 10 > 3 || [11, 12, 13].includes(r.pos % 100) ? 0 : r.pos % 10]}`, detail, manager: managers.get(r.team) })
  }
  const club = teamScores.slice().sort((a, b) => b.score - a.score).slice(0, 10)
  // Coach of the Year: the same achievements, plus how dominant the side was (goal difference per game).
  const cruyff = teamScores.filter(t => t.manager).map(t => { const r = teamsInTables.find(x => x.team === t.team)!; return { ...t, score: t.score + (r.gf - r.ga) / Math.max(1, r.p) * 6 * leagueWeight(r.name) } }).sort((a, b) => b.score - a.score).slice(0, 10)
  return { leagues, ballon: ballon.slice(0, 30), kopa, yashin, muller, cruyff, club, uclWinner: ucl }
}

/** Edition year of a World Cup / Euro whose stats sit in a save dated `asOf` (they stay until the next edition). */
export function editionOf(name: string, asOf: number): number | null {
  const mod = /World Cup/i.test(name) ? 2 : /\bEuro\b/i.test(name) ? 0 : -1
  if (mod < 0) return null
  const d = new Date(asOf); let y = d.getUTCFullYear(); if (d.getUTCMonth() < 5) y--
  while (((y % 4) + 4) % 4 !== mod) y--
  return y
}
/**
 * National-team stats are not reset each season: a save holds the last World Cup and Euro until the
 * next one. Credit each edition to the season that ended that summer (Euro 2028 → 2027/28), taken from
 * the latest save that has it, and drop other national-team competitions (qualifiers run across seasons).
 */
export function creditTournaments<T extends { key: string; rec: SeasonRec }>(entries: T[]): T[] {
  const startOf = (k: string) => { const m = k.match(/^(\d{4})\//); return m ? +m[1] : null }
  type G = { asOf: number; stats: number[]; finals: Final[]; comp: Competition }
  const groups = new Map<string, G>()   // `${edition}:${comp}`
  const club = new Map<T, { stats: number[]; finals: Final[] }>()
  for (const e of entries) {
    const comps = new Map(e.rec.comps.map(c => [c.id, c])), s = e.rec.stats, keep: number[] = [], mine = new Map<string, G>()
    for (let i = 0; i + 10 < s.length; i += 11) {
      const c = comps.get(s[i + 2])
      if (c?.kind !== 'international') { for (let k = 0; k < 11; k++) keep.push(s[i + k]); continue }
      const ed = editionOf(c.name, e.rec.asOf); if (ed == null) continue
      const key = ed + ':' + c.id, g = mine.get(key) ?? mine.set(key, { asOf: e.rec.asOf, stats: [], finals: e.rec.finals.filter(f => f.comp === c.id), comp: c }).get(key)!
      for (let k = 0; k < 11; k++) g.stats.push(s[i + k])
    }
    for (const [key, g] of mine) { const o = groups.get(key); if (!o || o.asOf < g.asOf) groups.set(key, g) }
    club.set(e, { stats: keep, finals: e.rec.finals.filter(f => comps.get(f.comp)?.kind !== 'international') })
  }
  return entries.map(e => {
    const st = startOf(e.key); if (st == null) return e
    const c = club.get(e)!, stats = c.stats.slice(), finals = c.finals.slice(), comps = e.rec.comps.slice()
    for (const [key, g] of groups) if (+key.split(':')[0] === st + 1) { stats.push(...g.stats); finals.push(...g.finals); if (!comps.some(x => x.id === g.comp.id)) comps.push(g.comp) }
    return { ...e, rec: { ...e.rec, stats, finals, comps } }
  })
}
