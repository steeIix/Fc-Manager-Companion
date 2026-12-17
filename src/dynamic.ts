// Dynamic PlayStyles: read a player's season (goals, assists, rating, clean sheets, cards, games) together with his
// attributes, position and roles, and suggest PlayStyles and PlayStyles+ he has earned (or lost), plus a Live Editor
// script that writes them. Bits are FC 27's: trait1 / icontrait1 hold the 30 outfield PlayStyles, trait2 / icontrait2
// the keeper ones (bits 0–5) next to hidden traits we never touch. A PlayStyle+ is its bit in the icon field.

import type { Player } from './model'
import { rowsOf, type SeasonRec } from './season'
import { LUA_FIND } from './advisor'

export type PSState = 'none' | 'base' | 'plus'
export type Fam = 'GK' | 'CB' | 'FB' | 'DM' | 'CM' | 'AM' | 'W' | 'ST'
type Kind = 'goals' | 'creative' | 'passing' | 'defending' | 'physical' | 'control' | 'stamina' | 'keeper' | 'none'
export interface PSDef { key: string; name: string; field: 1 | 2; bit: number; group: string; fams: Fam[]; attrs: [string, number][]; base: number; plus: number; kind: Kind; minHeight?: number; skill?: number }

const ATT: Fam[] = ['ST', 'W', 'AM'], MIDS: Fam[] = ['CM', 'AM', 'DM'], OUT: Fam[] = ['CB', 'FB', 'DM', 'CM', 'AM', 'W', 'ST'], DEFS: Fam[] = ['CB', 'FB', 'DM']
const D = (key: string, name: string, field: 1 | 2, bit: number, group: string, fams: Fam[], attrs: [string, number][], base: number, plus: number, kind: Kind, extra: Partial<PSDef> = {}): PSDef =>
  ({ key, name, field, bit, group, fams, attrs, base, plus, kind, ...extra })

/** Every PlayStyle, with the positions it suits, the attributes it rests on (weighted) and the thresholds for it and its +. */
export const PLAYSTYLES: PSDef[] = [
  D('finesse', 'Finesse Shot', 1, 0, 'Shooting', ATT.concat('CM'), [['finishing', .5], ['curve', .5]], 80, 88, 'goals'),
  D('chip', 'Chip Shot', 1, 1, 'Shooting', ATT, [['finishing', .5], ['composure', .3], ['ballcontrol', .2]], 81, 89, 'goals'),
  D('power', 'Power Shot', 1, 2, 'Shooting', ATT.concat('CM'), [['shotpower', .55], ['longshots', .45]], 82, 90, 'goals'),
  D('deadball', 'Dead Ball', 1, 3, 'Shooting', OUT, [['freekickaccuracy', .6], ['curve', .4]], 80, 88, 'none'),
  D('header', 'Precision Header', 1, 4, 'Shooting', ['ST', 'CB', 'W', 'AM', 'CM'], [['headingaccuracy', .65], ['jumping', .35]], 80, 88, 'goals', { minHeight: 180 }),
  D('acrobatic', 'Acrobatic', 1, 5, 'Shooting', ATT, [['volleys', .5], ['agility', .3], ['finishing', .2]], 80, 88, 'goals'),
  D('lowdriven', 'Low Driven Shot', 1, 6, 'Shooting', ATT.concat('CM'), [['shotpower', .45], ['finishing', .35], ['longshots', .2]], 81, 89, 'goals'),
  D('gamechanger', 'Gamechanger', 1, 7, 'Shooting', ATT, [['curve', .3], ['finishing', .3], ['composure', .2], ['shotpower', .2]], 84, 91, 'goals'),
  D('incisive', 'Incisive Pass', 1, 8, 'Passing', ['AM', 'CM', 'W', 'ST', 'DM'], [['vision', .55], ['shortpassing', .45]], 82, 90, 'creative'),
  D('pinged', 'Pinged Pass', 1, 9, 'Passing', ['CM', 'DM', 'AM', 'CB', 'FB'], [['shortpassing', .5], ['longpassing', .5]], 80, 88, 'passing'),
  D('longball', 'Long Ball Pass', 1, 10, 'Passing', ['CB', 'DM', 'CM', 'FB'], [['longpassing', .7], ['vision', .3]], 80, 88, 'passing'),
  D('tikitaka', 'Tiki Taka', 1, 11, 'Passing', ['CM', 'AM', 'DM', 'W'], [['shortpassing', .45], ['ballcontrol', .3], ['composure', .25]], 82, 90, 'passing'),
  D('whipped', 'Whipped Pass', 1, 12, 'Passing', ['FB', 'W', 'CM', 'AM'], [['crossing', .65], ['curve', .35]], 80, 88, 'creative'),
  D('inventive', 'Inventive', 1, 13, 'Passing', ['AM', 'W', 'CM', 'ST'], [['vision', .4], ['dribbling', .3], ['agility', .3]], 83, 90, 'creative'),
  D('jockey', 'Jockey', 1, 14, 'Defending', ['FB', 'CB', 'DM'], [['defensiveawareness', .4], ['standingtackle', .35], ['agility', .25]], 79, 87, 'defending'),
  D('block', 'Block', 1, 15, 'Defending', ['CB', 'FB', 'DM'], [['defensiveawareness', .55], ['standingtackle', .45]], 81, 89, 'defending'),
  D('intercept', 'Intercept', 1, 16, 'Defending', DEFS.concat('CM'), [['interceptions', .65], ['defensiveawareness', .35]], 81, 89, 'defending'),
  D('anticipate', 'Anticipate', 1, 17, 'Defending', DEFS.concat('CM'), [['standingtackle', .6], ['reactions', .4]], 82, 90, 'defending'),
  D('slide', 'Slide Tackle', 1, 18, 'Defending', DEFS, [['slidingtackle', 1]], 81, 89, 'defending'),
  D('aerial', 'Aerial Fortress', 1, 19, 'Defending', ['CB', 'DM', 'ST'], [['headingaccuracy', .4], ['jumping', .35], ['strength', .25]], 80, 88, 'defending', { minHeight: 183 }),
  D('technical', 'Technical', 1, 20, 'Ball control', ['W', 'AM', 'ST', 'CM'], [['dribbling', .5], ['ballcontrol', .5]], 84, 91, 'control'),
  D('rapid', 'Rapid', 1, 21, 'Ball control', ['W', 'ST', 'FB', 'AM'], [['sprintspeed', .4], ['acceleration', .3], ['dribbling', .3]], 86, 92, 'control'),
  D('firsttouch', 'First Touch', 1, 22, 'Ball control', ATT.concat('CM'), [['ballcontrol', .6], ['composure', .4]], 84, 91, 'control'),
  D('trickster', 'Trickster', 1, 23, 'Ball control', ['W', 'AM', 'ST'], [['agility', .4], ['dribbling', .4], ['balance', .2]], 83, 90, 'control', { skill: 4 }),
  D('pressproven', 'Press Proven', 1, 24, 'Ball control', ['CM', 'DM', 'AM', 'CB', 'W'], [['ballcontrol', .4], ['composure', .4], ['balance', .2]], 82, 89, 'control'),
  D('quickstep', 'Quick Step', 1, 25, 'Physical', OUT, [['acceleration', 1]], 89, 94, 'control'),
  D('relentless', 'Relentless', 1, 26, 'Physical', OUT, [['stamina', 1]], 87, 93, 'stamina'),
  D('longthrow', 'Long Throw', 1, 27, 'Physical', ['FB'], [['strength', .6], ['longpassing', .4]], 80, 88, 'none'),
  D('bruiser', 'Bruiser', 1, 28, 'Physical', OUT, [['strength', .6], ['aggression', .4]], 84, 91, 'physical'),
  D('enforcer', 'Enforcer', 1, 29, 'Physical', ['CB', 'DM', 'FB', 'CM', 'ST'], [['strength', .45], ['aggression', .35], ['standingtackle', .2]], 84, 91, 'physical'),
  D('farthrow', 'Far Throw', 2, 0, 'Goalkeeping', ['GK'], [['gkkicking', .6], ['strength', .4]], 78, 86, 'keeper'),
  D('footwork', 'Footwork', 2, 1, 'Goalkeeping', ['GK'], [['gkreflexes', .6], ['gkdiving', .4]], 84, 90, 'keeper'),
  D('crossclaimer', 'Cross Claimer', 2, 2, 'Goalkeeping', ['GK'], [['gkhandling', .6], ['jumping', .4]], 80, 88, 'keeper'),
  D('rushout', 'Rush Out', 2, 3, 'Goalkeeping', ['GK'], [['gkpositioning', .5], ['acceleration', .3], ['reactions', .2]], 80, 88, 'keeper'),
  D('farreach', 'Far Reach', 2, 4, 'Goalkeeping', ['GK'], [['gkdiving', .7], ['gkreflexes', .3]], 84, 90, 'keeper', { minHeight: 188 }),
  D('deflector', 'Deflector', 2, 5, 'Goalkeeping', ['GK'], [['gkreflexes', .5], ['gkhandling', .5]], 84, 90, 'keeper'),
]
export const PS_BY_KEY = new Map(PLAYSTYLES.map(d => [d.key, d]))

const FAM: Record<string, Fam> = { GK: 'GK', CB: 'CB', SW: 'CB', RB: 'FB', LB: 'FB', RWB: 'FB', LWB: 'FB', CDM: 'DM', CM: 'CM', CAM: 'AM', RM: 'W', LM: 'W', RW: 'W', LW: 'W', ST: 'ST', CF: 'ST', RF: 'ST', LF: 'ST' }
export const famOf = (pos: string): Fam => FAM[pos] ?? 'CM'

/** What a season looks like for one player: club competitions combined. */
export interface PSSeason { apps: number; goals: number; assists: number; cs: number; cards: number; avg: number; rated: number }
export function seasonStatsOf(rec: SeasonRec): Map<number, PSSeason> {
  const comps = new Map(rec.comps.map(c => [c.id, c])), out = new Map<number, PSSeason & { rsum: number }>()
  for (const r of rowsOf(rec)) { const c = comps.get(r.comp); if (!c || c.kind === 'international') continue
    const a = out.get(r.pid) ?? out.set(r.pid, { apps: 0, goals: 0, assists: 0, cs: 0, cards: 0, avg: 0, rated: 0, rsum: 0 }).get(r.pid)!
    a.apps += r.apps; a.goals += r.goals; a.assists += r.assists; a.cs += r.cs; a.cards += r.yellows + 2 * r.reds; a.rsum += r.rsum; a.rated += r.rated }
  for (const a of out.values()) a.avg = a.rated ? a.rsum / a.rated / 10 : 0
  return out
}

/** Per-game output expected from each position: what "a lot" means for a striker is not what it means for a centre-back. */
const EXPECT_G: Record<Fam, number> = { ST: 0.5, W: 0.33, AM: 0.3, CM: 0.13, DM: 0.06, FB: 0.05, CB: 0.06, GK: 0 }
const EXPECT_A: Record<Fam, number> = { ST: 0.15, W: 0.22, AM: 0.25, CM: 0.15, DM: 0.08, FB: 0.12, CB: 0.03, GK: 0 }

// Roles that point at particular PlayStyles (+1, or +2 at ++).
const ROLE_HINTS: [RegExp, string[]][] = [
  [/Poacher/, ['finesse', 'lowdriven', 'firsttouch', 'acrobatic']], [/Target Forward/, ['header', 'power', 'bruiser', 'aerial']],
  [/Advanced Forward/, ['rapid', 'quickstep', 'lowdriven', 'finesse']], [/False Nine/, ['incisive', 'tikitaka', 'technical', 'firsttouch']],
  [/Inside Forward/, ['finesse', 'trickster', 'technical', 'gamechanger']], [/^Winger/, ['rapid', 'whipped', 'quickstep', 'trickster']],
  [/Wide Playmaker|Playmaker|Classic Ten/, ['incisive', 'inventive', 'tikitaka', 'pinged']], [/Shadow Striker/, ['finesse', 'firsttouch', 'lowdriven']],
  [/Half-Winger|Wide Midfielder/, ['whipped', 'relentless', 'pressproven']], [/Box-to-Box|Box Crasher/, ['relentless', 'pressproven', 'power', 'intercept']],
  [/Deep-Lying Playmaker/, ['pinged', 'longball', 'tikitaka', 'pressproven']], [/Holding|Centre-Half/, ['intercept', 'block', 'anticipate', 'enforcer']],
  [/Stopper/, ['bruiser', 'slide', 'aerial', 'enforcer']], [/Ball-Playing Defender/, ['longball', 'pinged', 'pressproven']], [/^Defender/, ['block', 'aerial', 'anticipate']],
  [/Wide Back|Fullback|Falseback/, ['jockey', 'block', 'intercept', 'pinged']], [/Wingback|Attacking Wingback|Inverted Wingback/, ['whipped', 'relentless', 'rapid']],
  [/Sweeper Keeper/, ['rushout', 'footwork']], [/Ball-Playing Keeper/, ['farthrow', 'rushout']], [/^Goalkeeper/, ['deflector', 'crossclaimer']],
]

export interface PSEval { def: PSDef; current: PSState; earned: PSState; score: number; attr: number; boost: number; reasons: string[] }
export interface PSSuggestion extends PSEval { to: PSState; change: 'add' | 'upgrade' | 'add+' | 'downgrade' | 'remove' }

export const stateOf = (p: Player, d: PSDef): PSState => {
  const t = d.field === 1 ? p.ps.t1 : p.ps.t2, i = d.field === 1 ? p.ps.i1 : p.ps.i2
  return (i >> d.bit) & 1 ? 'plus' : (t >> d.bit) & 1 ? 'base' : 'none'
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/**
 * Score every PlayStyle for him. Attribute level (weighted) + a season boost (−3…+5) from the stat that PlayStyle is
 * about, judged against what his position usually produces, + role hints. Earned at the threshold; + at the higher one
 * (and only for 80+ players).
 */
export function evaluate(p: Player, s: PSSeason | undefined, z = 0): PSEval[] {
  const fam = famOf(p.pos), alt = new Set(p.positions.map(famOf)), roles = p.roles ?? []
  const has = s && s.apps >= 10
  const gpg = has ? s.goals / s.apps : 0, apg = has ? s.assists / s.apps : 0, csr = has ? s.cs / s.apps : 0, cpg = has ? s.cards / s.apps : 0, avg = has && s.rated >= 5 ? s.avg : 0
  const out: PSEval[] = []
  for (const d of PLAYSTYLES) {
    const current = stateOf(p, d)
    const fits = d.fams.includes(fam) || d.fams.some(f => alt.has(f))
    if (!fits && current === 'none') continue
    if ((fam === 'GK') !== (d.field === 2)) { if (current === 'none') continue }
    const attr = d.attrs.reduce((t, [k, w]) => t + (p.attrs[k] ?? 0) * w, 0)
    const reasons = [d.attrs.map(([k]) => `${k.replace('accuracy', '').replace('defensiveawareness', 'def. awareness').replace('standingtackle', 'standing tackle').replace('slidingtackle', 'sliding tackle').replace('sprintspeed', 'sprint speed').replace('ballcontrol', 'ball control').replace('shortpassing', 'short passing').replace('longpassing', 'long passing').replace('shotpower', 'shot power').replace('longshots', 'long shots').replace(/^gk/, 'GK ')} ${p.attrs[k]}`).join(', ')]
    let boost = 0
    if (has) {
      switch (d.kind) {
        case 'goals': { const e = EXPECT_G[fam] || 0.1; boost = clamp((gpg / e - 1) * 3, -3, 5); reasons.push(`${s!.goals} goals in ${s!.apps} (${gpg.toFixed(2)}/game; a typical ${p.pos} ${e.toFixed(2)})`); break }
        case 'creative': { const e = EXPECT_A[fam] || 0.08; boost = clamp((apg / e - 1) * 3, -3, 5); reasons.push(`${s!.assists} assists in ${s!.apps} (${apg.toFixed(2)}/game; a typical ${p.pos} ${e.toFixed(2)})`); break }
        case 'passing': if (avg) { boost = clamp((avg - 7.0) * 5 + (apg / (EXPECT_A[fam] || 0.08) - 1), -3, 5); reasons.push(`${avg.toFixed(2)} average rating, ${s!.assists} assists`) } break
        case 'defending': { boost = clamp((csr - 0.33) * 10 + (avg ? (avg - 7.0) * 4 : 0), -3, 5); reasons.push(`${s!.cs} clean sheets in ${s!.apps} (${Math.round(csr * 100)}%)${avg ? `, ${avg.toFixed(2)} average` : ''}`); break }
        case 'physical': { boost = clamp((cpg - 0.15) * 12 + (avg ? (avg - 7.0) * 3 : 0), -3, 4); reasons.push(`${s!.cards} card points in ${s!.apps}${avg ? `, ${avg.toFixed(2)} average` : ''}`); break }
        case 'control': if (avg) { boost = clamp((avg - 7.0) * 5, -3, 5); reasons.push(`${avg.toFixed(2)} average rating`) } break
        case 'stamina': { boost = s!.apps >= 50 ? 3 : s!.apps >= 42 ? 1.5 : s!.apps < 25 ? -2 : 0; reasons.push(`${s!.apps} games`); break }
        case 'keeper': { boost = clamp((csr - 0.33) * 10 + (avg ? (avg - 6.9) * 4 : 0), -3, 5); reasons.push(`${s!.cs} clean sheets in ${s!.apps}${avg ? `, ${avg.toFixed(2)} average` : ''}`); break }
      }
      boost += clamp(z * 0.6, -1.5, 2)   // a stand-out (or poor) season overall, against players rated like him
    }
    let role = 0
    for (const r of roles) for (const [re, keys] of ROLE_HINTS) if (re.test(r.name) && keys.includes(d.key)) role = Math.max(role, r.level === '++' ? 2 : 1)
    if (role) reasons.push(`Suits his ${roles.filter(r => ROLE_HINTS.some(([re, keys]) => re.test(r.name) && keys.includes(d.key))).map(r => r.name + r.level).join(', ')} role`)
    let score = attr + boost + role
    if (!fits) score -= 4
    if (d.minHeight && p.height < d.minHeight) score -= (d.minHeight - p.height) * 0.5
    if (d.skill && p.skill < d.skill) score -= 3
    // Earned on the season's evidence: the attributes have to be close (a gate), and the season has to back it up.
    // Without a season (under 10 games) only a clear attribute case counts, and never a +.
    let earned: PSState = 'none'
    if (has && d.kind !== 'none') {
      if (score >= d.base && attr >= d.base - 4 && boost >= 1) earned = 'base'
      if (score >= d.plus && attr >= d.plus - 3 && boost >= 2.5 && p.ovr >= 80) earned = 'plus'
    } else if (score >= d.base + 3) earned = 'base'
    out.push({ def: d, current, earned, score: Math.round(score * 10) / 10, attr: Math.round(attr * 10) / 10, boost: Math.round(boost * 10) / 10, reasons })
  }
  return out
}

/** How many he should carry at his level: PlayStyles in all, and how many of them can be +. */
export const capsFor = (ovr: number) => ({ total: ovr >= 88 ? 9 : ovr >= 84 ? 8 : ovr >= 80 ? 7 : ovr >= 75 ? 5 : 4, plus: ovr >= 90 ? 3 : ovr >= 85 ? 2 : ovr >= 80 ? 1 : 0 })

/** Changes worth making: adds and upgrades he's earned (strongest first, within his caps); downgrades and removals he hasn't backed up. */
export function suggest(p: Player, evals: PSEval[], withStats: boolean, perSeason = 3): PSSuggestion[] {
  const caps = capsFor(p.ovr), out: PSSuggestion[] = []
  let gains = 0   // at most a few new PlayStyles or upgrades from one season
  let total = evals.filter(e => e.current !== 'none').length, plus = evals.filter(e => e.current === 'plus').length
  const margin = (e: PSEval, lvl: number) => e.score - lvl
  // Upgrades first (the clearest cases), then adds.
  for (const e of evals.filter(e => e.current === 'base' && e.earned === 'plus').sort((a, b) => margin(b, b.def.plus) - margin(a, a.def.plus))) {
    if (plus >= caps.plus || gains >= perSeason) break; plus++; gains++; out.push({ ...e, to: 'plus', change: 'upgrade' }) }
  for (const e of evals.filter(e => e.current === 'none' && e.earned !== 'none').sort((a, b) => margin(b, b.def.base) - margin(a, a.def.base))) {
    if (total >= caps.total || gains >= perSeason) break; total++; gains++
    if (e.earned === 'plus' && plus < caps.plus) { plus++; out.push({ ...e, to: 'plus', change: 'add+' }) } else out.push({ ...e, to: 'base', change: 'add' }) }
  // Only on the evidence of a real season: a + he's well short of, or a PlayStyle he's far from.
  if (withStats) for (const e of evals) {
    if (e.current === 'plus' && e.score < e.def.plus - 5) out.push({ ...e, to: 'base', change: 'downgrade' })
    else if (e.current === 'base' && e.score < e.def.base - 8 && e.attr < e.def.base - 6 && e.boost < 0) out.push({ ...e, to: 'none', change: 'remove' })
  }
  return out
}

/** Live Editor script: for each player, the PlayStyles to set (none / PlayStyle / PlayStyle+). Hidden traits are left alone. */
export function playstylesLua(list: { p: Player; changes: { def: PSDef; to: PSState }[] }[], when: string): string {
  const rows = list.map(({ p, changes }) => `  [${p.id}] = { name = ${JSON.stringify(p.name)}, from = ${p.ovr}, set = { ${changes.map(c => `{ ${c.def.field}, ${c.def.bit}, "${c.to}" }`).join(', ')} } },`).join('\n')
  const names = PLAYSTYLES.map(d => `[${d.field * 100 + d.bit}] = ${JSON.stringify(d.name)}`).join(', ')
  return `-- FC Manager Companion: Dynamic PlayStyles (${when})
-- Run in Live Editor with your career loaded: Lua Engine -> paste -> Execute. Back up your save first.
-- Each entry: { field (1 = outfield, 2 = keeper), bit, state }. "base" = PlayStyle, "plus" = PlayStyle+, "none" = removed.
-- A PlayStyle+ lives in icontrait1/2, a PlayStyle in trait1/2 (same bit). Hidden traits in trait2 are never touched.
local changes = {
${rows}
}
local NAMES = { ${names} }
${LUA_FIND}

local function pow2(b) local v = 1 for _ = 1, b do v = v * 2 end return v end
local function has(v, b) return math.floor(v / pow2(b)) % 2 == 1 end
local function put(v, b, on)
  if on and not has(v, b) then return v + pow2(b) end
  if not on and has(v, b) then return v - pow2(b) end
  return v
end

local players = scan(changes)
local done, wanted = 0, 0
for _, c in pairs(changes) do
  wanted = wanted + 1
  if c.rec then
    local rec = c.rec
    local v = { players:GetRecordFieldValue(rec, "trait1"), players:GetRecordFieldValue(rec, "trait2"),
                players:GetRecordFieldValue(rec, "icontrait1"), players:GetRecordFieldValue(rec, "icontrait2") }
    local notes = {}
    for _, s in ipairs(c.set) do
      local f, b, st = s[1], s[2], s[3]
      v[f] = put(v[f], b, st == "base")          -- trait1/2: the PlayStyle
      v[f + 2] = put(v[f + 2], b, st == "plus")  -- icontrait1/2: the PlayStyle+
      notes[#notes + 1] = (NAMES[f * 100 + b] or ("bit " .. b)) .. (st == "plus" and "+" or st == "none" and " (removed)" or "")
    end
    players:SetRecordFieldValue(rec, "trait1", v[1]); players:SetRecordFieldValue(rec, "trait2", v[2])
    players:SetRecordFieldValue(rec, "icontrait1", v[3]); players:SetRecordFieldValue(rec, "icontrait2", v[4])
    log(string.format("%s (%d): %s", c.name, c.id, table.concat(notes, ", ")))
    done = done + 1
  end
end
log(string.format("PlayStyles: %d of %d players changed", done, wanted))
for id, c in pairs(changes) do
  if not c.rec then log(string.format("Not found (or overall no longer %d): %s (%d)", c.from, c.name, id)) end
end
`
}
