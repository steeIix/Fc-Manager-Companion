// Honours: every award and trophy of a career, per season, in one shape, with the styled badges used everywhere.
import { createContext, useMemo } from 'react'
import type { World } from './model'
import { awardsOf, useSeasons, seasonDone, type SeasonEntry } from './Seasons'
import { rowsOf, tableOf } from './season'
import { useLocks, locksVersion } from './locks'

export type HonourStyle = 'gold' | 'uefa' | 'league' | 'trophy' | 'silver'
export interface Honour {
  season: string; title: string; scope?: string; style: HonourStyle; value?: string
  /** Race not over yet: he (or they) lead it, but it isn't awarded. */
  pending: boolean
  pid?: number; team: number; manager?: string; rank: number
}
const COUNTRY = /^(England|Spain|Italy|Germany|France|Holland|Portugal|Belgium|Turkey|Scotland|Austria|Switzerland|Denmark|Norway|Sweden|Poland|Argentina|Brazil|USA|Saudi Arabia|Rep\. Ireland|Romania|Korea|China|Japan|Mexico|Czechia|Croatia|Greece|Ukraine)\s+/
/** "England Premier League (1)" → "Premier League"; "UEFA Champions League" → "Champions League". */
const short = (n: string) => { const s = n.replace(/^UEFA /, '').replace(/\s*\(\d\)$/, ''), t = s.replace(COUNTRY, ''); return /^\d?\.?\s*\w+$/.test(t) && t.length < 4 ? s : t }

/** Every honour of one season: individual awards (with the player) and team trophies (with the club and competition). */
export function seasonHonours(e: SeasonEntry): { list: Honour[]; teamComp: Map<Honour, number | undefined> } {
  const a = awardsOf(e), list: Honour[] = [], teamComp = new Map<Honour, number | undefined>(), live = e.live && !seasonDone(e)
  const ind = (r: { pid: number; team: number; value: string } | undefined, title: string, style: HonourStyle, rank: number, pending: boolean, scope?: string, value?: string) => {
    if (r) list.push({ season: e.key, title, scope, style, value: value ?? r.value, pending, pid: r.pid, team: r.team, rank }) }
  ind(a.ballon[0], "Ballon d'Or", 'gold', 100, live && !a.ballonLocked, undefined, a.ballon[0]?.value && a.ballon[0].value !== '–' ? `${a.ballon[0].value} pts` : '')
  ind(a.kopa[0], 'Kopa Trophy', 'gold', 82, live, undefined, `${a.kopa[0]?.value} pts`)
  ind(a.yashin[0], 'Yashin Trophy', 'gold', 82, live, undefined, a.yashin[0]?.value.split(' ·')[0])
  ind(a.muller[0], 'Gerd Müller Trophy', 'gold', 80, live, undefined, `${a.muller[0]?.value} goals`)
  if (a.cruyff[0]) list.push({ season: e.key, title: 'Coach of the Year', style: 'gold', pending: live, team: a.cruyff[0].team, manager: a.cruyff[0].manager, rank: 79 })
  if (a.club[0]) list.push({ season: e.key, title: 'Club of the Year', style: 'gold', pending: live, team: a.club[0].team, rank: 79 })
  for (const l of a.leagues) { const sc = short(l.comp.name), pend = !l.finished
    ind(l.pots[0], 'Player of the Season', 'league', 72, pend, sc, `${l.pots[0]?.value} avg`)
    ind(l.boot[0], 'Golden Boot', 'league', 70, pend, sc, `${l.boot[0]?.value} goals`)
    ind(l.playmaker[0], 'Playmaker', 'league', 64, pend, sc, `${l.playmaker[0]?.value} assists`)
    ind(l.glove[0], 'Golden Glove', 'league', 64, pend, sc, `${l.glove[0]?.value} clean sheets`)
    ind(l.young[0], 'Young Player of the Season', 'league', 62, pend, sc, `${l.young[0]?.value} avg`) }
  for (const c of a.europe) { const sc = short(c.comp.name), pend = !c.final, w = c.comp.name === 'UEFA Champions League' ? 6 : 0
    ind(c.best[0], 'Player of the Competition', 'uefa', 70 + w, pend, sc, `${c.best[0]?.value} avg`)
    ind(c.boot[0], 'Top scorer', 'uefa', 66 + w, pend, sc, `${c.boot[0]?.value} goals`)
    ind(c.playmaker[0], 'Top assists', 'uefa', 60 + w, pend, sc, `${c.playmaker[0]?.value} assists`)
    ind(c.glove[0], 'Golden Glove', 'uefa', 60 + w, pend, sc, `${c.glove[0]?.value} clean sheets`)
    ind(c.young[0], 'Young Player', 'uefa', 58 + w, pend, sc, `${c.young[0]?.value} avg`) }
  // Team trophies: finished league titles and played finals.
  for (const t of e.rec.tables) { const rows = tableOf(e.rec, t.league), n = rows.length
    if (!n || !rows.every(r => r.p === (n - 1) * 2) || /Women|WSL|Femenin|Frauen|Fémin|NWSL/i.test(t.name)) continue
    const h: Honour = { season: e.key, title: 'League champions', scope: short(t.name), style: 'trophy', pending: false, team: rows[0].team, value: `${rows[0].pts} pts`, rank: /\((2|3|4)\)$/.test(t.name) ? 55 : 90 }
    list.push(h); teamComp.set(h, e.rec.comps.find(c => c.kind === 'league' && c.leagueId === t.league)?.id) }
  const comps = new Map(e.rec.comps.map(c => [c.id, c]))
  for (const f of e.rec.finals) { const c = comps.get(f.comp); if (!c || /Women/i.test(c.name)) continue
    const big = c.name === 'UEFA Champions League' ? 95 : /Europa League/.test(c.name) ? 75 : /Conference/.test(c.name) ? 68 : c.kind === 'international' ? 92 : /Super ?Cup|Supercup|Supercoppa|Supercopa|Shield|Trophée/.test(c.name) ? 45 : 60
    const h: Honour = { season: e.key, title: 'Winners', scope: short(c.name), style: c.kind === 'continental' ? 'uefa' : 'trophy', pending: false, team: f.winner, value: `${f.score} in the final`, rank: big }
    list.push(h); teamComp.set(h, f.comp)
    const ru: Honour = { season: e.key, title: 'Runners-up', scope: short(c.name), style: 'silver', pending: false, team: f.runnerUp, value: `${f.score} in the final`, rank: big - 30 }
    list.push(ru); teamComp.set(ru, f.comp) }
  return { list, teamComp }
}

const cache = new WeakMap<SeasonEntry[], { v: number; m: Map<number, Honour[]> }>()
/** Per player: individual awards, plus team trophies he played a part in (appeared in that competition for that club). */
export function honoursByPlayer(seasons: SeasonEntry[]): Map<number, Honour[]> {
  const hit = cache.get(seasons); if (hit && hit.v === locksVersion()) return hit.m
  let m: Map<number, Honour[]>
  m = new Map(); const add = (pid: number, h: Honour) => { const l = m!.get(pid); l ? l.push(h) : m!.set(pid, [h]) }
  for (const e of seasons) {
    const { list, teamComp } = seasonHonours(e), rows = rowsOf(e.rec)
    for (const h of list) {
      if (h.pid != null) { add(h.pid, h); continue }
      if (h.style === 'silver' || h.manager || h.title === 'Club of the Year') continue
      const comp = teamComp.get(h); if (comp == null) continue
      const seen = new Set<number>(); for (const r of rows) if (r.team === h.team && r.comp === comp && r.apps > 0 && !seen.has(r.pid)) { seen.add(r.pid); add(r.pid, h) }
    }
  }
  for (const l of m.values()) l.sort((a, b) => b.season.localeCompare(a.season) || Number(a.pending) - Number(b.pending) || b.rank - a.rank)
  cache.set(seasons, { v: locksVersion(), m }); return m
}
export const HonoursCtx = createContext<Map<number, Honour[]>>(new Map())
export function useHonours(world: World, gameId?: string) {
  const seasons = useSeasons(world, gameId), lv = useLocks()
  return useMemo(() => { void lv; return honoursByPlayer(seasons) }, [seasons, lv])
}

/** A compact styled award: one line, coloured by kind (black and gold for the Ballon d'Or family, navy for Europe, gold plate for trophies). */
export function AwardBadge({ h, who, sub }: { h: Honour; who?: React.ReactNode; sub?: React.ReactNode }) {
  const icon = h.style === 'gold' ? '★' : h.style === 'trophy' || (h.style === 'uefa' && h.title === 'Winners') ? '🏆' : h.style === 'silver' ? '◐' : '●'
  return <span className={`award-badge ab-${h.style}` + (h.pending ? ' pending' : '')} title={`${h.pending ? 'In line: leading the race, not awarded until the season ends. ' : ''}${h.title}${h.scope ? ' · ' + h.scope : ''}`}>
    <span className="ab-icon">{icon}</span>
    <span className="ab-label">{h.pending ? 'In line · ' : ''}{h.title}{h.scope ? <em> · {h.scope}</em> : null}</span>
    {who && <b className="ab-who">{who}</b>}
    <small>{sub ?? h.value}{h.pending ? ' · #1 so far' : ''}</small>
  </span>
}
/** A small chip for tables: "Ballon d'Or 26/27". */
export function AwardChip({ h }: { h: Honour }) {
  const yr = h.season.replace(/^\d\d(\d\d)\/(\d\d)$/, '$1/$2')
  return <span className={`award-chip ab-${h.style}` + (h.pending ? ' pending' : '')} title={`${h.pending ? 'In line for ' : ''}${h.title}${h.scope ? ' · ' + h.scope : ''} · ${h.season}${h.pending ? ' (not yet awarded)' : ''}`}>{h.style === 'trophy' || h.style === 'uefa' && h.title === 'Winners' ? '🏆 ' : h.style === 'gold' ? '★ ' : ''}{h.title === 'Winners' || h.title === 'League champions' ? h.scope : h.title}{h.title !== 'Winners' && h.title !== 'League champions' && h.style !== 'gold' && h.scope ? ` (${h.scope})` : ''} {yr}{h.pending ? '?' : ''}</span>
}
export function HonoursProvider({ world, gameId, children }: { world: World; gameId?: string; children: React.ReactNode }) {
  const m = useHonours(world, gameId)
  return <HonoursCtx.Provider value={m}>{children}</HonoursCtx.Provider>
}
