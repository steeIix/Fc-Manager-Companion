// Seasons: one record per season per game (stats, tables, finals, managers), and the awards built from it.
import type { World } from './model'
import { packCups, type PackedCup } from './fc27comps'
import type { Competition } from './fc27stats'
import { seasonLabel, POS } from './model'

export interface Final { comp: number; winner: number; runnerUp: number; score: string }
/** What a season keeps. stats is flat, 11 numbers per row: player, team, comp, apps, goals, assists, cs, yellows, reds, rating sum ×10, rated matches. */
export interface SeasonRec {
  key: string; asOf: number; comps: Competition[]; stats: number[]
  tables: { league: number; name: string; rows: number[]; live?: number }[]   // rows: team, w, d, l, gf, ga, pts (7 per club, in table order)
  /** Club → manager at the save's date, with the day he took over (ms) when the save has it. */
  finals: Final[]; managers: [number, string, number?][]
  /** Managers seen earlier in the season in saves that this one replaced (mid-season changes). */
  pastManagers?: [number, string, number?][]
  /** Cups and European competitions: stages, tables and ties (FC 27 saves from v39 on). */
  cups?: PackedCup[]
  /** Each club's saved team sheet at the save's date: [team, then the 11 position codes of its starting XI], flattened. */
  sheets?: number[]
}
export interface SRow { pid: number; team: number; comp: number; apps: number; goals: number; assists: number; cs: number; yellows: number; reds: number; rsum: number; rated: number }
export interface TableRow { team: number; pos: number; w: number; d: number; l: number; gf: number; ga: number; pts: number; p: number }
export interface Person { name: string; pos: string; age: number; ovr?: number; team?: number }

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
    league: l.id, name: l.name, live: w.leagueLive?.get(l.id),
    rows: l.teams.slice().sort((a, b) => (a.tablePos || 99) - (b.tablePos || 99)).flatMap(t => [t.id, t.w, t.d, t.l, t.gf, t.ga, t.points]),
  }))
  // Team sheets (the formation each club lines up in), for clubs with player stats.
  const statTeams = new Set<number>(); for (let i = 1; i < stats.length; i += 11) statTeams.add(stats[i])
  const sheets: number[] = []
  for (const t of w.teams) if (statTeams.has(t.id)) {
    const codes = t.players.map(p => POS.indexOf(p.squadPos)).filter(c => c >= 0 && c < 28)
    if (codes.length === 11) sheets.push(t.id, ...codes.sort((a, b) => a - b))
  }
  return { key: seasonKeyOf(w), asOf: w.career.asOf.getTime(), comps: [...w.competitions.values()], stats, tables, sheets, finals: w.finals ?? [], managers: [...(w.managers ?? new Map()).entries()].map(([t, n]) => [t, n, w.managerSince?.get(t)] as [number, string, number?]), cups: packCups(w.cups ?? []) }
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
export interface Ranked { pid: number; team: number; score: number; value: string; detail?: string[]; /** set by you and locked in (Ballon d'Or) */ locked?: boolean }
export interface TeamRanked { team: number; score: number; value: string; detail: string[]; manager?: string }
export interface LeagueAwards { comp: Competition; leagueId: number; champion?: number; finished: boolean; pots: Ranked[]; boot: Ranked[]; playmaker: Ranked[]; glove: Ranked[]; young: Ranked[] }
/** Award races for a European competition (and the other continental cups with player stats). */
export interface CupAwards { comp: Competition; final?: Final; best: Ranked[]; boot: Ranked[]; playmaker: Ranked[]; glove: Ranked[]; young: Ranked[] }
export interface SeasonAwards { europe: CupAwards[]; leagues: LeagueAwards[]; ballon: Ranked[]; kopa: Ranked[]; yashin: Ranked[]; muller: Ranked[]; cruyff: TeamRanked[]; club: TeamRanked[]; uclWinner?: number; /** the podium was set and locked in by you */ ballonLocked?: boolean }

/** Kiarika Career Mode Overhaul (FC 27 v1.2) Ballon d'Or bonuses. */
/**
 * Ballon d'Or bonuses, after the KIARIKA Career Mode Overhaul (league title, Champions League, top scorer, top
 * assists) but stricter: league bonuses scale with the league's strength and reputation, and only the Golden
 * Boot and assist winners get the full bonus (the runner-up gets a quarter).
 */
export const BALLON = { ucl: 35, title: 25, boot: 35, playmaker: 30, pots: 35, runnerUp: 0.25, uclBoot: 20, uclBest: 15,
  /** Summer tournaments weigh heavily, as they do in the real vote: winning, reaching the final, its top scorer and best player. */
  worldCup: 70, euro: 55, otherIntl: 35, intlFinalist: 0.35, intlBoot: 20, intlBest: 20, intlRow: 1.5,
  goal: 1.5, assist: 1.25, rating: 35, defCs: 0.6, gkCs: 1.5 }
/** Cup wins, before league strength (domestic) and the key-player factor. The Champions League is BALLON.ucl. */
export const CUP_BONUS = { uel: 18, uecl: 10, uefaSuper: 5, majorCup: 12, leagueCup: 6, lowerCup: 2, superCup: 3 }
export function cupBonus(name: string, kind: string): number {
  if (kind === 'continental') return /Europa League/.test(name) ? CUP_BONUS.uel : /Conference/.test(name) ? CUP_BONUS.uecl : /Super Cup/.test(name) ? CUP_BONUS.uefaSuper : name === 'UEFA Champions League' ? 0 : 8
  if (/play-off/i.test(name)) return 0
  if (/Super ?Cup|Supercup|Supercopa|Supercoppa|Shield|Trophée/.test(name)) return CUP_BONUS.superCup
  if (/EFL Trophy/.test(name)) return CUP_BONUS.lowerCup
  if (/Carabao|League Cup|Coupe de la Ligue|Taça da Liga/.test(name)) return CUP_BONUS.leagueCup
  return CUP_BONUS.majorCup
}
/** Kept for older references: the KIARIKA base values. */
export const KIARIKA = { ucl: 35, league: 30, top1: 45, top2: 28, ast1: 40, ast2: 25 }

export const WOMEN = /WSL|Women|Femenin|Frauen|Fémin|NWSL/i
/** Leagues that play a calendar year (spring to autumn) rather than August to May. */
export const CALENDAR = /Norway|Sweden|USA|MLS|Argentina|Brazil|Ireland|Korea|China|Japan|Finland|Iceland/
export const isCalendarLeague = (name: string) => CALENDAR.test(name)
/**
 * The year a calendar-year league's table belongs to. FC 27 keeps last year's complete table until the new one
 * overtakes it, so a table with more games than the live one is last year's.
 */
export function calendarYear(name: string, asOf: number, played: number, live?: number): number | null {
  if (!isCalendarLeague(name)) return null
  const d = new Date(asOf), y = d.getUTCFullYear()
  if (live != null) return played > live ? y - 1 : y
  return d.getUTCMonth() <= 9 && played > 0 ? y - 1 : y
}
/** League strength and reputation, 1 = Premier League. Used for the Ballon d'Or and Club/Coach of the Year. */
export const LEAGUE_STRENGTH: [RegExp, number, string][] = [
  [/England Premier League/, 1, 'Premier League'],
  [/Spain Primera/, 0.85, 'LaLiga'],
  [/Italy Serie A|Germany 1\. Bundesliga/, 0.75, 'Serie A, Bundesliga'],
  [/France Ligue 1/, 0.65, 'Ligue 1'],
  [/Portugal|Holland|Netherlands/, 0.45, 'Portugal, Netherlands'],
  [/England Championship/, 0.3, 'Championship'],
  [/Belgium|Turkey|Saudi|Brazil|Argentina|Scotland|Mexico|USA|MLS/, 0.3, 'Belgium, Turkey, Saudi, Scotland, the Americas'],
  [/Segunda|Serie B|2\. Bundesliga|Ligue 2|League One|League Two|3\. Liga|\((2|3|4)\)$/, 0.12, 'second tiers and below'],
]
export function leagueWeight(name: string): number {
  for (const [re, w] of LEAGUE_STRENGTH) if (re.test(name)) return w
  return 0.22   // other top flights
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
  // The Ballon d'Or and its side trophies are the men's: leave out players of women's clubs.
  const womenTeams = new Set<number>(); for (const tb of rec.tables) if (WOMEN.test(tb.name)) for (const r of tableOf(rec, tb.league)) womenTeams.add(r.team)
  for (const c of rec.comps) if (/Women/i.test(c.name)) for (const r of rows) if (r.comp === c.id) womenTeams.add(r.team)
  for (const [pid, t] of [...tot]) if (womenTeams.has(t.team)) tot.delete(pid)
  // Strength of a stat line: its league; European cups by tier; domestic cups half the club's league; World Cup/Euro full.
  const teamLeague = new Map<number, number>(); for (const tb of rec.tables) { const w = leagueWeight(tb.name); for (const r of tableOf(rec, tb.league)) teamLeague.set(r.team, w) }
  const rowWeight = (r: SRow) => { const c = comps.get(r.comp); if (!c) return 0.3
    if (c.kind === 'league') return leagueWeight(c.name)
    if (c.kind === 'international') return /World Cup|\bEuro\b|Copa Am/i.test(c.name) ? BALLON.intlRow : 0.5   // qualifiers count less
    if (c.kind === 'continental') return c.name === 'UEFA Champions League' ? 1.5 : /Europa League/.test(c.name) ? 0.75 : /Conference/.test(c.name) ? 0.45 : 0.5
    return 0.5 * (teamLeague.get(r.team) ?? 0.3) }
  // How much of a team's success was his: share of the team's games, times impact (rating, or share of the
  // team's goals and assists, or a keeper's clean-sheet rate). 1 = a key player; a squad player gets a fraction.
  const teamComp = new Map<string, { games: number; goals: number }>()
  for (const r of rows) { const key = r.team + ':' + r.comp, x = teamComp.get(key) ?? teamComp.set(key, { games: 0, goals: 0 }).get(key)!; x.games = Math.max(x.games, r.apps); x.goals += r.goals }
  const clamp = (v: number) => Math.max(0, Math.min(1, v))
  const keyFactor = (r: SRow) => {
    const tc = teamComp.get(r.team + ':' + r.comp); if (!tc || !tc.games) return 0
    const share = clamp(r.apps / tc.games / 0.75), avg = r.rated ? r.rsum / r.rated / 10 : 6.5
    const impact = Math.max(clamp((avg - 6.9) / 0.7), clamp((r.goals + r.assists) / Math.max(1, tc.goals) / 0.35), isGK(r.pid) ? clamp(r.cs / tc.games / 0.4) : 0)
    return Math.round(share * impact * 100) / 100
  }
  // Champions League individual races, and each league's Player of the Season.
  const uclComp = rec.comps.find(c => c.name === 'UEFA Champions League')?.id, uclRows = rows.filter(r => r.comp === uclComp && !womenTeams.has(r.team))
  const uclTopGoals = Math.max(0, ...uclRows.map(r => r.goals)), uclMost = Math.max(0, ...uclRows.map(r => r.apps))
  const uclBest = uclRows.filter(r => r.apps >= Math.max(3, uclMost / 2) && r.rated).sort((a, b) => avgOf(b) - avgOf(a))[0]?.pid
  const potsOf = new Map(leagues.filter(l => l.pots[0]).map(l => [l.pots[0].pid, l]))
  // World Cup / Euro individual races (national teams), like the Champions League ones.
  const tourBonus = (name: string) => /World Cup/i.test(name) ? BALLON.worldCup : /\bEuro\b/i.test(name) ? BALLON.euro : BALLON.otherIntl
  const tourTop = new Map<number, { boot: number; best?: number }>()
  for (const c of rec.comps.filter(c => c.kind === 'international' && /World Cup|\bEuro\b|Copa Am/i.test(c.name))) {
    const cr = rows.filter(r => r.comp === c.id); if (!cr.length) continue
    const most = Math.max(...cr.map(r => r.apps))
    tourTop.set(c.id, { boot: Math.max(0, ...cr.map(r => r.goals)), best: cr.filter(r => r.apps >= Math.max(3, most / 2) && r.rated).sort((a, b) => avgOf(b) - avgOf(a))[0]?.pid })
  }
  const DEF = new Set(['CB', 'LB', 'RB', 'LWB', 'RWB', 'SW'])
  for (const [pid, t] of tot) {
    if (t.apps < 10) continue
    const detail: string[] = []; let k = 0, got = new Set<string>()
    // Each bonus once per player per league, even if he has two stat lines there (a move within the league).
    const once = (key: string) => got.has(key) ? false : (got.add(key), true)
    const add = (pts: number, text: string) => { pts = Math.round(pts); if (pts > 0) { k += pts; detail.push(`${text} +${pts}`) } }
    for (const r of t.club) { const c = comps.get(r.comp); if (!c) continue
      const w = c.kind === 'league' ? leagueWeight(c.name) : 1
      if (c.kind === 'league' && champions.get(c.leagueId!) === r.team && once('L' + c.leagueId)) { const kf = keyFactor(r); add(BALLON.title * w * kf, `${c.name} champion (key player ×${kf})`) }
      if (c.name === 'UEFA Champions League' && ucl === r.team && once('UCL')) { const kf = keyFactor(r); add(BALLON.ucl * kf, `Champions League winner (key player ×${kf})`) }
      // Other cups: by prestige, domestic ones scaled by the league's strength, all by how key he was in that cup.
      const won = rec.finals.find(f => f.comp === r.comp && f.winner === r.team)
      if (won && c.kind !== 'league' && c.kind !== 'international' && c.name !== 'UEFA Champions League' && !/Women/i.test(c.name) && once('C' + c.id)) {
        const base = cupBonus(c.name, c.kind) * (c.kind === 'continental' ? 1 : teamLeague.get(r.team) ?? 0.3), kf = keyFactor(r)
        add(base * kf, `${c.name} winner (key player ×${kf})`) }
      if (c.name === 'UEFA Champions League') {
        if (r.goals > 0 && r.goals === uclTopGoals && once('UB')) add(BALLON.uclBoot, 'Champions League top scorer')
        if (uclBest === pid && once('UP')) add(BALLON.uclBest, 'Champions League best player') }
      const lt = leagueTop.get(r.comp)
      if (lt && c.kind === 'league') {
        const G = 'G' + c.leagueId, A = 'A' + c.leagueId
        if (r.goals > 0 && r.goals === lt.goals[0] && once(G)) add(BALLON.boot * w, `${c.name} Golden Boot`)
        else if (r.goals > 0 && r.goals === lt.goals[1] && once(G)) add(BALLON.boot * w * BALLON.runnerUp, `${c.name} Golden Boot runner-up`)
        if (r.assists > 0 && r.assists === lt.assists[0] && once(A)) add(BALLON.playmaker * w, `${c.name} most assists`)
        else if (r.assists > 0 && r.assists === lt.assists[1] && once(A)) add(BALLON.playmaker * w * BALLON.runnerUp, `${c.name} assists runner-up`)
        if (potsOf.get(pid)?.comp.id === c.id && once('P' + c.leagueId)) add(BALLON.pots * w, `${c.name} Player of the Season`)
      } }
    // Performance: goals, assists and keeper clean sheets weighted by where they came; rating weighted by his league.
    const mine = byPid.get(pid) ?? [], counted = mine.filter(r => !womenTeams.has(r.team))
    let ga = 0, cs = 0; for (const r of counted) { const w = rowWeight(r); ga += w * (BALLON.goal * r.goals + BALLON.assist * r.assists); cs += w * r.cs }
    const mainLeague = t.club.filter(r => comps.get(r.comp)?.kind === 'league').sort((a, b) => b.apps - a.apps)[0]
    const lw = mainLeague ? leagueWeight(comps.get(mainLeague.comp)!.name) : teamLeague.get(t.team) ?? 0.3
    const avg = t.rated ? t.rsum / t.rated / 10 : 6.5
    const perf = ga + BALLON.rating * (avg - 6.8) * lw + (isGK(pid) ? BALLON.gkCs * cs : DEF.has(people.get(pid)?.pos ?? '') ? BALLON.defCs * cs : 0)
    let bonus = 0
    const addB = (pts: number, text: string) => { pts = Math.round(pts); if (pts > 0) { bonus += pts; detail.push(`${text} +${pts}`) } }
    for (const f of intlFinals) { const name = comps.get(f.comp)?.name ?? ''
      // Winning it (or reaching the final), by how key he was for his country.
      const w = mine.find(r => r.comp === f.comp && r.team === f.winner && r.apps >= 2), ru = mine.find(r => r.comp === f.comp && r.team === f.runnerUp && r.apps >= 2)
      if (w) { const kf = keyFactor(w); addB(tourBonus(name) * kf, `${name} winner (key player ×${kf})`) }
      else if (ru) { const kf = keyFactor(ru); addB(tourBonus(name) * BALLON.intlFinalist * kf, `${name} finalist (key player ×${kf})`) } }
    for (const r of mine) { const tt = tourTop.get(r.comp); if (!tt) continue; const name = comps.get(r.comp)?.name ?? ''
      if (r.goals > 0 && r.goals === tt.boot && once('TB' + r.comp)) addB(BALLON.intlBoot, `${name} top scorer`)
      if (tt.best === pid && once('TP' + r.comp)) addB(BALLON.intlBest, `${name} best player`) }
    detail.unshift(`Performance ${perf.toFixed(0)} (${t.goals} G, ${t.assists} A, ${avg.toFixed(2)} avg${isGK(pid) || DEF.has(people.get(pid)?.pos ?? '') ? `, ${t.cs} CS` : ''}; league strength ×${lw})`)
    ballon.push({ pid, team: t.team, score: Math.round((k + perf + bonus) * 10) / 10, value: `${Math.round(k + perf + bonus)}`, detail })
  }
  ballon.sort((a, b) => b.score - a.score)
  const kopa = ballon.filter(b => age(b.pid) < 21).slice(0, 10)
  const yashin = [...tot].filter(([pid, t]) => isGK(pid) && t.apps >= 10).map(([pid, t]) => {
    const avg = t.rated ? t.rsum / t.rated / 10 : 6.5, titles = ballon.find(b => b.pid === pid)?.detail?.filter(d => /champion|winner/.test(d)).length ?? 0
    return { pid, team: t.team, score: 3 * t.cs + 25 * (avg - 6.5) + 15 * titles, value: `${t.cs} CS · ${(Math.floor(avg * 10) / 10).toFixed(2)}` } }).sort((a, b) => b.score - a.score).slice(0, 10)
  const muller = [...tot].map(([pid, t]) => ({ pid, team: t.team, score: t.goals * 1000 - t.apps, value: `${t.goals}` })).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 10)

  // Club of the Year and Coach of the Year (Johan Cruyff Trophy)
  const managers = new Map(rec.managers.map(m => [m[0], m[1]] as [number, string]))
  const teamScores: TeamRanked[] = []
  const teamsInTables = rec.tables.flatMap(t => tableOf(rec, t.league).map(r => ({ league: t.league, name: t.name, size: t.rows.length / 7, ...r })))
  for (const r of teamsInTables) {
    if (WOMEN.test(r.name)) continue
    // A calendar-year league counts once its season is complete (its title then goes to the season it ended in).
    if (isCalendarLeague(r.name) && r.p !== (r.size - 1) * 2) continue
    if (r.p === 0) continue
    const detail: string[] = []; let s = 0
    const done = r.p === (r.size - 1) * 2, wt = leagueWeight(r.name)
    // League form counts by the league's strength: a title in Norway is not a title in Spain.
    if (done && r.pos === 1) { s += 40 * wt; detail.push(`${r.name.replace(/\s*\(\d\)$/, '')} champions`) }
    const ppg = (3 * r.w + r.d) / r.p; s += ppg * 15 * wt
    for (const c of cupWins.get(r.team) ?? []) { const v = c === 'UEFA Champions League' ? 40 : /Europa League/.test(c) ? 20 : /Conference/.test(c) ? 12 : /Super Cup|Supercup|Shield|Supercoppa|Trophée/.test(c) ? 4 : 12 * wt; s += v; detail.push(`${c} winners`) }
    teamScores.push({ team: r.team, score: s, value: `${(3 * r.w + r.d)} pts · ${r.pos}${['th', 'st', 'nd', 'rd'][r.pos % 10 > 3 || [11, 12, 13].includes(r.pos % 100) ? 0 : r.pos % 10]}`, detail, manager: managers.get(r.team) })
  }
  // No August–May league has kicked off (a summer save): nothing to award yet.
  if (!teamsInTables.some(r => r.p > 0 && !isCalendarLeague(r.name) && !WOMEN.test(r.name))) teamScores.length = 0
  const club = teamScores.slice().sort((a, b) => b.score - a.score).slice(0, 10)
  // Coach of the Year: the same achievements, plus how dominant the side was (goal difference per game).
  const cruyff = teamScores.filter(t => t.manager).map(t => { const r = teamsInTables.find(x => x.team === t.team)!; return { ...t, score: t.score + (r.gf - r.ga) / Math.max(1, r.p) * 6 * leagueWeight(r.name) } }).sort((a, b) => b.score - a.score).slice(0, 10)
  // European competitions: the same races as the leagues, plus the final.
  const europe: CupAwards[] = []
  // Plus the World Cup / Euro credited to this season (national teams).
  for (const comp of rec.comps.filter(c => c.kind === 'continental' || (c.kind === 'international' && /\bEuro\b|World Cup/i.test(c.name)))) {
    const cr = rows.filter(r => r.comp === comp.id); if (!cr.length) continue
    const maxApps = Math.max(...cr.map(r => r.apps)); if (maxApps < 2) continue   // one-off matches (Super Cup) have no race
    const minApps = Math.max(2, Math.round(maxApps * 0.5))
    const mk = (r: SRow, score: number, value: string): Ranked => ({ pid: r.pid, team: r.team, score, value })
    const top = (xs: SRow[], f: (r: SRow) => number, v: (r: SRow) => string) => xs.map(r => mk(r, f(r), v(r))).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 10)
    europe.push({ comp, final: rec.finals.find(f => f.comp === comp.id),
      best: top(cr.filter(r => r.apps >= minApps), r => avgOf(r), r => shownAvg(r).toFixed(2)),
      boot: top(cr, r => r.goals * 1000 - r.apps, r => `${r.goals}`), playmaker: top(cr, r => r.assists * 1000 - r.apps, r => `${r.assists}`),
      glove: top(cr.filter(r => isGK(r.pid)), r => r.cs * 1000 - r.apps, r => `${r.cs}`),
      young: top(cr.filter(r => r.apps >= minApps && age(r.pid) < 21), r => avgOf(r), r => shownAvg(r).toFixed(2)) })
  }
  const order = ['UEFA Champions League', 'UEFA Europa League', 'UEFA Conference League', 'FIFA World Cup', 'UEFA Euro']
  europe.sort((a, b) => (order.indexOf(a.comp.name) + 1 || 9) - (order.indexOf(b.comp.name) + 1 || 9))
  return { europe, leagues, ballon: ballon.slice(0, 30), kopa, yashin, muller, cruyff, club, uclWinner: ucl }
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
