// Sim desk analysis: how each player's seasons compare with players of the same rating, and the transfer and
// rating suggestions that follow. Nothing is simulated; it reads the open save plus the stored seasons.
import { posGroup, type Player, type Team, type World } from './model'
import { leagueWeight, rowsOf, tableOf, WOMEN, type SeasonRec } from './season'

export interface SeasonLine {
  season: string; live: boolean; team: number; teamName: string; ovr: number; apps: number; goals: number; assists: number; cs: number
  avg: number; league: string; lw: number; ppg: number; pos: number; size: number
  /** Production index (composite of rating, goal involvement, clean sheets, league strength and team results). */
  pi: number
  /** How far above (+) or below (−) players of the same rating and position line he performed, in standard deviations. */
  z: number
}
export interface Verdict { pid: number; lines: SeasonLine[]; z: number; /** suggested overall change */ delta: number; apps: number }
export interface RatingSuggestion { line90?: boolean; p: Player; v: Verdict; delta: number; potDelta: number; newPos?: string; reasons: string[]; tag: 'star' | 'young' | 'underrated' | 'award'; award?: string[] }
export type TransferKind = 'lastshot' | 'outgrown' | 'breakout' | 'minutes' | 'swap'
export interface Contract { fee: number; wage: number; months: number; loan: boolean }
/** A club he could go to: who he'd replace, how well it fits (score) and why. */
export interface Dest { to: Team; replaces?: Player; score: number; notes: string[]; terms: Contract }
export interface TransferSuggestion { kind: TransferKind; p: Player; from: Team; options: Dest[]; incoming?: Player; incomingFrom?: Team; score: number; reasons: string[] }

/** The season the suggestions are about: its key and each club's final (or current) table record. */
export interface SimContext { season: string; table: Map<number, { ppg: number; pos: number; played: number }> }
export function contextOf(e: { key: string; rec: SeasonRec }): SimContext {
  const table = new Map<number, { ppg: number; pos: number; played: number }>()
  for (const t of e.rec.tables) for (const r of tableOf(e.rec, t.league)) table.set(r.team, { ppg: r.p ? r.pts / r.p : 0, pos: r.pos, played: r.p })
  return { season: e.key, table }
}
type EntryLike = { key: string; rec: SeasonRec; people: Map<number, { name: string; pos: string; age: number; ovr?: number; team?: number }>; teams: Map<number, { name: string; league: string }>; live: boolean }

const BASE: Record<string, string> = { SW: 'CB', RCB: 'CB', LCB: 'CB', RDM: 'CDM', LDM: 'CDM', RCM: 'CM', LCM: 'CM', RAM: 'CAM', LAM: 'CAM', RF: 'ST', LF: 'ST', CF: 'ST', RS: 'ST', LS: 'ST' }
export const baseSlot = (squadPos: string) => BASE[squadPos] ?? squadPos
const XI = new Set(['GK', 'SW', 'RWB', 'RB', 'RCB', 'CB', 'LCB', 'LB', 'LWB', 'RDM', 'CDM', 'LDM', 'RM', 'RCM', 'CM', 'LCM', 'LM', 'RAM', 'CAM', 'LAM', 'RF', 'CF', 'LF', 'RW', 'RS', 'ST', 'LS', 'LW'])
export const inXI = (p: Player) => XI.has(p.squadPos)
const canPlay = (p: Player, slot: string) => { const s = baseSlot(slot), ps = p.positions.map(x => x === 'CF' ? 'ST' : x); return ps.includes(s) || (s === 'RWB' && ps.includes('RB')) || (s === 'LWB' && ps.includes('LB')) }

/** Every player's club seasons (stored + open save), each scored against players of the same rating and position line. */
export function seasonLines(entries: EntryLike[]): Map<number, SeasonLine[]> {
  const out = new Map<number, SeasonLine[]>()
  for (const e of entries) {
    const comps = new Map(e.rec.comps.map(c => [c.id, c]))
    const teamTab = new Map<number, { name: string; pts: number; p: number; pos: number; size: number }>()
    for (const t of e.rec.tables) { const rows = tableOf(e.rec, t.league); for (const r of rows) teamTab.set(r.team, { name: t.name, pts: r.pts, p: r.p, pos: r.pos, size: rows.length }) }
    const women = new Set<number>(); for (const t of e.rec.tables) if (WOMEN.test(t.name)) for (const r of tableOf(e.rec, t.league)) women.add(r.team)
    // Aggregate club competitions per player (his main club = most appearances).
    const agg = new Map<number, { team: number; apps: number; goals: number; assists: number; cs: number; rsum: number; rated: number; byTeam: Map<number, number> }>()
    for (const r of rowsOf(e.rec)) {
      const c = comps.get(r.comp); if (!c || c.kind === 'international' || women.has(r.team)) continue
      const a = agg.get(r.pid) ?? agg.set(r.pid, { team: r.team, apps: 0, goals: 0, assists: 0, cs: 0, rsum: 0, rated: 0, byTeam: new Map() }).get(r.pid)!
      a.apps += r.apps; a.goals += r.goals; a.assists += r.assists; a.cs += r.cs; a.rsum += r.rsum; a.rated += r.rated
      a.byTeam.set(r.team, (a.byTeam.get(r.team) ?? 0) + r.apps)
    }
    const lines: { pid: number; group: string; l: Omit<SeasonLine, 'z' | 'pi'> }[] = []
    for (const [pid, a] of agg) {
      if (a.apps < 8 || !a.rated) continue
      const ppl = e.people.get(pid); if (!ppl?.ovr) continue
      const team = [...a.byTeam].sort((x, y) => y[1] - x[1])[0][0], tt = teamTab.get(team)
      const league = tt?.name ?? '', lw = league ? leagueWeight(league) : 0.3
      lines.push({ pid, group: posGroup(ppl.pos), l: { season: e.key, live: e.live, team, teamName: e.teams.get(team)?.name ?? `#${team}`, ovr: ppl.ovr, apps: a.apps, goals: a.goals, assists: a.assists, cs: a.cs,
        avg: a.rsum / a.rated / 10, league: league.replace(/\s*\(\d\)$/, ''), lw, ppg: tt && tt.p ? tt.pts / tt.p : 1.3, pos: tt?.pos ?? 0, size: tt?.size ?? 0 } })
    }
    // Production index: what a season like this is worth, by position line.
    const piOf = (g: string, l: Omit<SeasonLine, 'z' | 'pi'>) => {
      const ga = (l.goals + l.assists) / l.apps, cs = l.cs / l.apps
      const involve = g === 'ATT' ? 9 * ga : g === 'MID' ? 7 * ga : g === 'DEF' ? 3 * ga + 4 * cs : 7 * cs
      // Ratings run lower at struggling teams and higher at winning ones: judge him for his context.
      const adjAvg = l.avg - 0.25 * (l.ppg - 1.5)
      return 10 * (adjAvg - 6.5) + involve + 6 * l.lw
    }
    // Compare with peers: same line, overall within ±2.
    const byGroup = new Map<string, { pid: number; l: Omit<SeasonLine, 'z' | 'pi'>; pi: number }[]>()
    for (const x of lines) { const list = byGroup.get(x.group) ?? byGroup.set(x.group, []).get(x.group)!; list.push({ pid: x.pid, l: x.l, pi: piOf(x.group, x.l) }) }
    for (const list of byGroup.values()) {
      const sorted = list.slice().sort((a, b) => a.l.ovr - b.l.ovr)
      for (const x of list) {
        let lo = 2, peers = sorted.filter(y => Math.abs(y.l.ovr - x.l.ovr) <= lo && y.l.apps >= 12)
        while (peers.length < 25 && lo < 6) { lo++; peers = sorted.filter(y => Math.abs(y.l.ovr - x.l.ovr) <= lo && y.l.apps >= 12) }
        if (peers.length < 8) continue
        const mean = peers.reduce((t, y) => t + y.pi, 0) / peers.length, sd = Math.sqrt(peers.reduce((t, y) => t + (y.pi - mean) ** 2, 0) / peers.length) || 1
        const line: SeasonLine = { ...x.l, pi: Math.round(x.pi * 10) / 10, z: Math.round((x.pi - mean) / sd * 100) / 100 }
        const l = out.get(x.pid); l ? l.push(line) : out.set(x.pid, [line])
      }
    }
  }
  for (const l of out.values()) l.sort((a, b) => b.season.localeCompare(a.season))
  return out
}

/** Combine a player's seasons: the latest counts most, older ones less; small samples are pulled towards zero. */
export function verdictOf(pid: number, lines: SeasonLine[]): Verdict {
  let wz = 0, w = 0, apps = 0
  lines.forEach((l, i) => { const k = l.apps * (i === 0 ? 1 : i === 1 ? 0.6 : 0.35); wz += l.z * k; w += k; apps += l.apps })
  const z = w ? wz / w * (apps / (apps + 15)) : 0
  return { pid, lines, z: Math.round(z * 100) / 100, delta: Math.max(-6, Math.min(6, Math.round(z * 2.5))), apps }
}

const pct = (n: number) => n.toFixed(2)
function lineText(l: SeasonLine, g: string) {
  const cs = `${l.cs} clean sheet${l.cs === 1 ? '' : 's'}`
  const inv = g === 'GK' ? cs : g === 'DEF' ? `${cs}, ${l.goals + l.assists} G+A` : `${l.goals} G, ${l.assists} A`
  return `${l.season}: ${pct(l.avg)} avg, ${inv} in ${l.apps} games${l.league ? ` (${l.league}${l.pos ? `, ${l.teamName} ${l.pos}${['th', 'st', 'nd', 'rd'][l.pos % 10 > 3 || [11, 12, 13].includes(l.pos % 100) ? 0 : l.pos % 10]}` : ''})` : ''}`
}

/** Individual awards of the season in question, per player: how many rating points they are worth, and their names. */
export type AwardBoost = Map<number, { bonus: number; labels: string[] }>
/** Champions League record: each club's furthest stage per season (6 = won), and the stage names. */
export interface UclRecord { depth: Map<string, Map<number, number>>; seasons: string[] }
export const UCL_STAGE = ['league phase', 'knockout play-offs', 'round of 16', 'quarter-finals', 'semi-finals', 'final', 'winners']

// Preferred-position ids in the players table, and positions that are the same job on the same side.
export const POS_ID: Record<string, number> = { GK: 0, RWB: 2, RB: 3, CB: 5, LB: 7, LWB: 8, CDM: 10, RM: 12, CM: 14, LM: 16, CAM: 18, CF: 21, RW: 23, ST: 25, LW: 27 }
const SAME = [['RM', 'RW'], ['LM', 'LW'], ['RB', 'RWB'], ['LB', 'LWB'], ['CF', 'ST']]
const samePos = (a: string, b: string) => a === b || SAME.some(([x, y]) => (a === x && b === y) || (a === y && b === x))

const isStar = (p: Player) => p.ovr >= 84
const isYoung = (p: Player) => (p.age <= 23 && p.pot >= 82 && p.ovr >= 68) || (p.age <= 21 && p.ovr >= 78)
export interface RatingPlan { up: RatingSuggestion[]; down: RatingSuggestion[]; positions: RatingSuggestion[] }

/** Where he's been playing, if it isn't his listed position: the slot he fills in his club's XI. */
function playedPos(p: Player, l?: SeasonLine): string | undefined {
  if (!inXI(p) || !l || l.apps < 20) return
  const s = baseSlot(p.squadPos); return s in POS_ID && !samePos(s, p.pos) && p.pos !== 'GK' && s !== 'GK' ? s : undefined
}

/** Players whose season says their rating (or position) is wrong. Superstars and young high-potential players only. */
export function ratingSuggestions(world: World, verdicts: Map<number, Verdict>, ctx?: SimContext, awards: AwardBoost = new Map()): RatingPlan {
  const all: RatingSuggestion[] = [], positions: RatingSuggestion[] = []
  for (const v of verdicts.values()) {
    const p = world.playerById.get(v.pid); if (!p || p.isSpecial || p.gender || v.apps < 12 || !v.lines[0] || p.name.startsWith('Unknown')) continue
    if (ctx && v.lines[0].season !== ctx.season) continue   // he has to have played the season in question
    const aw = awards.get(p.id), star = isStar(p), young = isYoung(p)
    // Underrated: a regular at a big club playing far above his rating.
    const club = world.teamById.get(p.teamId), bigClub = !!club && leagueWeight(club.league) >= 0.65 && club.stars >= 4.5 && club.intlPrestige >= 7
    const underrated = !star && !young && bigClub && p.ovr >= 76 && v.z >= 1 && v.lines[0].apps >= 25
    if (!star && !young && !underrated && !(aw && p.ovr >= 78)) continue
    const g = posGroup(p.pos), l0 = v.lines[0]
    let delta = v.delta
    // Veterans' rises and youngsters' drops are a point smaller; individual awards add on top (up to +3).
    if (delta > 0 && p.age >= 32) delta = Math.max(1, delta - 1)
    if (aw) delta = delta + aw.bonus
    // The higher he already is, the smaller a believable rise: +2 at 90+, +3 at 87–89, +4 at 84–86.
    const maxUp = p.ovr >= 90 ? 2 : p.ovr >= 87 ? 3 : p.ovr >= 84 ? 4 : 6
    delta = Math.max(-6, Math.min(maxUp, delta))
    // The 90 line. 90+ is for clearly elite seasons: holding it needs +0.5 sd against players rated around him (or a
    // Ballon d'Or-level award); reaching or climbing past it needs more the higher he goes. Potential is left alone.
    const gold = !!aw?.labels.some(l => /Ballon|Kopa|Yashin|Müller/.test(l) && !/^leading/.test(l))
    const elite = v.z + (aw ? aw.bonus * 0.5 : 0)
    let line90: string | undefined, youngNote: string | undefined
    if (p.ovr >= 90 && p.age <= 26) {
      // Under 27 and already 90+: a dip in form isn't held against him.
      if (delta < 0) { delta = 0; youngNote = `${p.age} and rated ${p.ovr}: a dip in form (${v.z > 0 ? '+' : ''}${v.z.toFixed(1)} sd) isn't held against a young star, so no drop` }
    } else if (p.ovr >= 90 && v.z < 0.5) {
      // A Ballon d'Or-level award keeps him at 90, not at whatever he was.
      const to = Math.max(p.ovr - 6, gold ? 90 : v.z < -0.5 ? 88 : 89)
      if (p.ovr + delta > to) { delta = to - p.ovr; line90 = `Rated ${p.ovr} but not playing like it: ${v.z >= 0 ? 'only ' : ''}${v.z > 0 ? '+' : ''}${v.z.toFixed(1)} sd against players rated around him${gold ? `. His ${aw!.labels.filter(l => /Ballon|Kopa|Yashin|Müller/.test(l)).join(', ')} keeps him at 90, no higher` : `, and no Ballon d'Or-level award. 90+ is kept for clearly elite seasons`}, so he drops to ${to} (potential unchanged)` }
    } else if (p.ovr + delta >= 90) {
      const cap = elite >= 2 ? 99 : elite >= 1.5 ? 91 : elite >= 1 ? 90 : 89
      if (p.ovr + delta > cap) { const was = p.ovr + delta; delta = Math.max(Math.min(0, delta), cap - p.ovr)
        line90 = `Capped at ${cap} (would be ${was}): ${cap === 89 ? 'reaching 90 needs a clearly elite season (+1 sd, awards count half)' : cap === 90 ? 'going past 90 needs +1.5 sd (awards count half)' : 'going past 91 needs +2 sd (awards count half)'}` }
    }
    const newPos = playedPos(p, l0)
    const reasons = [lineText(l0, g)]
    if (v.lines[1]) reasons.push(lineText(v.lines[1], g) + (Math.sign(v.lines[1].z) === Math.sign(v.z) ? ' (the same story)' : ''))
    reasons.push(`${Math.abs(l0.z) >= 1.5 ? 'Far' : Math.abs(l0.z) >= 0.5 ? 'Clearly' : 'A little'} ${v.z >= 0 ? 'above' : 'below'} ${g === 'GK' ? 'keepers' : g === 'DEF' ? 'defenders' : g === 'MID' ? 'midfielders' : 'forwards'} rated ${p.ovr - 2}–${p.ovr + 2} (${v.z > 0 ? '+' : ''}${v.z.toFixed(1)} sd)`)
    if (aw) reasons.push(`Individual awards: ${aw.labels.join(', ')} (+${aw.bonus})`)
    if (l0.lw >= 0.75) reasons.push(`Done in one of the strongest leagues (${l0.league}, ×${l0.lw})`)
    else if (l0.lw <= 0.35) reasons.push(`${l0.league} is a weaker league (×${l0.lw}), so the change is kept modest`)
    if (line90) reasons.push(line90)
    if (youngNote) reasons.push(youngNote)
    if (underrated) reasons.push(`A regular at ${p.team}, one of the big clubs, playing far above an ${p.ovr}: underrated`)
    let potDelta = 0
    // Potential stays where it is for players already 86+; it only moves for prospects below that.
    if (p.ovr >= 86) { /* unchanged */ }
    else if (young && delta > 0) { potDelta = Math.max(1, Math.round(delta * 0.75)); reasons.push(`Only ${p.age} (potential ${p.pot}): growth like this is believable, so his potential rises too`) }
    else if (young && delta < 0) { potDelta = delta - 1; reasons.push(`${p.age} with ${p.pot} potential and not delivering it: overall and potential both come down`) }
    if (p.age >= 32 && delta < 0) reasons.push(`${p.age} years old: decline fits`)
    if (newPos) reasons.push(`Plays ${newPos} in ${p.team}'s XI (listed ${p.pos}): change his position to ${newPos}`)
    const x: RatingSuggestion = { p, v, delta, potDelta, newPos, reasons, tag: star ? 'star' : young ? 'young' : underrated ? 'underrated' : 'award', award: aw?.labels, line90: !!line90 }
    if (delta) all.push(x); else if (newPos) positions.push(x)
  }
  // Strongest cases first, stars weighted up; no more than six defenders/keepers among the rises.
  // Ranked on the strength of the case (season score plus awards), superstars and top prospects ahead of everyone else.
  const strength = (x: RatingSuggestion) => (Math.abs(x.v.z) + (awards.get(x.p.id)?.bonus ?? 0) * 0.5)
    * (x.tag === 'star' ? 1.5 : x.tag === 'young' ? 1.3 + Math.max(0, x.p.pot - 82) / 20 : x.tag === 'underrated' ? 1.4 : 0.8) * (1 + Math.max(0, x.p.ovr - 75) / 25)
    + (x.line90 && x.delta < 0 ? 4 : 0)   // 90+ players coming back to the pack go first
  const up: RatingSuggestion[] = []; let back = 0
  for (const x of all.filter(x => x.delta > 0).sort((a, b) => strength(b) - strength(a))) {
    const g = posGroup(x.p.pos); if ((g === 'DEF' || g === 'GK') && back >= 6) continue
    if (g === 'DEF' || g === 'GK') back++; up.push(x); if (up.length >= 20) break }
  const down = all.filter(x => x.delta < 0).sort((a, b) => strength(b) - strength(a)).slice(0, 20)
  const inLists = new Set([...up, ...down].map(x => x.p.id))
  // Position-only fixes: stars and prospects playing a different job, plus anyone in the lists above who isn't listed.
  return { up, down, positions: positions.filter(x => !inLists.has(x.p.id)).sort((a, b) => b.p.ovr - a.p.ovr).slice(0, 12) }
}

/** A club's level: its XI's average rating, league strength and current results. */
function clubInfo(t: Team, ctx?: SimContext, O: (p: Player) => number = p => p.ovr) {
  const xi = t.players.filter(inXI), xiAvg = xi.length ? xi.reduce((s, p) => s + O(p), 0) / xi.length : t.ovr
  // Results from the season in question when we have them (its final table), else the open save's table.
  const rec = ctx?.table.get(t.id), played = rec?.played ?? t.played, pos = rec?.pos ?? t.tablePos
  const lw = leagueWeight(t.league), ppg = rec ? rec.ppg : t.played ? t.points / t.played : 1.3
  return { xi, xiAvg, lw, ppg, pos, played, level: xiAvg + 6 * lw + 2 * (ppg - 1.5) }
}
const ord = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || [11, 12, 13].includes(n % 100) ? 0 : n % 10]}`
const zText = (v?: Verdict) => !v ? 'no season stats' : v.z >= 1 ? 'performing well above his rating' : v.z >= 0.3 ? 'performing above his rating' : v.z > -0.3 ? 'performing to his rating' : v.z > -1 ? 'performing below his rating' : 'performing well below his rating'
const lg = (s: string) => s.replace(/\s*\(\d\)$/, '')
const money = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : `${Math.round(n / 1e3)}K`

/** Suggested terms: fee from his value and contract, weekly wage from his rating and the buying league, length from his age. */
export function contractFor(p: Player, to: Team, loan: boolean, year: number, ovr = p.ovr): Contract {
  if (loan) return { fee: 0, wage: p.wage ?? 0, months: 12, loan: true }
  const left = Math.max(0, (p.contractUntil || year + 2) - year)
  const fee = Math.round(p.value * (left <= 1 ? 0.7 : left === 2 ? 0.95 : 1.15) * (ovr >= 86 ? 1.1 : 1) / 5e5) * 5e5
  const lw = leagueWeight(to.league), est = 2500 * Math.exp(0.135 * (ovr - 60)) * (0.5 + 1.1 * lw)
  const wage = Math.round(Math.max(est, (p.wage ?? 0) * 1.2) / 1000) * 1000
  const months = p.age <= 27 ? 60 : p.age <= 29 ? 48 : p.age <= 31 ? 36 : 24
  return { fee: Math.max(fee, 5e5), wage, months, loan: false }
}

// Classic rivalries: a player doesn't cross these lines (or very rarely), so they're never suggested.
const RIVALS: [string, string][] = [
  ['Manchester City', 'Manchester United'], ['Liverpool', 'Manchester United'], ['Liverpool', 'Everton'], ['Arsenal', 'Tottenham Hotspur'], ['Chelsea', 'Tottenham Hotspur'],
  ['Newcastle United', 'Sunderland'], ['Aston Villa', 'Birmingham City'], ['Real Madrid', 'FC Barcelona'], ['Real Madrid', 'Atlético de Madrid'], ['FC Barcelona', 'RCD Espanyol'],
  ['Sevilla FC', 'Real Betis'], ['Athletic Club de Bilbao', 'Real Sociedad'], ['Inter', 'AC Milan'], ['Inter', 'Juventus'], ['Roma', 'Lazio'], ['Juventus', 'Torino'], ['Napoli', 'Juventus'],
  ['Bayern München', 'Borussia Dortmund'], ['Borussia Dortmund', 'FC Schalke 04'], ['Hamburger SV', 'Werder Bremen'], ['Paris Saint-Germain', 'Olympique de Marseille'],
  ['Olympique Lyonnais', 'AS Saint-Étienne'], ['Benfica', 'Sporting CP'], ['Benfica', 'FC Porto'], ['Sporting CP', 'FC Porto'], ['Ajax', 'Feyenoord'], ['Ajax', 'PSV'],
  ['Galatasaray', 'Fenerbahçe'], ['Galatasaray', 'Beşiktaş'], ['Fenerbahçe', 'Beşiktaş'], ['Celtic', 'Rangers'], ['Club Brugge', 'Cercle Brugge'], ['Boca Juniors', 'River Plate'],
  ['Al Hilal', 'Al Nassr'], ['Al Ittihad', 'Al Ahli'],
]
const isRival = (a: string, b: string) => RIVALS.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
// Position families: the job he does, ignoring which flank variant of it.
const FAM: Record<string, string> = { RM: 'RW', RW: 'RW', LM: 'LW', LW: 'LW', ST: 'ST', CF: 'ST', CAM: 'CAM', CM: 'CM', CDM: 'CDM', CB: 'CB', RB: 'RB', RWB: 'RB', LB: 'LB', LWB: 'LB', GK: 'GK' }
const fam = (pos: string) => FAM[baseSlot(pos)] ?? baseSlot(pos)
// Neighbouring jobs he can do at a small cost (a No. 10 as a No. 8 in a 4-3-3, and so on).
const NEAR: Record<string, string[]> = { CAM: ['CM'], CM: ['CAM', 'CDM'], CDM: ['CM'] }

/** Star and prospect moves worth considering, each with up to three clubs ranked on fit. Nothing is simulated: it reads the
 *  chosen season (form, tables, Champions League) and the squads as they'll be after the ticked rating changes. */
export function transferSuggestions(world: World, verdicts: Map<number, Verdict>, ctx?: SimContext, ucl?: UclRecord, adj: Map<number, number> = new Map(), max = 18): TransferSuggestion[] {
  // Every rating is read as it will be after the rating changes you've ticked.
  const O = (p: Player) => p.ovr + (adj.get(p.id) ?? 0)
  const clubs = world.teams.filter(t => !t.isSpecial && !t.isYouth && !t.isFreeAgentPool && !t.gender && t.leagueId && t.players.length >= 15 && !WOMEN.test(t.league))
  const info = new Map(clubs.map(t => [t.id, clubInfo(t, ctx, O)]))
  if (ctx) verdicts = new Map([...verdicts].filter(([, v]) => v.lines[0]?.season === ctx.season))
  /** Rating as he's actually playing: overall plus form (z), unless a ticked rating change already reflects his form. */
  const eff = (p: Player) => { if (adj.has(p.id)) return O(p); const v = verdicts.get(p.id); return v ? O(p) + Math.max(-5, Math.min(5, 2.5 * v.z)) : O(p) - 1 }
  const effText = (p: Player) => { const e = eff(p), d = adj.get(p.id), v = verdicts.get(p.id)
    return d ? `${O(p)} after the suggested ${d > 0 ? '+' : ''}${d}` : !v ? `${p.ovr}, no season stats` : Math.abs(e - p.ovr) < 1 ? `${p.ovr}, playing to it` : `${p.ovr}, playing like a ${e.toFixed(0)}` }
  const big = clubs.filter(t => info.get(t.id)!.lw >= 0.65 && info.get(t.id)!.xiAvg >= 80)
  // Elite: five-star clubs (the Companion's rating, or the game's with top European prestige). Superstars and stars move only to these.
  const elite = big.filter(t => t.stars >= 5 || (t.game.stars >= 5 && t.intlPrestige >= 9))
  const nearElite = big.filter(t => t.stars >= 4.5 && t.intlPrestige >= 8)
  const user = world.career.clubId, year = world.career.asOf.getUTCFullYear()
  const season = ctx?.season ?? ucl?.seasons[ucl.seasons.length - 1] ?? ''
  const uclDepth = (team: number, s = season) => ucl?.depth.get(s)?.get(team) ?? -1
  const uclText = (team: number) => { const d = uclDepth(team); return d < 0 ? 'not in the Champions League' : d === 6 ? 'won the Champions League' : d === 5 ? 'lost the Champions League final' : `out in the Champions League ${UCL_STAGE[d]}` }
  const lastLine = (pid: number) => verdicts.get(pid)?.lines[0]
  const perfLine = (p: Player) => { const l = lastLine(p.id); return l ? `${l.season}: ${pct(l.avg)} avg, ${l.goals} G, ${l.assists} A in ${l.apps} games` : 'no stats this season' }
  const skip = (p: Player, t: Team) => p.isSpecial || t.id === user || !!p.onLoanFrom || p.name.startsWith('Unknown')
  const yearsAt = (p: Player) => (world.career.asOf.getTime() - p.joined.getTime()) / 3.156e10
  const where = (pos: number) => pos ? ord(pos) : '–'

  type Mode = 'lastshot' | 'outgrown' | 'breakout' | 'minutes' | 'reset'
  /** Rank clubs for him: position fit, upgrade on the starter (by form, not just overall), whether they need it, compatriots, rivals, league change. */
  function options(p: Player, from: Team, pool: Team[], mode: Mode, fallback?: Team[]): Dest[] {
    const ci = info.get(from.id)!, years = yearsAt(p), myFam = fam(p.pos), alt = new Set(p.positions.slice(1).map(fam))
    const out: Dest[] = []
    for (const d of pool) {
      if (d.id === from.id || isRival(d.name, from.name)) continue
      if (mode === 'minutes' && d.id === user) continue
      const di = info.get(d.id)!, notes: string[] = []
      // The starter he'd replace: the best upgrade in his own position; a neighbouring job (−1) or another listed position (−1.5) at a cost.
      let inc: Player | null = null, pen = 0, bestVal = -1e9
      for (const x of di.xi) { const f = fam(x.squadPos)
        const cost = f === myFam ? 0 : NEAR[myFam]?.includes(f) ? 1 : alt.has(f) ? 1.5 : -1; if (cost < 0) continue
        const val = eff(p) - eff(x) - cost; if (val > bestVal) { bestVal = val; inc = x; pen = cost } }
      const secondary = pen > 0
      if (!inc) continue
      // Cover: someone on their bench in that role playing as well as the starter is the real competition.
      const cover = d.players.find(x => !inXI(x) && x.id !== p.id && fam(x.pos) === fam(inc!.squadPos) && eff(x) >= eff(inc!) && (verdicts.get(x.id)?.apps ?? 0) >= 10)
      const up = eff(p) - Math.max(eff(inc), cover ? eff(cover) : 0)
      const minUp = mode === 'lastshot' ? 2 : mode === 'outgrown' ? 3 : mode === 'reset' ? 2 : mode === 'minutes' ? 0 : -1
      if (up < minUp && !(mode === 'breakout' && inc.age >= 31)) continue
      let score = Math.min(6, up) * 0.6 - pen
      notes.push(`${secondary ? `Would play ${baseSlot(inc.squadPos)} (${pen === 1 ? 'next to his usual job' : 'one of his other positions'})` : `Takes ${baseSlot(inc.squadPos)}`} from ${inc.name} (${effText(inc)})`)
      // Do they need him? A weak spot in their XI, and how far they were from winning.
      const gap = di.xiAvg - eff(inc), dd = uclDepth(d.id)
      let need = Math.max(-2, Math.min(4, gap)) * 0.4 + (di.pos >= 2 ? 0.8 : 0) + (di.pos >= 5 ? 0.8 : 0) + (dd >= 0 && dd < 4 ? 0.6 : 0)
      const inForm = (verdicts.get(inc.id)?.z ?? 0) >= 0.3
      if (di.pos === 1 && dd >= 5 && inForm) { need -= 3.5; notes.push(`Won ${lg(d.league)}, ${uclText(d.id).replace('the Champions League', 'UCL')}, and ${inc.name} is in form: no pressing need`) }
      else if (gap >= 2) notes.push(`${baseSlot(inc.squadPos)} is a weak spot: ${inc.name} is ${gap.toFixed(0)} below their XI's level`)
      else if (di.pos >= 2) notes.push(`${d.name} ${ctx ? 'finished' : 'are'} ${where(di.pos)}${dd >= 0 ? `, ${uclText(d.id)}` : ''}: room to improve`)
      score += need
      if (cover) { score -= 1; notes.push(`Already has cover: ${cover.name} (${effText(cover)})`) }
      // Compatriots: players he knows from his national team, or who'd make the move easier.
      const mates = d.players.filter(x => x.id !== p.id && x.nationality === p.nationality && !x.isYouth)
      if (mates.length) { score += Math.min(3, mates.length) * 0.5 + (mates.some(x => x.nationalTeam && p.nationalTeam) ? 0.4 : 0)
        const intl = mates.filter(x => x.nationalTeam && p.nationalTeam)
        const named = mates.filter(x => !x.name.startsWith('Unknown') && !x.name.includes('?')).sort((a, b) => b.ovr - a.ovr).slice(0, 3).map(x => x.name)
        notes.push(`${mates.length} ${p.nation} player${mates.length === 1 ? '' : 's'} there${named.length ? ` (${named.join(', ')}${mates.length > named.length ? ', …' : ''})` : ''}${intl.length ? `, ${intl.length} of them international teammates` : ''}`) }
      // League: a fresh challenge after years in one league; a direct league rival is a harder sell.
      if (d.leagueId !== from.leagueId) { if (years >= 4) { score += 1.2; notes.push(`A new league after ${years.toFixed(0)} years in ${lg(from.league)}`) } }
      else {
        if (years >= 5) score -= 0.5
        if (ci.pos > 0 && ci.pos <= 4 && di.pos > 0 && di.pos <= 4) { score -= 1.5; notes.push(`A direct ${lg(d.league)} rival (${where(ci.pos)} vs ${where(di.pos)}): ${from.name} won't want to strengthen them`) }
      }
      // What the move is for.
      if (mode === 'lastshot') { score += Math.max(0, dd) * 0.5 + (di.pos === 1 ? 0.5 : 0); if (dd >= 3) notes.push(`${d.name} ${uclText(d.id)}: a real shot at it`) }
      if (mode === 'outgrown') score += (di.level - ci.level) / 3
      if (mode === 'breakout' || mode === 'minutes') { if (inc.age >= 31) { score += 1; notes.push(`${inc.name} is ${inc.age}: the place opens up soon`) } score += di.lw * 1.5 }
      if (mode === 'reset') score += di.level / 10
      if (d.id === user) notes.push('Your club')
      out.push({ to: d, replaces: inc, score, notes, terms: contractFor(p, d, mode === 'minutes', year, O(p)) })
    }
    const best = out.sort((a, b) => b.score - a.score).slice(0, 3)
    // Fewer than three that fit? Top up from the next tier, marked as such.
    if (best.length < 3 && fallback) {
      const more = options(p, from, fallback.filter(t => !pool.includes(t)), mode).slice(0, 3 - best.length)
      for (const m of more) m.notes.unshift('Not a five-star club, but a big step up')
      best.push(...more)
    }
    return best
  }

  const out: TransferSuggestion[] = []
  const add = (s: Omit<TransferSuggestion, 'score'>, base: number) => {
    // Stars need at least one five-star club; the next tier only tops the list up.
    if (!s.options.length || ((s.kind === 'lastshot' || s.kind === 'outgrown') && !elite.includes(s.options[0].to))) return
    out.push({ ...s, score: base + s.options[0].score }) }
  const leagueYears = (p: Player, t: Team) => { const y = yearsAt(p); return y >= 4 ? `${y.toFixed(0)} years at ${t.name}, all in ${lg(t.league)}` : null }

  // 1. Superstars who've been at a club for years without the Champions League, at or past their peak.
  for (const t of clubs) {
    const ci = info.get(t.id)!
    for (const p of t.players) {
      if (O(p) < 86 || p.age < 26 || p.age > 31 || skip(p, t)) continue
      const years = yearsAt(p); if (!(years >= 2.5)) continue
      const seasonsThere = (ucl?.seasons ?? []).filter(s => +s.slice(0, 4) >= p.joined.getUTCFullYear() - (p.joined.getUTCMonth() < 6 ? 1 : 0))
      if (seasonsThere.some(s => uclDepth(t.id, s) === 6)) continue
      const v = verdicts.get(p.id); if (!v || v.z < -0.8 || ci.lw < 0.45) continue
      add({ kind: 'lastshot', p, from: t, options: options(p, t, elite, 'lastshot'), reasons: [
        `${years.toFixed(0)} years at ${t.name} (since ${p.joined.getUTCFullYear()}), no Champions League in the season${seasonsThere.length === 1 ? '' : 's'} tracked here (${seasonsThere.length > 1 ? `${seasonsThere[0]}–${seasonsThere[seasonsThere.length - 1]}` : seasonsThere[0] ?? season})`,
        `${t.name} ${uclText(t.id)} in ${season}${ci.pos ? `, ${ctx ? 'finished' : 'are'} ${ord(ci.pos)} in the league` : ''}`,
        `${p.age} now: if he's going to win it, the next two or three seasons are the window`,
        `${perfLine(p)}, ${zText(v)}`,
      ] }, (O(p) - 86) * 1.5 + (years - 2.5) * 0.5)
    }
  }

  // 2. Stars and top prospects who have outgrown their club.
  for (const t of clubs) {
    const ci = info.get(t.id)!
    for (const p of t.players) {
      if (O(p) < 85 || p.age > 31 || skip(p, t)) continue
      const v = verdicts.get(p.id); if (!v || v.z < -0.3) continue
      const above = O(p) - ci.xiAvg, weakLeague = ci.lw <= 0.45, struggling = ci.played >= 10 && ci.pos > 0 && ci.ppg < 1.4
      // 8+ above his XI at a club that isn't five-star: he's outgrown it however well they did (Nico Paz at Como).
      const towering = above >= 8 && !elite.includes(t)
      const contending = !weakLeague && (ci.ppg >= 1.9 || (ci.pos > 0 && ci.pos <= 2))
      if (!towering && (contending || !(weakLeague || struggling || (above >= 6 && ci.ppg < 1.8)))) continue
      const ly = leagueYears(p, t)
      add({ kind: 'outgrown', p, from: t, options: options(p, t, elite, 'outgrown', nearElite), reasons: [
        `${O(p)} OVR at ${t.name}, ${above >= 1 ? `${above.toFixed(0)} above his XI's average (${ci.xiAvg.toFixed(0)})` : `whose XI averages ${ci.xiAvg.toFixed(0)}`}`,
        weakLeague ? `${lg(t.league)} is a weaker league (×${ci.lw})` : `${t.name} ${ctx ? 'finished' : 'are'} ${ci.pos ? ord(ci.pos) : 'mid-table'} with ${ci.ppg.toFixed(2)} pts/game${towering ? `, but at ${above.toFixed(0)} above the XI he's carrying them` : ''}`,
        `${perfLine(p)}, ${zText(v)}`,
        ...(ly ? [ly] : []),
        p.age <= 24 ? `Only ${p.age}: the right time to step up` : `${p.age}: in his prime`,
      ] }, 1 + (above >= 6 ? 1 : 0) + (towering ? 1.5 : 0))
    }
  }

  // 3. Big names not producing, with someone producing who could take the place.
  for (const d of big) {
    if (d.id === user) continue
    const di = info.get(d.id)!
    for (const star of di.xi) {
      const sv = verdicts.get(star.id); if (O(star) < 86 || !sv || sv.z > -0.6 || sv.apps < 15) continue
      const slotFam = fam(star.squadPos)
      let bestIn: { p: Player; score: number; from: Team } | null = null
      for (const t of clubs) { if (t.id === d.id || info.get(t.id)!.level >= di.level || isRival(t.name, d.name)) continue
        for (const c of t.players) { const cv = verdicts.get(c.id)
          if (!cv || cv.z < 0.8 || O(c) < O(star) - 7 || c.age > 30 || fam(c.pos) !== slotFam || skip(c, t)) continue
          const score = cv.z * 3 + (O(c) - O(star)) * 0.5 + (30 - c.age) * 0.1
          if (!bestIn || score > bestIn.score) bestIn = { p: c, score, from: t } } }
      if (!bestIn) continue
      const pool = clubs.filter(t => { const ti = info.get(t.id)!; return ti.lw >= 0.45 && ti.xiAvg <= O(star) - 2 && ti.xiAvg >= O(star) - 9 })
      const sl = lastLine(star.id), il = lastLine(bestIn.p.id)
      add({ kind: 'swap', p: star, from: d, incoming: bestIn.p, incomingFrom: bestIn.from, options: options(star, d, pool, 'reset'), reasons: [
        `${O(star)} OVR but ${zText(sv)}: ${sl ? `${pct(sl.avg)} avg, ${sl.goals} G, ${sl.assists} A in ${sl.apps} games` : ''}`,
        `${bestIn.p.name} (${bestIn.from.name}, ${O(bestIn.p)} OVR, ${bestIn.p.age}) is ${zText(verdicts.get(bestIn.p.id))}${il ? `: ${pct(il.avg)} avg, ${il.goals} G, ${il.assists} A in ${il.apps} games` : ''}`,
        `Both play ${baseSlot(star.squadPos)}; ${star.name} could reset somewhere he'd be one of the best players`,
      ] }, -sv.z * 2 + bestIn.score * 0.5)
    }
  }
  // Best first, superstars ahead; one suggestion per player; at most two leaving any one club; no club the first choice more than twice.
  const QUOTA: Record<TransferKind, number> = { lastshot: 10, outgrown: 6, breakout: 0, minutes: 0, swap: 3 }
  out.sort((a, b) => b.score - a.score)
  const seen = new Set<number>(), fromCount = new Map<number, number>(), destCount = new Map<number, number>(), kindCount = new Map<TransferKind, number>(), picked: TransferSuggestion[] = []
  for (const s of out) {
    // If the top club is already used twice, the next option moves up.
    const opts = s.options.filter(o => (destCount.get(o.to.id) ?? 0) < 2); if (!opts.length || ((s.kind === 'lastshot' || s.kind === 'outgrown') && !elite.includes(opts[0].to))) continue
    if (seen.has(s.p.id) || (s.incoming && seen.has(s.incoming.id)) || (kindCount.get(s.kind) ?? 0) >= QUOTA[s.kind] || (fromCount.get(s.from.id) ?? 0) >= 2) continue
    fromCount.set(s.from.id, (fromCount.get(s.from.id) ?? 0) + 1)
    const s2 = { ...s, options: [...opts, ...s.options.filter(o => !opts.includes(o))] }
    seen.add(s.p.id); if (s.incoming) seen.add(s.incoming.id); destCount.set(opts[0].to.id, (destCount.get(opts[0].to.id) ?? 0) + 1); kindCount.set(s.kind, (kindCount.get(s.kind) ?? 0) + 1); picked.push(s2)
    if (picked.length >= max) break
  }
  const order: TransferKind[] = ['lastshot', 'outgrown', 'breakout', 'minutes', 'swap']
  return picked.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.score - a.score)
}

export const LUA_FIND = `-- Live Editor may number players one off from the save file: match by ID and overall (an ID one off only on an exact overall).
-- "after" is his overall once the suggested rating change is made, so this works before or after the rating script.
local function scan(list)
  local players = LE.db:GetTable("players")
  local rec = players:GetFirstRecord()
  local function pick(id, ovr)
    local c = list[id]
    local function near(c, d) return c and not c.rec and (math.abs(ovr - c.from) <= d or (c.after and math.abs(ovr - c.after) <= d)) end
    if near(c, 1) then return c end
    for _, k in ipairs({ id - 1, id + 1 }) do
      c = list[k]
      if near(c, 0) then return c end
    end
  end
  while rec > 0 do
    local id = players:GetRecordFieldValue(rec, "playerid")
    local c = pick(id, players:GetRecordFieldValue(rec, "overallrating"))
    if c then c.rec = rec; c.id = id end
    rec = players:GetNextValidRecord()
  end
  return players
end
local function log(msg) if LOGGER then LOGGER:LogInfo(msg) else print(msg) end end`

/** A Live Editor Lua script: overall (attributes), potential and preferred position for the chosen players. */
export function luaScript(changes: { id: number; name: string; ovr: number; delta: number; potDelta: number; pos?: string }[], when: string): string {
  const rows = changes.map(c => `  [${c.id}] = { delta = ${c.delta}, pot = ${c.potDelta}, pos = ${c.pos ? POS_ID[c.pos] : -1}, name = ${JSON.stringify(c.name)}, from = ${c.ovr} },`).join('\n')
  return `-- FC Manager Companion: rating and position changes (${when})
-- Run in Live Editor with your career loaded: Lua Engine -> paste -> Execute. Back up your save first.
-- delta: every attribute moves by this much (so the overall moves about the same); overallrating is set too.
-- pot: potential change (never below the new overall). pos: position to put first in his list (-1 = unchanged);
-- his other positions are kept, in order, below it.
local changes = {
${rows}
}
local OUTFIELD = { "acceleration", "sprintspeed", "agility", "balance", "jumping", "stamina", "strength", "reactions",
  "aggression", "composure", "interceptions", "positioning", "vision", "ballcontrol", "crossing", "dribbling",
  "finishing", "freekickaccuracy", "headingaccuracy", "longpassing", "shortpassing", "defensiveawareness",
  "shotpower", "longshots", "standingtackle", "slidingtackle", "volleys", "curve", "penalties" }
local KEEPER = { "gkdiving", "gkhandling", "gkkicking", "gkreflexes", "gkpositioning", "reactions" }
local function clamp(v) if v < 1 then return 1 elseif v > 99 then return 99 end return v end
${LUA_FIND}

local players = scan(changes)
local done, wanted = 0, 0
for _, c in pairs(changes) do
  wanted = wanted + 1
  if c.rec then
    local rec = c.rec
    local ovr = players:GetRecordFieldValue(rec, "overallrating")
    local target = clamp(ovr + c.delta)
    if c.delta ~= 0 then
      local keeper = players:GetRecordFieldValue(rec, "preferredposition1") == 0
      for _, f in ipairs(keeper and KEEPER or OUTFIELD) do
        local v = players:GetRecordFieldValue(rec, f)
        if v then players:SetRecordFieldValue(rec, f, clamp(v + c.delta)) end
      end
      players:SetRecordFieldValue(rec, "overallrating", target)
    end
    local pot = players:GetRecordFieldValue(rec, "potential")
    local newpot = clamp(pot + c.pot)
    if newpot < target then newpot = target end
    if newpot ~= pot then players:SetRecordFieldValue(rec, "potential", newpot) end
    local note = ""
    if c.pos >= 0 then
      -- Put the new position on top and keep the rest of his list in order: if it was already listed it just moves
      -- up; if not, the others shift down one (only a full list of four loses its last entry).
      local F = { "preferredposition1", "preferredposition2", "preferredposition3", "preferredposition4" }
      local old, list = {}, { c.pos }
      for i, f in ipairs(F) do old[i] = players:GetRecordFieldValue(rec, f) end
      if old[1] ~= c.pos then
        for i = 1, 4 do
          local v = old[i]
          if v ~= nil and v >= 0 and v ~= c.pos and #list < 4 then list[#list + 1] = v end
        end
        for i, f in ipairs(F) do
          local v = list[i] or -1
          if v ~= old[i] then players:SetRecordFieldValue(rec, f, v) end
        end
        local function str(t) local o = {} for i = 1, 4 do if t[i] ~= nil and t[i] >= 0 then o[#o + 1] = tostring(t[i]) end end return table.concat(o, "/") end
        note = string.format(", positions %s -> %s", str(old), str(list))
      end
    end
    log(string.format("%s (%d): %d -> %d, potential %d -> %d%s", c.name, c.id, ovr, target, pot, newpot, note))
    done = done + 1
  end
end
log(string.format("Rating changes: %d of %d players changed", done, wanted))
for id, c in pairs(changes) do
  if not c.rec then log(string.format("Not found (or overall no longer %d): %s (%d)", c.from, c.name, id)) end
end
`
}

/** A Live Editor Lua script that makes the chosen moves with the given terms (TransferPlayer / LoanPlayer). */
export function transferLua(moves: { s: TransferSuggestion; d: Dest; t: Contract }[], when: string, adj: Map<number, number> = new Map()): string {
  const after = (p: Player) => p.ovr + (adj.get(p.id) ?? 0)
  const rows = moves.map(({ s, d, t }) => `  [${s.p.id}] = { name = ${JSON.stringify(s.p.name)}, from = ${s.p.ovr}, after = ${after(s.p)}, club = ${s.from.id}, clubname = ${JSON.stringify(s.from.name)}, to = ${d.to.id}, toname = ${JSON.stringify(d.to.name)}, loan = ${t.loan}, fee = ${Math.round(t.fee)}, wage = ${Math.round(t.wage)}, months = ${t.months} },`).join('\n')
  return `-- FC Manager Companion: transfers (${when})
-- Run in Live Editor with your career loaded: Lua Engine -> paste -> Execute. Back up your save first.
-- Moves go through straight away, even with the window shut. Edit the terms below if you like:
--   fee = transfer fee, wage = weekly wage (only used when the buying club is yours), months = contract length,
--   loan = true makes it a loan for "months" instead of a transfer.
-- A player is skipped if he's no longer at the club he was at when this was made.
local moves = {
${rows}
}
${LUA_FIND}

if TransferPlayer == nil then log("This Live Editor has no TransferPlayer function; nothing was moved.") return end
scan(moves)
local done, wanted = 0, 0
for _, m in pairs(moves) do
  wanted = wanted + 1
  if not m.rec then
    log(string.format("Not found (or overall no longer %d or %d): %s", m.from, m.after, m.name))
  else
    local club = GetTeamIdFromPlayerId(m.id)
    if club ~= m.club then
      log(string.format("Skipped %s: now at team %d, not %s", m.name, club, m.clubname))
    else
      if IsPlayerPresigned and IsPlayerPresigned(m.id) then DeletePresignedContract(m.id) end
      if IsPlayerLoanedOut and IsPlayerLoanedOut(m.id) then TerminateLoan(m.id) end
      if RemovePlayerFromLists then RemovePlayerFromLists(m.id) end
      if m.loan then
        LoanPlayer(m.id, m.to, m.months, -1, m.club)
        log(string.format("%s: loaned %s -> %s for %d months", m.name, m.clubname, m.toname, m.months))
      else
        TransferPlayer(m.id, m.to, m.fee, m.wage, m.months, m.club, -1)
        log(string.format("%s: %s -> %s, fee %d, wage %d, %d months", m.name, m.clubname, m.toname, m.fee, m.wage, m.months))
      end
      done = done + 1
    end
  end
end
log(string.format("Transfers: %d of %d done", done, wanted))
`
}
export { money }
