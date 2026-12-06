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
export interface RatingSuggestion { p: Player; v: Verdict; delta: number; reasons: string[] }
export interface TransferSuggestion { kind: 'outgrown' | 'swap'; p: Player; from: Team; to: Team; replaces?: Player; incoming?: Player; score: number; reasons: string[] }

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

/** Players whose seasons say their rating is wrong: the strongest cases up and down, stars first. */
export function ratingSuggestions(world: World, verdicts: Map<number, Verdict>, ctx?: SimContext, minOvr = 78): { up: RatingSuggestion[]; down: RatingSuggestion[] } {
  const all: RatingSuggestion[] = []
  for (const v of verdicts.values()) {
    const p = world.playerById.get(v.pid); if (!p || p.isSpecial || p.gender || p.ovr < minOvr || v.apps < 15 || !v.lines[0] || p.name.startsWith('Unknown')) continue
    if (ctx && v.lines[0].season !== ctx.season) continue   // he has to have played the season in question
    const g = posGroup(p.pos), l0 = v.lines[0]
    // Young players have more room to grow; veterans' drops are more believable than their rises.
    let delta = v.delta
    if (delta > 0 && p.age >= 32) delta = Math.max(1, delta - 1)
    if (delta < 0 && p.age <= 23) delta = Math.min(-1, delta + 1)
    if (!delta) continue
    const reasons = [lineText(l0, g)]
    if (v.lines[1]) reasons.push(lineText(v.lines[1], g) + (Math.sign(v.lines[1].z) === Math.sign(v.z) ? ' (the same story)' : ''))
    reasons.push(`${Math.abs(l0.z) >= 1.5 ? 'Far' : 'Clearly'} ${v.z > 0 ? 'above' : 'below'} ${g === 'GK' ? 'keepers' : g === 'DEF' ? 'defenders' : g === 'MID' ? 'midfielders' : 'forwards'} rated ${p.ovr - 2}–${p.ovr + 2} (${v.z > 0 ? '+' : ''}${v.z.toFixed(1)} sd)`)
    if (l0.lw >= 0.75) reasons.push(`Done in one of the strongest leagues (${l0.league}, ×${l0.lw})`)
    else if (l0.lw <= 0.35) reasons.push(`${l0.league} is a weaker league (×${l0.lw}), so the change is kept modest`)
    if (p.age <= 22 && delta > 0) reasons.push(`Only ${p.age} (potential ${p.pot}): growth like this is believable`)
    if (p.age >= 32 && delta < 0) reasons.push(`${p.age} years old: decline fits`)
    all.push({ p, v, delta, reasons })
  }
  // Stars first (80+), and no more than four defenders/keepers so the list isn't all full-backs.
  const strength = (x: RatingSuggestion) => Math.abs(x.v.z) * (1 + (x.p.ovr - 75) / 20)
  const up: RatingSuggestion[] = []; let back = 0
  for (const x of all.filter(x => x.delta > 0 && x.p.ovr >= 80).sort((a, b) => strength(b) - strength(a))) {
    const g = posGroup(x.p.pos); if ((g === 'DEF' || g === 'GK') && back >= 4) continue
    if (g === 'DEF' || g === 'GK') back++; up.push(x); if (up.length >= 10) break }
  const down = all.filter(x => x.delta < 0 && x.p.ovr >= 82).sort((a, b) => strength(b) - strength(a)).slice(0, 5)
  return { up, down }
}

/** A club's level: its XI's average rating, league strength and current results. */
function clubInfo(t: Team, ctx?: SimContext) {
  const xi = t.players.filter(inXI), xiAvg = xi.length ? xi.reduce((s, p) => s + p.ovr, 0) / xi.length : t.ovr
  // Results from the season in question when we have them (its final table), else the open save's table.
  const rec = ctx?.table.get(t.id), played = rec?.played ?? t.played, pos = rec?.pos ?? t.tablePos
  const lw = leagueWeight(t.league), ppg = rec ? rec.ppg : t.played ? t.points / t.played : 1.3
  return { xi, xiAvg, lw, ppg, pos, played, level: xiAvg + 6 * lw + 2 * (ppg - 1.5) }
}
const ord = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || [11, 12, 13].includes(n % 100) ? 0 : n % 10]}`
const zText = (v?: Verdict) => !v ? 'no season stats' : v.z >= 1 ? 'performing well above his rating' : v.z >= 0.3 ? 'performing above his rating' : v.z > -0.3 ? 'performing to his rating' : v.z > -1 ? 'performing below his rating' : 'performing well below his rating'

/** Star moves worth considering: stars who've outgrown their club, and big names not producing with someone better waiting. */
export function transferSuggestions(world: World, verdicts: Map<number, Verdict>, ctx?: SimContext, max = 15): TransferSuggestion[] {
  const clubs = world.teams.filter(t => !t.isSpecial && !t.isYouth && !t.isFreeAgentPool && !t.gender && t.leagueId && t.players.length >= 15 && !WOMEN.test(t.league))
  const info = new Map(clubs.map(t => [t.id, clubInfo(t, ctx)]))
  // Only verdicts that include the season in question.
  if (ctx) verdicts = new Map([...verdicts].filter(([, v]) => v.lines[0]?.season === ctx.season))
  const big = clubs.filter(t => info.get(t.id)!.lw >= 0.65 && info.get(t.id)!.xiAvg >= 80)
  const user = world.career.clubId
  const out: TransferSuggestion[] = []
  const lastLine = (pid: number) => verdicts.get(pid)?.lines[0]
  const perfLine = (p: Player) => { const l = lastLine(p.id); return l ? `${l.season}: ${pct(l.avg)} avg, ${l.goals} G, ${l.assists} A in ${l.apps} games` : 'no stats this season' }

  // 1. Stars who have outgrown their club.
  for (const t of clubs) {
    const ci = info.get(t.id)!
    for (const p of t.players) {
      // Stars (85+), or 83+ prospects aged 23 and under.
      if (p.ovr < (p.age <= 23 ? 83 : 85) || p.age > 31 || p.isSpecial || t.id === user || p.onLoanFrom || p.name.startsWith('Unknown')) continue
      // Only on the evidence of his seasons, and only at a club that can't realistically win.
      const v = verdicts.get(p.id); if (!v || v.z < -0.3) continue
      const above = p.ovr - ci.xiAvg, weakLeague = ci.lw <= 0.45, struggling = ci.played >= 10 && ci.pos > 0 && ci.ppg < 1.4
      const contending = !weakLeague && (ci.ppg >= 1.9 || (ci.pos > 0 && ci.pos <= 2))
      if (contending || !(weakLeague || struggling || (above >= 6 && ci.ppg < 1.8))) continue
      // The best bigger club with a starter he'd clearly improve on.
      let best: { to: Team; inc: Player; score: number } | null = null
      for (const d of big) {
        if (d.id === t.id) continue
        const di = info.get(d.id)!; if (di.level < ci.level + 2 || di.xiAvg < p.ovr - 5) continue
        if (!(di.ppg >= 1.7 || (di.pos > 0 && di.pos <= 4))) continue   // a club that's competing
        for (const inc of di.xi) {
          if (!canPlay(p, inc.squadPos) || inc.ovr > p.ovr - 3) continue
          const iv = verdicts.get(inc.id), score = (p.ovr - inc.ovr) + (di.level - ci.level) / 3 + (v?.z ?? 0) * 2 - (iv?.z ?? 0) * 1.5
          if (!best || score > best.score) best = { to: d, inc, score }
        }
      }
      if (!best) continue
      const di = info.get(best.to.id)!
      out.push({ kind: 'outgrown', p, from: t, to: best.to, replaces: best.inc, score: best.score + (above >= 6 ? 2 : 0), reasons: [
        `${p.ovr} OVR at ${t.name}, ${above >= 1 ? `${above.toFixed(0)} above his XI's average (${ci.xiAvg.toFixed(0)})` : `whose XI averages ${ci.xiAvg.toFixed(0)}`}`,
        weakLeague ? `${t.league.replace(/\s*\(\d\)$/, '')} is a weaker league (×${ci.lw})` : struggling ? `${t.name} ${ctx ? `finished ${ord(ci.pos)}` : `are ${ord(ci.pos)}`} with ${ci.ppg.toFixed(2)} pts/game` : `${t.name}: ${ci.pos ? `${ctx ? 'finished ' : ''}${ord(ci.pos)}` : 'mid-table'}, ${ci.ppg.toFixed(2)} pts/game`,
        `${perfLine(p)}, ${zText(v)}`,
        `${best.to.name}${best.to.id === user ? ' (your club)' : ''} (${di.pos ? ord(di.pos) : '–'}, ${di.ppg.toFixed(2)} pts/game) start ${best.inc.name} at ${baseSlot(best.inc.squadPos)}: ${best.inc.ovr} OVR, ${zText(verdicts.get(best.inc.id))}`,
        p.age <= 24 ? `Only ${p.age}: the right time to step up` : `${p.age}: in his prime`,
      ] })
    }
  }

  // 2. Big names not producing, with someone producing who could take the place.
  for (const d of big) {
    if (d.id === user) continue
    const di = info.get(d.id)!
    for (const star of di.xi) {
      const sv = verdicts.get(star.id); if (star.ovr < 84 || !sv || sv.z > -0.6 || sv.apps < 15) continue
      const slot = star.squadPos
      let bestIn: { p: Player; score: number; from: Team } | null = null
      for (const t of clubs) { if (t.id === d.id || info.get(t.id)!.level >= di.level) continue
        for (const c of t.players) { const cv = verdicts.get(c.id)
          if (!cv || cv.z < 0.8 || c.ovr < star.ovr - 7 || c.age > 30 || !canPlay(c, slot) || c.isSpecial || t.id === user || c.name.startsWith('Unknown')) continue
          const score = cv.z * 3 + (c.ovr - star.ovr) * 0.5 + (30 - c.age) * 0.1
          if (!bestIn || score > bestIn.score) bestIn = { p: c, score, from: t } } }
      if (!bestIn) continue
      // Where the star could restart: a decent club where he'd be among the best.
      let dest: Team | null = null, dScore = -1e9
      for (const t of clubs) { const ti = info.get(t.id)!; if (t.id === d.id || ti.lw < 0.45 || ti.xiAvg > star.ovr - 2 || ti.xiAvg < star.ovr - 9) continue
        const s = ti.level + (t.players.some(x => inXI(x) && canPlay(star, x.squadPos) && x.ovr < star.ovr - 4) ? 3 : 0); if (s > dScore) { dScore = s; dest = t } }
      if (!dest) continue
      const sl = lastLine(star.id), il = lastLine(bestIn.p.id)
      out.push({ kind: 'swap', p: star, from: d, to: dest, incoming: bestIn.p, score: -sv.z * 3 + bestIn.score, reasons: [
        `${star.ovr} OVR but ${zText(sv)}: ${sl ? `${pct(sl.avg)} avg, ${sl.goals} G, ${sl.assists} A in ${sl.apps} games` : ''}`,
        `${bestIn.p.name} (${bestIn.from.name}, ${bestIn.p.ovr} OVR, ${bestIn.p.age}) is ${zText(verdicts.get(bestIn.p.id))}${il ? `: ${pct(il.avg)} avg, ${il.goals} G, ${il.assists} A in ${il.apps} games` : ''}`,
        `Both play ${baseSlot(slot)} for their clubs' shape`,
        `${star.name} could reset at ${dest.name} (${dest.league.replace(/\s*\(\d\)$/, '')}), where he'd be one of the best players`,
      ] })
    }
  }
  // Best first, one suggestion per player, no club used more than twice as a destination.
  out.sort((a, b) => b.score - a.score)
  const seen = new Set<number>(), destCount = new Map<number, number>(), picked: TransferSuggestion[] = []
  for (const s of out) {
    if (seen.has(s.p.id) || (s.incoming && seen.has(s.incoming.id)) || (destCount.get(s.to.id) ?? 0) >= 2) continue
    seen.add(s.p.id); if (s.incoming) seen.add(s.incoming.id); destCount.set(s.to.id, (destCount.get(s.to.id) ?? 0) + 1); picked.push(s)
    if (picked.length >= max) break
  }
  return picked
}

/** A Live Editor Lua script that moves the chosen players' attributes (and so their overall) by the given amounts. */
export function luaScript(changes: { id: number; name: string; ovr: number; delta: number }[], when: string): string {
  const rows = changes.map(c => `  [${c.id}] = { delta = ${c.delta}, name = ${JSON.stringify(c.name)}, from = ${c.ovr} },`).join('\n')
  return `-- FC Manager Companion: rating adjustments (generated ${when})
-- Run in Live Editor with your career loaded: Lua Engine -> paste -> Execute.
-- Back up your save first. Each listed player's attributes move by "delta" (1-99), which moves his overall
-- by about the same amount; overallrating is set too, and potential is raised if it would end up below it.
local changes = {
${rows}
}
local OUTFIELD = { "acceleration", "sprintspeed", "agility", "balance", "jumping", "stamina", "strength", "reactions",
  "aggression", "composure", "interceptions", "positioning", "vision", "ballcontrol", "crossing", "dribbling",
  "finishing", "freekickaccuracy", "headingaccuracy", "longpassing", "shortpassing", "defensiveawareness",
  "shotpower", "longshots", "standingtackle", "slidingtackle", "volleys", "curve", "penalties" }
local KEEPER = { "gkdiving", "gkhandling", "gkkicking", "gkreflexes", "gkpositioning", "reactions" }

local function clamp(v) if v < 1 then return 1 elseif v > 99 then return 99 end return v end
local function log(msg) if LOGGER then LOGGER:LogInfo(msg) else print(msg) end end

local players = LE.db:GetTable("players")
local rec = players:GetFirstRecord()
local done, wanted = 0, 0
for _ in pairs(changes) do wanted = wanted + 1 end
-- Match by player ID and his overall at the time of the suggestion (an ID one off is accepted only when the
-- overall matches exactly, in case Live Editor numbers players differently from the save file).
local function find(id, ovr)
  local c = changes[id]
  if c and math.abs(ovr - c.from) <= 1 and not c.done then return c end
  for _, k in ipairs({ id - 1, id + 1 }) do
    c = changes[k]
    if c and ovr == c.from and not c.done then return c end
  end
  return nil
end
while rec > 0 do
  local id = players:GetRecordFieldValue(rec, "playerid")
  local c = find(id, players:GetRecordFieldValue(rec, "overallrating"))
  if c then
    c.done = true
    local keeper = players:GetRecordFieldValue(rec, "preferredposition1") == 0
    for _, f in ipairs(keeper and KEEPER or OUTFIELD) do
      local v = players:GetRecordFieldValue(rec, f)
      if v then players:SetRecordFieldValue(rec, f, clamp(v + c.delta)) end
    end
    local ovr = players:GetRecordFieldValue(rec, "overallrating")
    local target = clamp(ovr + c.delta)
    players:SetRecordFieldValue(rec, "overallrating", target)
    local pot = players:GetRecordFieldValue(rec, "potential")
    if pot < target then players:SetRecordFieldValue(rec, "potential", target) end
    log(string.format("%s (%d): %d -> %d", c.name, id, ovr, target))
    done = done + 1
  end
  rec = players:GetNextValidRecord()
end
log(string.format("Rating adjustments: %d of %d players changed", done, wanted))
for id, c in pairs(changes) do
  if not c.done then log(string.format("Not found (or overall no longer %d): %s (%d)", c.from, c.name, id)) end
end
`
}
