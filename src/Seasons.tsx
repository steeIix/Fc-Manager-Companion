// Seasons & awards: league tables, award races, the Ballon d'Or and the hall of fame, per stored season.
import { Fragment, useEffect, useMemo, useState } from 'react'
import { posGroup, fmtDate, type Player, type World } from './model'
import { allSnapshots, keyOf } from './snapshots'
import { avgOf, computeAwards, creditTournaments, BALLON, CUP_BONUS, LEAGUE_STRENGTH, leagueWeight, isCalendarLeague, calendarYear, recFromWorld, rowsOf, seasonKeyOf, shownAvg, tableOf, zoneOf, ZONE_LABEL, type Person, type Ranked, type SeasonAwards, type SeasonRec, type TeamRanked, type Zone, type CupAwards } from './season'
import { Logo } from './Logo'
import { lockFor, setLock, useLocks } from './locks'
import { unpackCups, played, type Cup } from './fc27comps'
import { seasonHonours, AwardBadge, AwardChip } from './Honours'

export interface SeasonEntry { key: string; rec: SeasonRec; people: Map<number, Person>; teams: Map<number, { name: string; league: string }>; live: boolean }

/** Every season of this game: stored seasons (one save each) plus the open save's season, live. */
export function useSeasons(world: World, gameId: string | undefined, refresh = 0): SeasonEntry[] {
  const [stored, setStored] = useState<SeasonEntry[]>([])
  useEffect(() => { let live = true
    if (gameId) allSnapshots(gameId).then(snaps => { if (!live) return
      setStored(snaps.filter(s => s.rec && (s.ver ?? 26) === world.version).map(s => ({ key: keyOf(s), rec: s.rec!, live: false,
        people: new Map(s.players.map(p => [p.id, { name: p.n, pos: p.pos, age: p.age, ovr: p.ovr, team: p.t }])),
        teams: new Map(s.teams.map(t => [t.id, { name: t.n, league: t.lg }])) }))) })
    return () => { live = false } }, [gameId, world, refresh])
  return useMemo(() => {
    const cur: SeasonEntry = { key: seasonKeyOf(world), rec: recFromWorld(world), live: true,
      people: new Map(world.players.map(p => [p.id, { name: p.name, pos: p.pos, age: p.age, ovr: p.ovr, team: p.teamId }])),
      teams: new Map(world.teams.map(t => [t.id, { name: t.name, league: t.league }])) }
    const byKey = new Map(stored.map(s => [s.key, s])); byKey.set(cur.key, cur)
    return creditTournaments([...byKey.values()].sort((a, b) => a.key.localeCompare(b.key)))
  }, [stored, world])
}
const awardCache = new WeakMap<SeasonRec, SeasonAwards>(), cupCache = new WeakMap<SeasonRec, Cup[]>()
export const cupsOf = (e: SeasonEntry) => { let c = cupCache.get(e.rec); if (!c) cupCache.set(e.rec, c = unpackCups(e.rec.cups)); return c }
/** 'played' with a winner, 'pending' when the final is drawn or still to come in a save that has the competition, else 'none'. */
export function finalStatus(e: SeasonEntry, comp: number): 'played' | 'pending' | 'none' {
  if (e.rec.finals.some(f => f.comp === comp)) return 'played'
  const c = cupsOf(e).find(x => x.comp === comp); return c ? 'pending' : 'none'
}
const lockedCache = new WeakMap<SeasonAwards, Map<string, SeasonAwards>>()
/** A season's awards; a podium you've locked in replaces the computed top of the Ballon d'Or. */
export const awardsOf = (e: SeasonEntry): SeasonAwards => {
  let a = awardCache.get(e.rec); if (!a) awardCache.set(e.rec, a = computeAwards(e.rec, e.people))
  const lk = lockFor(e.key); if (!lk?.length) return a
  const sig = lk.join(','), m = lockedCache.get(a) ?? lockedCache.set(a, new Map()).get(a)!
  let out = m.get(sig)
  if (!out) {
    const base = a
    const top: Ranked[] = lk.map(pid => { const r = base.ballon.find(b => b.pid === pid)
      return { ...(r ?? { pid, team: e.people.get(pid)?.team ?? -1, score: 0, value: '–', detail: [] }), locked: true } })
    out = { ...base, ballon: [...top, ...base.ballon.filter(b => !lk.includes(b.pid))], ballonLocked: true }
    m.set(sig, out)
  }
  return out
}

const Pos = ({ p }: { p: string }) => <span className={'pos ' + posGroup(p).toLowerCase()}>{p}</span>
function TeamCell({ id, e, world, size = 20 }: { id: number; e: SeasonEntry; world: World; size?: number }) {
  const t = world.teamById.get(id), name = e.teams.get(id)?.name ?? t?.name ?? `Club #${id}`
  return <span className="with-crest">{t ? <Logo team={t} size={size} /> : <span className="crest-ph" style={{ width: size, height: size }} />}<span>{name}</span></span>
}
const pName = (e: SeasonEntry, pid: number) => e.people.get(pid)?.name ?? `#${pid}`
/** A season is over once every league with player stats has played all its games (calendar-year leagues like Norway's don't count). */
export const seasonDone = (e: SeasonEntry) => done(e)
const done = (e: SeasonEntry) => {
  if (!e.live) return true
  const fin = (league: number) => { const r = tableOf(e.rec, league); return r.length > 0 && r.every(x => x.p === (r.length - 1) * 2) }
  const tracked = e.rec.comps.filter(c => c.kind === 'league' && c.leagueId != null && e.rec.tables.some(t => t.league === c.leagueId)).map(c => c.leagueId!)
  return tracked.length ? tracked.every(fin) : false   // no league stats yet: a summer save of a season that hasn't started
}

export function Seasons({ world, gameId, pick, openClub }: { world: World; gameId?: string; pick: (p: Player) => void; openClub: (id: number) => void }) {
  const seasons = useSeasons(world, gameId)
  useLocks()   // re-render when a Ballon d'Or podium is locked or unlocked
  const [key, setKey] = useState('')
  const [tab, setTab] = useState<'tables' | 'awards' | 'europe' | 'ballon' | 'fame'>('tables')
  const e = seasons.find(s => s.key === key) ?? seasons[seasons.length - 1]
  if (!e) return null
  const pickId = (pid: number) => { const p = world.playerById.get(pid); if (p) pick(p) }
  return <>
    <h1>Seasons & awards</h1>
    <p className="sub">One record per season of this career: final tables, award races and the Ballon d'Or. The open save's season updates live; earlier seasons come from the save you kept for each one.</p>
    <div className="season-chips">{seasons.map(s => <button key={s.key} className={s === e ? 'on' : ''} onClick={() => setKey(s.key)}>{s.key}{s.live ? <small>{done(s) ? 'current save' : 'in progress'}</small> : <small>stored</small>}</button>)}</div>
    <div className="seg club-tabs">{([['tables', 'League tables', ''], ['awards', 'League awards', ''], ['europe', 'European awards', 'tab-uefa'], ['ballon', "Ballon d'Or & trophies", 'tab-gold'], ['fame', 'Hall of fame', '']] as const).map(([k, l, c]) => <button key={k} className={(tab === k ? 'on ' : '') + c} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'tables' && <Tables e={e} world={world} openClub={openClub} />}
    {tab === 'awards' && <LeagueAwardsView e={e} world={world} pick={pickId} />}
    {tab === 'europe' && <EuropeAwards e={e} world={world} pick={pickId} />}
    {tab === 'ballon' && <Ballon e={e} world={world} pick={pickId} />}
    {tab === 'fame' && <Fame seasons={seasons} world={world} pick={pickId} />}
  </>
}

/** What a table position earns: next season's competition, promotion or relegation. */
const qualifies = (z: Zone, league: string) => {
  const lower = /\((2|3|4)\)$/.test(league) || /Championship|Segunda|Serie B|2\. Bundesliga|Ligue 2|League One|League Two/.test(league)
  return ({ champion: lower ? 'Promoted' : leagueWeight(league) >= 0.45 || /Belgium/.test(league) ? 'Champions League' : 'Champions League qualifying', ucl: 'Champions League', uclq: 'Champions League qualifying', uel: 'Europa League', uecl: 'Conference League', promo: 'Promoted', promoPO: 'Promotion play-offs', relegPO: 'Relegation play-off', releg: 'Relegated' } as Record<Zone, string>)[z]
}

// ---- League tables, styled like the game's: zone strip, form of the season, champion badge
/** Key players for a club in one competition: top scorer, creator, best-rated regular, keeper. */
export function keyPicks(e: SeasonEntry, team: number, comp?: number, fallback = true) {
  const rows = comp != null ? rowsOf(e.rec).filter(r => r.team === team && r.comp === comp) : []
  type Pick = { pid: number; label: string; stat: string }
  const picks: Pick[] = [], used = new Set<number>()
  const take = (list: typeof rows, label: string, stat: (r: typeof rows[number]) => string) => { const r = list.find(x => !used.has(x.pid)); if (r) { used.add(r.pid); picks.push({ pid: r.pid, label, stat: stat(r) }) } }
  if (rows.length) {
    const most = Math.max(...rows.map(r => r.apps)), regulars = rows.filter(r => r.apps >= most / 3)
    take(rows.filter(r => r.goals > 0).sort((a, b) => b.goals - a.goals || a.apps - b.apps), 'Top scorer', r => `${r.goals} goal${r.goals === 1 ? '' : 's'}`)
    take(rows.filter(r => r.assists > 0).sort((a, b) => b.assists - a.assists || a.apps - b.apps), 'Creator', r => `${r.assists} assist${r.assists === 1 ? '' : 's'}`)
    take(regulars.filter(r => r.rated).sort((a, b) => avgOf(b) - avgOf(a)), 'Best rated', r => `${shownAvg(r).toFixed(2)} avg`)
    take(rows.filter(r => posGroup(e.people.get(r.pid)?.pos ?? '') === 'GK').sort((a, b) => b.apps - a.apps), 'Keeper', r => `${r.cs} clean sheet${r.cs === 1 ? '' : 's'}`)
  } else if (fallback) {
    // No player stats for this competition: show the best-rated players instead.
    for (const [pid, p] of [...e.people].filter(([, p]) => p.team === team).sort((a, b) => (b[1].ovr ?? 0) - (a[1].ovr ?? 0)).slice(0, 4)) picks.push({ pid, label: p.pos, stat: `${p.ovr} OVR` })
  }
  return picks
}
export function KeyPick({ e, world, k }: { e: SeasonEntry; world: World; k: { pid: number; label: string; stat: string } }) {
  const ppl = e.people.get(k.pid)
  return <div className="kp"><span className="fame-label">{k.label}</span><b>{ppl?.name ?? world.playerById.get(k.pid)?.name ?? `#${k.pid}`}</b>{ppl && <span className="kp-pos">{ppl.pos}</span>}<small>{k.stat}</small></div>
}
/** A club's season at a glance: manager and 3–4 key players. */
function KeyPeople({ e, world, team, comp, openClub }: { e: SeasonEntry; world: World; team: number; comp?: number; openClub: (id: number) => void }) {
  const mgr = e.rec.managers.find(m => m[0] === team)?.[1], picks = keyPicks(e, team, comp)
  return <div className="key-people" onClick={ev => ev.stopPropagation()}>
    <div className="kp-mgr"><span className="fame-label">Manager</span><b>{mgr ?? '–'}</b></div>
    {picks.map(k => <KeyPick key={k.pid} e={e} world={world} k={k} />)}
    {!picks.length && <span className="dim small">No players on record for this club.</span>}
    {world.teamById.has(team) && <button className="link-btn kp-open" onClick={() => openClub(team)}>Club page →</button>}
  </div>
}

function Tables({ e, world, openClub }: { e: SeasonEntry; world: World; openClub: (id: number) => void }) {
  const leagues = e.rec.tables.filter(t => t.rows.length >= 10 * 7)
  const season = leagues.filter(l => !isCalendarLeague(l.name)), calendar = leagues.filter(l => isCalendarLeague(l.name))
  const userLeague = world.career.club?.leagueId
  const [lg, setLg] = useState<number>(-1)
  // Rows open into a small key-players strip; several can stay open at once to compare clubs.
  const [open, setOpen] = useState<Set<number>>(new Set())
  const toggle = (t: number) => setOpen(o => { const n = new Set(o); n.has(t) ? n.delete(t) : n.add(t); return n })
  const cur = leagues.find(l => l.league === lg) ?? leagues.find(l => l.league === userLeague) ?? season[0] ?? leagues[0]
  if (!cur) return <p className="dim">No league tables in this season's save.</p>
  const rows = tableOf(e.rec, cur.league), size = rows.length, finished = rows.every(r => r.p === (size - 1) * 2)
  const played = Math.max(0, ...rows.map(r => r.p)), cy = calendarYear(cur.name, e.rec.asOf, played, cur.live)
  const yearOf = (l: typeof leagues[number]) => calendarYear(l.name, e.rec.asOf, Math.max(0, ...tableOf(e.rec, l.league).map(r => r.p)), l.live)
  const zonesUsed = [...new Set(rows.map(r => zoneOf(cur.name, r.pos, size)).filter(Boolean))] as Zone[]
  const leagueComp = e.rec.comps.find(c => c.kind === 'league' && c.leagueId === cur.league)?.id
  return <>
    <div className="bar"><select value={cur.league} onChange={ev => setLg(+ev.target.value)} aria-label="League">
      <optgroup label={`${e.key} season`}>{season.map(l => <option key={l.league} value={l.league}>{l.name}</option>)}</optgroup>
      {calendar.length > 0 && <optgroup label="Calendar-year leagues">{calendar.map(l => <option key={l.league} value={l.league}>{l.name} · {yearOf(l)}</option>)}</optgroup>}</select>
      <button className="link-btn" onClick={() => setOpen(o => o.size ? new Set() : new Set(rows.map(r => r.team)))}>{open.size ? 'Close all' : 'Open all'}</button>
      <span className="count">{cy ? `${cy} season · ` : ''}{finished ? 'Final table' : played === 0 ? 'Not started yet' : `As it stands · ${played} of ${(size - 1) * 2} games`}</span></div>
    {cy && <p className="dim small" style={{ margin: '6px 0 0' }}>{cur.name.replace(/\s*\(\d\)$/, '')} plays a calendar year, so this is its {cy} season, not {e.key}. It counts towards Club and Coach of the Year once it's complete.{cur.live != null && cy < new Date(e.rec.asOf).getUTCFullYear() ? ` Its ${cy + 1} season ${cur.live ? `is ${cur.live} games in` : "hasn't started yet"}.` : ''}</p>}
    <div className="fc-table">
      <div className="fc-head"><span>Pos</span><span>Club</span><span>P</span><span>W</span><span>D</span><span>L</span><span className="hide-s">GF</span><span className="hide-s">GA</span><span>GD</span><span>Pts</span></div>
      {rows.map(r => { const z = zoneOf(cur.name, r.pos, size), user = r.team === world.career.clubId
        const isOpen = open.has(r.team)
        return <Fragment key={r.team}><div className={'fc-row' + (user ? ' user' : '') + (z ? ' z-' + z : '') + (isOpen ? ' open' : '')} onClick={() => toggle(r.team)} aria-expanded={isOpen}>
          <span className="fc-pos">{r.pos}</span><span className="fc-club"><span className="fc-chev">{isOpen ? '▾' : '▸'}</span><TeamCell id={r.team} e={e} world={world} />{r.pos === 1 && finished && z === 'champion' && <span className="champ-tag">Champions</span>}{z && <span className={'q-tag z-' + z + (finished ? '' : ' pending')} title={finished ? 'Qualified for' : 'As it stands'}>{qualifies(z, cur.name)}</span>}</span>
          <span>{r.p}</span><span>{r.w}</span><span>{r.d}</span><span>{r.l}</span><span className="hide-s">{r.gf}</span><span className="hide-s">{r.ga}</span><span>{r.gf - r.ga > 0 ? '+' : ''}{r.gf - r.ga}</span><span className="fc-pts">{r.pts}</span></div>
          {isOpen && <KeyPeople e={e} world={world} team={r.team} comp={leagueComp} openClub={openClub} />}</Fragment> })}
    </div>
    {zonesUsed.length > 0 && <div className="zone-legend">{zonesUsed.map(z => <span key={z} className={'z-' + z}><i />{ZONE_LABEL[z]}</span>)}</div>}
    <p className="dim small">{finished ? 'Tags show what each club qualified for.' : 'Tags show what each club would qualify for if the season ended today.'} Zones follow the usual real-world allocation for each league; UEFA's extra European Performance Spots and cup-winner places aren't modelled.</p>
  </>
}

// ---- Per-league award races
function Board({ title, list, e, world, pick, unit, note }: { title: string; list: Ranked[]; e: SeasonEntry; world: World; pick: (pid: number) => void; unit?: string; note?: string }) {
  const [w, ...rest] = list
  return <div className="award-card"><h3>{title}</h3>{note && <p className="dim small" style={{ margin: '-4px 0 8px' }}>{note}</p>}
    {!w ? <p className="dim">No one qualifies yet.</p> : <>
      <div className="award-winner" onClick={() => pick(w.pid)}><b className="aw-val">{w.value}<small>{unit}</small></b><div><strong>{pName(e, w.pid)}</strong><TeamCell id={w.team} e={e} world={world} size={16} /></div></div>
      <ol start={2}>{rest.slice(0, 4).map(r => <li key={r.pid} onClick={() => pick(r.pid)}><span>{pName(e, r.pid)}<small>{e.teams.get(r.team)?.name ?? world.teamById.get(r.team)?.name}</small></span><b>{r.value}</b></li>)}</ol>
    </>}</div>
}
function LeagueAwardsView({ e, world, pick }: { e: SeasonEntry; world: World; pick: (pid: number) => void }) {
  const a = awardsOf(e)
  const [lg, setLg] = useState(-1)
  const cur = a.leagues.find(l => l.leagueId === lg) ?? a.leagues.find(l => l.leagueId === world.career.club?.leagueId) ?? a.leagues[0]
  if (!cur) return <p className="dim">This season's save has no league stats (FC 27 keeps them only for its detailed simulation leagues, and clears them when a new season starts).</p>
  const live = e.live && !cur.finished
  return <>
    <div className="bar"><select value={cur.leagueId} onChange={ev => setLg(+ev.target.value)} aria-label="League">{a.leagues.map(l => <option key={l.leagueId} value={l.leagueId}>{l.comp.name}</option>)}</select><span className="count">{live ? 'Races as they stand' : 'Season awards'}</span></div>
    <div className="award-grid">
      <Board title="Player of the Season" list={cur.pots} e={e} world={world} pick={pick} unit=" avg" note="Best average match rating, at least half the league's games" />
      <Board title="Golden Boot" list={cur.boot} e={e} world={world} pick={pick} unit=" goals" />
      <Board title="Playmaker" list={cur.playmaker} e={e} world={world} pick={pick} unit=" assists" />
      <Board title="Golden Glove" list={cur.glove} e={e} world={world} pick={pick} unit=" clean sheets" />
      <Board title="Young Player of the Season" list={cur.young} e={e} world={world} pick={pick} unit=" avg" note="Under 21, best average rating" />
    </div>
  </>
}

// ---- European competitions: their own races, in UEFA colours
function EuropeAwards({ e, world, pick }: { e: SeasonEntry; world: World; pick: (pid: number) => void }) {
  const a = awardsOf(e), [sel, setSel] = useState(-1)
  if (!a.europe.length) return <div className="uefa-theme"><p>No European competition stats in this season's save.</p></div>
  const cur = a.europe.find(c => c.comp.id === sel) ?? a.europe[0]
  return <div className="uefa-theme">
    <div className="uefa-tabs">{a.europe.map(c => <button key={c.comp.id} className={c === cur ? 'on' : ''} onClick={() => setSel(c.comp.id)}>{c.comp.name.replace(/^UEFA /, '')}{c.comp.kind === 'international' ? ` ${parseInt(e.key) + 1}` : ''}</button>)}</div>
    <EuropeComp c={cur} e={e} world={world} pick={pick} />
  </div>
}
function EuropeComp({ c, e, world, pick }: { c: CupAwards; e: SeasonEntry; world: World; pick: (pid: number) => void }) {
  const st = finalStatus(e, c.comp.id), cup = cupsOf(e).find(x => x.comp === c.comp.id)
  const lastKo = cup && [...cup.stages].reverse().find(s => s.kind === 'knockout' && s.groups.some(g => g.rows.some(r => r.team >= 0)))
  const name = (id: number) => e.teams.get(id)?.name ?? world.teamById.get(id)?.name ?? 'TBD'
  return <>
    <div className="uefa-head"><span className="uefa-star">★</span><div><span className="arch-kicker">{e.key}</span><h2>{c.comp.name}</h2></div>
      <div className="uefa-final">{c.final ? <><span className="arch-kicker">Winners</span><b><TeamCell id={c.final.winner} e={e} world={world} size={22} /></b><small>Final: {name(c.final.winner)} {c.final.score} {name(c.final.runnerUp)}</small></>
        : st === 'pending' ? <><span className="arch-kicker">Final</span><b>Not played yet in this save</b>{lastKo && <small>Latest round: {lastKo.name}{lastKo.groups.length === 1 && lastKo.groups[0].rows.every(r => r.team >= 0) && !lastKo.groups[0].rows.some(played) ? ` · ${lastKo.groups[0].rows.map(r => name(r.team)).join(' v ')}` : ''}</small>}</>
        : <span className="dim">No final in this save</span>}</div></div>
    <div className="award-grid">
      <Board title="Player of the Competition" list={c.best} e={e} world={world} pick={pick} unit=" avg" note="Best average rating, at least half the most games played" />
      <Board title="Top scorer" list={c.boot} e={e} world={world} pick={pick} unit=" goals" />
      <Board title="Top assists" list={c.playmaker} e={e} world={world} pick={pick} unit=" assists" />
      <Board title="Golden Glove" list={c.glove} e={e} world={world} pick={pick} unit=" clean sheets" />
      <Board title="Young Player" list={c.young} e={e} world={world} pick={pick} unit=" avg" note="Under 21, best average rating" />
    </div>
  </>
}

// ---- Ballon d'Or and the other trophies: always black and gold
function TeamBoard({ title, list, e, world, coach }: { title: string; list: TeamRanked[]; e: SeasonEntry; world: World; coach?: boolean }) {
  const [w, ...rest] = list
  return <div className="award-card"><h3>{title}</h3>{!w ? <p className="dim">Not enough data yet.</p> : <>
    <div className="award-winner"><b className="aw-val">{w.score.toFixed(0)}<small> pts</small></b><div><strong>{coach ? w.manager : <TeamCell id={w.team} e={e} world={world} size={16} />}</strong>{coach ? <TeamCell id={w.team} e={e} world={world} size={16} /> : <small className="dim">{w.value}</small>}</div></div>
    {w.detail.length > 0 && <p className="dim small">{w.detail.join(' · ')}</p>}
    <ol start={2}>{rest.slice(0, 4).map(r => <li key={r.team}><span>{coach ? r.manager : e.teams.get(r.team)?.name ?? world.teamById.get(r.team)?.name}<small>{coach ? e.teams.get(r.team)?.name ?? world.teamById.get(r.team)?.name : r.value}</small></span><b>{r.score.toFixed(0)}</b></li>)}</ol></>}</div>
}
/** Set the Ballon d'Or podium yourself: pick 1st (and optionally 2nd and 3rd) from the race or any player, then lock it in. */
function BallonEditor({ e, a, close }: { e: SeasonEntry; a: SeasonAwards; close: () => void }) {
  const cur = a.ballonLocked ? a.ballon.filter(b => b.locked).map(b => b.pid) : a.ballon.slice(0, 3).map(b => b.pid)
  const [pod, setPod] = useState<(number | undefined)[]>([cur[0], cur[1], cur[2]])
  const [q, setQ] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const race = a.ballon.slice(0, 30).map(b => b.pid)
  const extra = pod.filter((p): p is number => p != null && !race.includes(p))
  const found = q.trim().length >= 2 ? [...e.people].filter(([, p]) => p.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : []
  const pts = (pid: number) => a.ballon.find(b => b.pid === pid)?.value
  const label = (pid: number) => `${pName(e, pid)}${e.teams.get(e.people.get(pid)?.team ?? -1) ? ` · ${e.teams.get(e.people.get(pid)!.team!)!.name}` : ''}${pts(pid) && pts(pid) !== '–' ? ` (${pts(pid)} pts)` : ''}`
  const setSlot = (i: number, pid: number | undefined) => setPod(o => { const n = o.slice(); n[i] = pid; return n.map((x, k) => k !== i && x === pid ? undefined : x) })
  const lock = async () => { setBusy(true); setErr('')
    try { await setLock(e.key, pod.filter((p): p is number => p != null)); close() } catch (x: any) { setErr(x.message || String(x)) } setBusy(false) }
  return <div className="ballon-edit">
    <p className="small">Choose the podium for {e.key}. Once locked in, it's the result everywhere: this page, the Hall of fame, player honours and the Sim desk.</p>
    {['Ballon d\'Or', '2nd', '3rd'].map((t, i) => <label key={i} className="be-slot"><span>{t}</span>
      <select value={pod[i] ?? ''} onChange={ev => setSlot(i, ev.target.value ? +ev.target.value : undefined)}>
        <option value="">{i === 0 ? 'Choose a player' : 'Not set'}</option>
        {[...race, ...extra].map(pid => <option key={pid} value={pid}>{label(pid)}</option>)}
      </select></label>)}
    <div className="be-search"><input placeholder="Someone not in the top 30? Search by name" value={q} onChange={ev => setQ(ev.target.value)} />
      {found.length > 0 && <ul>{found.map(([pid]) => <li key={pid}>{label(pid)} {[0, 1, 2].map(i => <button key={i} className="link-btn" onClick={() => { setSlot(i, pid); setQ('') }}>{i === 0 ? 'as winner' : i === 1 ? '2nd' : '3rd'}</button>)}</li>)}</ul>}</div>
    {err && <p className="err small">{err}</p>}
    <div className="bar"><button className="btn primary" disabled={busy || pod[0] == null} onClick={lock}>Lock in</button><button className="btn" onClick={close}>Cancel</button>
      {a.ballonLocked && <button className="link-btn be-reset" onClick={async () => { await setLock(e.key, null); close() }}>Back to the calculated result</button>}</div>
  </div>
}

function Ballon({ e, world, pick }: { e: SeasonEntry; world: World; pick: (pid: number) => void }) {
  useLocks()
  const a = awardsOf(e), [open, setOpen] = useState<number | null>(null), [editing, setEditing] = useState(false)
  if (!a.ballon.length) return <div className="gold-theme"><p>No player stats in this season's save yet.</p></div>
  const ucl = e.rec.comps.find(c => c.name === 'UEFA Champions League'), pending = ucl && finalStatus(e, ucl.id) === 'pending'
  return <div className="gold-theme"><div className="ballon-layout">
    <section className="ballon-list"><span className="arch-kicker">{e.key}</span><h2 className="ballon-h">Ballon d'Or {e.live && !done(e) && !a.ballonLocked ? '· the race' : ''}
        {!editing && <button className="ballon-edit-btn" title="Set the winners yourself" onClick={() => setEditing(true)}>✎ Edit</button>}</h2>
      {editing && <BallonEditor e={e} a={a} close={() => setEditing(false)} />}
      {pending && !a.ballonLocked && <p className="gold-note">The Champions League final isn't in this save yet, so its +{BALLON.ucl} isn't awarded. A save from after the final will add it.</p>}
      <details className="gold-how"><summary>How it's scored</summary>
        <p>Built competition by competition, so it rewards what he did and where: goals, assists and rating in each competition, weighted by how big it is and by how far his team went in it. A few individual awards come on top, kept small because the goals behind them already count. League strength by reputation:</p>
        <p className="strength">{LEAGUE_STRENGTH.map(([, w, label]) => <span key={label}><b>×{w}</b> {label}</span>)}<span><b>×0.22</b> other top flights</span></p>
        <ul>
          <li><b>In each competition</b>: {BALLON.goal} per goal + {BALLON.assist} per assist + {BALLON.rating} per game per rating point above 6.9 (3+ rated games) + clean sheets: {BALLON.defCs} each for defenders, {BALLON.gkCs} for keepers, {BALLON.dmCs} for holding midfielders. For defenders and holding midfielders the rating counts ×{BALLON.defRating}, since their game isn't goals.</li>
          <li><b>× how big it is</b>: World Cup ×{BALLON.worldCupRow}, Champions League ×{BALLON.uclRow}, Euro ×{BALLON.euroRow}, leagues × their strength, Europa League ×{BALLON.uelRow}, Conference League ×{BALLON.ueclRow}, major domestic cups ×{BALLON.majorCupRow} and league cups ×{BALLON.leagueCupRow} of the league's strength, super cups ×{BALLON.superCupRow}, qualifiers ×{BALLON.qualifierRow}.</li>
          <li><b>× how far his team went, winning included</b>: league champions ×{BALLON.leagueSuccess[0]}, 2nd ×{BALLON.leagueSuccess[1]}, 3rd–4th ×1, 5th–7th ×{BALLON.leagueSuccess[4]}, lower ×{BALLON.leagueSuccess[7]}. Cups and tournaments: won ×{BALLON.cupSuccess.won}, final ×{BALLON.cupSuccess.final}, semi-finals ×{BALLON.cupSuccess.semi}, quarter-finals ×1, last 16 ×{BALLON.cupSuccess.last16}, earlier ×{BALLON.cupSuccess.earlier}. Those are the base values; each competition scales them by how much success in it matters (multiplier = 1 + scale × (base − 1)): World Cup ×{BALLON.successScale.worldCup}, Champions League ×{BALLON.successScale.ucl}, Euro ×{BALLON.successScale.euro}, leagues {BALLON.successScale.leagueBase} + {BALLON.successScale.leaguePerStrength} × strength (Premier League ×1.2), Europa League ×{BALLON.successScale.uel}, Conference League ×{BALLON.successScale.uecl}, major domestic cups ×{BALLON.successScale.majorCup} and league cups ×{BALLON.successScale.leagueCup} (less in weaker leagues), super cups ×{BALLON.successScale.superCup}. So winning the Champions League is ×1.61, the World Cup ×1.7, the Premier League ×1.36, the Copa del Rey ×1.2, the Carabao Cup ×1.12, and an early Champions League exit ×0.74. This is the only reward for winning (no separate trophy bonus), so it counts once and in proportion to what he did there: a squad player on a winning team gains a little, the star of the run a lot.</li>
          <li><b>Individual awards</b> (small): Champions League top scorer +{BALLON.uclBoot}, best player +{BALLON.uclBest}; World Cup/Euro top scorer +{BALLON.intlBoot}, best player +{BALLON.intlBest}; league Player of the Season {BALLON.pots}, Golden Boot {BALLON.boot}, most assists {BALLON.playmaker}, × league strength (runner-up a quarter).</li>
          <li>All competitions, club and country; at least 10 appearances. Open a player to see his season competition by competition.</li>
        </ul></details>
      <ol className="ballon">{a.ballon.slice(0, 30).map((b, i) => { const ppl = e.people.get(b.pid)
        return <li key={b.pid} className={i === 0 ? 'first' : i < 3 ? 'top3' : ''}>
          <button className="bl-row" onClick={() => setOpen(open === b.pid ? null : b.pid)} aria-expanded={open === b.pid}>
            <span className="bl-rank">{i + 1}</span><span className="bl-name"><b onClick={ev => { ev.stopPropagation(); pick(b.pid) }}>{pName(e, b.pid)}</b>{ppl && <span className="bl-pos">{ppl.pos}</span>}<small><TeamCell id={b.team} e={e} world={world} size={14} /></small></span><span className="bl-pts">{b.value}</span></button>
          {open === b.pid && <ul className="bl-detail">{b.detail?.map((d, k) => <li key={k}>{d}</li>)}</ul>}</li> })}</ol>
    </section>
    <aside className="award-grid narrow">
      <Board title="Kopa Trophy" list={a.kopa.map(k => ({ ...k }))} e={e} world={world} pick={pick} unit=" pts" note="Best player under 21 (Ballon d'Or score)" />
      <Board title="Yashin Trophy" list={a.yashin} e={e} world={world} pick={pick} note="Best goalkeeper: clean sheets, rating and titles" />
      <Board title="Gerd Müller Trophy" list={a.muller} e={e} world={world} pick={pick} unit=" goals" note="Most goals, club and country" />
      <TeamBoard title="Johan Cruyff Trophy (Coach of the Year)" list={a.cruyff} e={e} world={world} coach />
      <TeamBoard title="Club of the Year" list={a.club} e={e} world={world} />
    </aside>
  </div></div>
}

// ---- Hall of fame: every season's winners, with their clubs
function Fame({ seasons, world, pick }: { seasons: SeasonEntry[]; world: World; pick: (pid: number) => void }) {
  const rows = seasons.map(e => ({ e, a: awardsOf(e) })).reverse()
  const leagues = [...new Map(rows.flatMap(({ a }) => a.leagues.map(l => [l.leagueId, l.comp.name] as const))).entries()].sort((x, y) => Number(isCalendarLeague(x[1])) - Number(isCalendarLeague(y[1])))
  const Crest = ({ e, team, size = 18 }: { e: SeasonEntry; team: number; size?: number }) => <TeamCell id={team} e={e} world={world} size={size} />
  const PlayerTile = ({ e, label, r, v, gold }: { e: SeasonEntry; label: string; r?: Ranked; v?: string; gold?: boolean }) =>
    <div className={'fame-tile' + (gold ? ' gold' : '')}><span className="fame-label">{label}</span>{r ? <><button className="fame-name" onClick={() => pick(r.pid)}>{pName(e, r.pid)}</button><Crest e={e} team={r.team} /><small>{v ?? r.value}</small></> : <span className="dim">–</span>}</div>
  const ClubTile = ({ e, label, team, sub, uefa }: { e: SeasonEntry; label: string; team?: number; sub?: string; uefa?: boolean }) =>
    <div className={'fame-tile' + (uefa ? ' uefa' : '')}><span className="fame-label">{label}</span>{team != null ? <><b className="fame-name"><Crest e={e} team={team} size={22} /></b>{sub && <small>{sub}</small>}</> : <span className="dim">{sub ?? '–'}</span>}</div>
  const cupTile = (e: SeasonEntry, name: string, label: string) => {
    const c = e.rec.comps.find(x => x.name === name); if (!c) return null
    const f = e.rec.finals.find(x => x.comp === c.id), st = finalStatus(e, c.id)
    const loser = f && (e.teams.get(f.runnerUp)?.name ?? world.teamById.get(f.runnerUp)?.name)
    return <ClubTile key={name} e={e} label={label} team={f?.winner} sub={f ? `${f.score} v ${loser}` : st === 'pending' ? 'Final not played yet' : undefined} uefa />
  }
  return <>
    <h2>Season honours</h2>
    <div className="fame-seasons">{rows.map(({ e, a }) => <section key={e.key} className="fame-season">
      <header><b>{e.key}</b>{e.live && !done(e) ? <span className="dim"> · so far</span> : null}</header>
      <div className="fame-grid">
        <PlayerTile e={e} label="Ballon d'Or" r={a.ballon[0]} v={a.ballon[0]?.value && a.ballon[0].value !== '–' ? `${a.ballon[0].value} pts` : ''} gold />
        <PlayerTile e={e} label="Kopa Trophy" r={a.kopa[0]} v={`${a.kopa[0]?.value} pts`} />
        <PlayerTile e={e} label="Yashin Trophy" r={a.yashin[0]} v={a.yashin[0]?.value.split(' ·')[0]} />
        <PlayerTile e={e} label="Gerd Müller Trophy" r={a.muller[0]} v={`${a.muller[0]?.value} goals`} />
        <div className="fame-tile"><span className="fame-label">Coach of the Year</span>{a.cruyff[0] ? <><b className="fame-name">{a.cruyff[0].manager}</b><Crest e={e} team={a.cruyff[0].team} /></> : <span className="dim">–</span>}</div>
        <ClubTile e={e} label="Club of the Year" team={a.club[0]?.team} sub={a.club[0]?.detail.slice(0, 2).join(' · ')} />
        {cupTile(e, 'UEFA Champions League', 'Champions League')}{cupTile(e, 'UEFA Europa League', 'Europa League')}{cupTile(e, 'UEFA Conference League', 'Conference League')}
      </div></section>)}</div>
    {leagues.map(([id, name]) => <Fragment key={id}><h2>{name}{isCalendarLeague(name) ? <small className="dim"> · calendar-year league</small> : null}</h2>
      <div className="table-scroll"><table className="tbl fame"><thead><tr><th>Season</th><th>Champions</th><th>Player of the Season</th><th>Golden Boot</th><th>Playmaker</th><th>Golden Glove</th><th>Young Player</th></tr></thead>
        <tbody>{rows.map(({ e, a }) => { const l = a.leagues.find(x => x.leagueId === id); if (!l) return null
          const P = ({ r, v }: { r?: Ranked; v?: string }) => r ? <span className="fame-cell"><button className="fame-name" onClick={() => pick(r.pid)}>{pName(e, r.pid)}</button><Crest e={e} team={r.team} size={14} /><small>{v ?? r.value}</small></span> : <span className="dim">–</span>
          return <tr key={e.key}><td><b>{e.key}</b>{!l.finished ? <small className="dim"> so far</small> : null}</td><td>{l.champion != null ? <span className="fame-cell"><b><Crest e={e} team={l.champion} /></b>{!l.finished ? <small>leading</small> : null}</span> : '–'}</td>
            <td><P r={l.pots[0]} /></td><td><P r={l.boot[0]} v={`${l.boot[0]?.value} goals`} /></td><td><P r={l.playmaker[0]} v={`${l.playmaker[0]?.value} assists`} /></td><td><P r={l.glove[0]} v={`${l.glove[0]?.value} CS`} /></td><td><P r={l.young[0]} /></td></tr> })}</tbody></table></div></Fragment>)}
  </>
}

// ---- Club: season review and history (used on club pages)

/** Who managed a club in a season: the manager at the save's date, when he took over, and who he replaced if it was mid-season. */
export function managerStory(e: SeasonEntry, teamId: number, seasons: SeasonEntry[]) {
  const cur = e.rec.managers.find(m => m[0] === teamId); if (!cur) return null
  const start = Date.UTC(parseInt(e.key) || new Date(e.rec.asOf).getUTCFullYear(), 6, 1)
  const since = cur[2], midSeason = since != null && since > start && since <= e.rec.asOf
  const earlier = (e.rec.pastManagers ?? []).filter(m => m[0] === teamId && m[1] !== cur[1]).map(m => m[1])
  if (midSeason && !earlier.length) {
    // The season before (only if it's stored) tells who he replaced.
    const prevKey = `${parseInt(e.key) - 1}/${String(parseInt(e.key)).slice(2)}`, prev = seasons.find(x => x.key === prevKey)?.rec.managers.find(m => m[0] === teamId)
    if (prev && prev[1] !== cur[1]) earlier.push(prev[1]) }
  return { name: cur[1], since, midSeason, replaced: [...new Set(earlier)] }
}

/** What a club won in a season: trophies (league title, cup finals), lost finals, and individual awards for its players/manager. */
export function clubHonours(e: SeasonEntry, teamId: number) {
  const a = awardsOf(e), comps = new Map(e.rec.comps.map(c => [c.id, c]))
  const lt = e.rec.tables.map(t => ({ t, rows: tableOf(e.rec, t.league) })).find(x => x.rows.some(r => r.team === teamId))
  const me = lt?.rows.find(r => r.team === teamId), size = lt?.rows.length ?? 0, finished = !!lt && lt.rows.every(r => r.p === (size - 1) * 2)
  const zone = lt && me ? zoneOf(lt.t.name, me.pos, size) : null
  const trophies = [...(me && finished && me.pos === 1 ? [lt!.t.name.replace(/\s*\(\d\)$/, '')] : []), ...e.rec.finals.filter(f => f.winner === teamId).map(f => comps.get(f.comp)?.name ?? 'Cup')]
  const finals = e.rec.finals.filter(f => f.runnerUp === teamId).map(f => comps.get(f.comp)?.name ?? 'Cup')
  const honours: string[] = []
  for (const l of a.leagues) for (const [label, list] of [['Player of the Season', l.pots], ['Golden Boot', l.boot], ['Playmaker', l.playmaker], ['Golden Glove', l.glove], ['Young Player of the Season', l.young]] as const) if (list[0]?.team === teamId) honours.push(`${l.leagueId === lt?.t.league ? '' : l.comp.name + ' '}${label}: ${pName(e, list[0].pid)}`)
  for (const [label, list] of [["Ballon d'Or", a.ballon], ['Kopa Trophy', a.kopa], ['Yashin Trophy', a.yashin], ['Gerd Müller Trophy', a.muller]] as const) if (list[0]?.team === teamId) honours.push(`${label}: ${pName(e, list[0].pid)}`)
  if (a.cruyff[0]?.team === teamId) honours.push(`Coach of the Year: ${a.cruyff[0].manager}`)
  if (a.club[0]?.team === teamId) honours.push('Club of the Year')
  return { lt, me, size, finished, zone, trophies, finals, honours, comps }
}

// Team sheets use the game's position codes: 0 GK, 1–8 defence, 9–11 holding, 12–16 midfield (12 RM, 16 LM),
// 17–19 attacking mid, 20–22 and 24–26 strikers, 23 RW, 27 LW.
const sheetOf = (e: SeasonEntry, team: number): number[] | null => {
  const s = e.rec.sheets ?? []; for (let i = 0; i + 11 < s.length; i += 12) if (s[i] === team) return s.slice(i + 1, i + 12)
  return null
}
/** "4-2-3-1" from a team sheet: wingers join the attacking-mid band when there is one, else the forward line. */
export function formationName(codes: number[]): string {
  const n = (f: (c: number) => boolean) => codes.filter(f).length
  const d = n(c => c >= 1 && c <= 8), dm = n(c => c >= 9 && c <= 11), cmC = n(c => c >= 13 && c <= 15), wideM = n(c => c === 12 || c === 16)
  const am = n(c => c >= 17 && c <= 19), wideF = n(c => c === 23 || c === 27), st = n(c => (c >= 20 && c <= 22) || (c >= 24 && c <= 26))
  let layers: number[]
  if (am > 0) layers = [d, dm, cmC, am + wideM + wideF, st]
  else if (dm === 1 && cmC === 2 && wideM === 0) layers = [d, 3, wideF + st]
  else layers = [d, dm, cmC + wideM, wideF + st]
  return layers.filter(x => x > 0).join('-')
}
const SLOT_FIT: [number[], string[][]][] = [
  [[0], [['GK']]],
  [[20, 21, 22, 24, 25, 26], [['ST', 'CF'], ['LW', 'RW', 'CAM']]],
  [[23], [['RW', 'RM'], ['LW', 'LM', 'ST', 'CAM']]], [[27], [['LW', 'LM'], ['RW', 'RM', 'ST', 'CAM']]],
  [[12], [['RM', 'RW'], ['LM', 'LW', 'CM', 'CAM']]], [[16], [['LM', 'LW'], ['RM', 'RW', 'CM', 'CAM']]],
  [[2, 3], [['RB', 'RWB'], ['LB', 'LWB', 'CB', 'RM']]], [[7, 8], [['LB', 'LWB'], ['RB', 'RWB', 'CB', 'LM']]],
  [[1, 4, 5, 6], [['CB'], ['CDM', 'RB', 'LB']]],
  [[9, 10, 11], [['CDM'], ['CM', 'CB']]], [[17, 18, 19], [['CAM'], ['CM', 'LW', 'RW', 'CF', 'ST']]], [[13, 14, 15], [['CM'], ['CDM', 'CAM']]],
]
/**
 * Fill the 11 slots with the players the club used there: repeatedly take the best (slot, player) pair, scoring
 * appearances in full for a natural position and at half for a neighbouring one, so regulars land in their own
 * positions first and a much-used player covering another spot (a midfielder at left-back) still beats a bit-part one.
 */
function fillSheet<R extends { pid: number; x: { apps: number } }>(codes: number[], byUse: R[], pp: (pid: number) => string, gk?: R): { code: number; r: R }[] {
  const games = byUse[0]?.x.apps ?? 0, out: { code: number; r: R }[] = [], used = new Set<R>(), open = codes.slice()
  const prefsOf = (code: number) => SLOT_FIT.find(([g]) => g.includes(code))?.[1] ?? [[]]
  const gi = open.indexOf(0); if (gi >= 0 && gk) { out.push({ code: 0, r: gk }); used.add(gk); open.splice(gi, 1) }
  while (open.length) {
    let best: { i: number; r: R; s: number } | null = null
    for (let i = 0; i < open.length; i++) { const prefs = prefsOf(open[i])
      for (const r of byUse) { if (used.has(r) || r.x.apps < games / 6 || pp(r.pid) === 'GK') continue
        const k = prefs[0].includes(pp(r.pid)) ? 1 : prefs[1]?.includes(pp(r.pid)) ? 0.5 : 0
        if (k && (!best || r.x.apps * k > best.s)) best = { i, r, s: r.x.apps * k } } }
    if (!best) { const r = byUse.find(x => !used.has(x) && pp(x.pid) !== 'GK'); if (!r) break; best = { i: 0, r, s: 0 } }
    out.push({ code: open[best.i], r: best.r }); used.add(best.r); open.splice(best.i, 1)
  }
  // Show it like a team sheet: keeper, then each line from left to right.
  const ORDER = [0, 8, 7, 6, 5, 4, 1, 3, 2, 11, 10, 9, 16, 15, 14, 13, 12, 19, 18, 17, 27, 22, 26, 21, 25, 20, 24, 23]
  return out.sort((a, b) => ORDER.indexOf(a.code) - ORDER.indexOf(b.code))
}

type SquadLine = { apps: number; goals: number; assists: number; cs: number; rsum: number; rated: number; comps: string[] }
type SquadSort = 'squad' | 'ovr' | 'apps' | 'goals' | 'assists' | 'cs' | 'avg'
type SquadRow = { kind: 'player'; pid: number; x: SquadLine } | { kind: 'tier'; label: string; note: string }
const LINE = { GK: 0, DEF: 1, MID: 2, ATT: 3 } as Record<string, number>
/**
 * Squad order: the season's regular XI first (most-used keeper plus the ten most-used outfielders), set out
 * GK → defence → midfield → attack; then the rotation players (a third of the games or more), then the rest.
 * Clicking a column sorts the whole squad by it instead.
 */
function squadOrder(per: Map<number, SquadLine>, e: SeasonEntry, world: World, sort: SquadSort, teamId: number): SquadRow[] {
  const ovr = (pid: number) => e.people.get(pid)?.ovr ?? world.playerById.get(pid)?.ovr ?? 0
  const pos = (pid: number) => posGroup(e.people.get(pid)?.pos ?? world.playerById.get(pid)?.pos ?? 'CM')
  const all = [...per].map(([pid, x]) => ({ kind: 'player' as const, pid, x }))
  if (sort !== 'squad') {
    const v = (r: typeof all[number]) => sort === 'ovr' ? ovr(r.pid) : sort === 'avg' ? (r.x.rated ? r.x.rsum / r.x.rated : 0) : r.x[sort]
    return all.sort((a, b) => v(b) - v(a) || b.x.apps - a.x.apps)
  }
  const byUse = all.slice().sort((a, b) => b.x.apps - a.x.apps || ovr(b.pid) - ovr(a.pid))
  const pp = (pid: number) => e.people.get(pid)?.pos ?? world.playerById.get(pid)?.pos ?? 'CM'
  const gkTop = byUse.find(r => pos(r.pid) === 'GK')
  let xi: typeof byUse, shapeLabel: string, how: string
  const sheet = sheetOf(e, teamId)
  if (sheet) {
    // The club's own formation (its saved team sheet), each slot filled by the most-used player who plays there.
    const slots = fillSheet(sheet, byUse, pp, gkTop)
    xi = slots.map(x => x.r); shapeLabel = formationName(sheet); how = "the club's formation, each position filled by its most-used player"
    const order = new Map(slots.map((x, i) => [x.r, i])); xi.sort((a, b) => order.get(a)! - order.get(b)!)
  } else {
    // No team sheet stored (older saves): the common shape whose lines hold the most-used players, with a forward.
    const line = (g: string) => byUse.filter(r => r !== gkTop && pos(r.pid) === g)
    const D = line('DEF'), M = line('MID'), A = line('ATT')
    const sum = (l: typeof byUse, n: number) => l.slice(0, n).reduce((t, r) => t + r.x.apps, 0)
    const shapes: [number, number, number][] = [[4, 3, 3], [4, 4, 2], [4, 5, 1], [3, 5, 2], [3, 4, 3], [5, 3, 2], [5, 4, 1], [4, 2, 4]]
    const fits = shapes.filter(([d, m, a]) => D.length >= d && M.length >= m && A.length >= a)
    const shape = (fits.length ? fits : shapes).reduce((best, f) => sum(D, f[0]) + sum(M, f[1]) + sum(A, f[2]) > sum(D, best[0]) + sum(M, best[1]) + sum(A, best[2]) ? f : best)
    xi = [...(gkTop ? [gkTop] : []), ...D.slice(0, shape[0]), ...M.slice(0, shape[1]), ...A.slice(0, shape[2])]
    if (xi.length < 11) xi = [...xi, ...byUse.filter(r => !xi.includes(r) && r !== gkTop).slice(0, 11 - xi.length)]
    const SLOT: Record<string, number> = { GK: 0, LB: 1, LWB: 1, CB: 2, RB: 3, RWB: 3, CDM: 4, LM: 5, CM: 6, RM: 7, CAM: 8, LW: 9, ST: 10, CF: 10, RW: 11 }
    xi.sort((a, b) => LINE[pos(a.pid)] - LINE[pos(b.pid)] || (SLOT[pp(a.pid)] ?? 6) - (SLOT[pp(b.pid)] ?? 6) || b.x.apps - a.x.apps)
    shapeLabel = shape.join('-'); how = 'by appearances in the shape that fits them best (this save has no team sheet)'
  }
  const games = byUse[0]?.x.apps ?? 0, rest = byUse.filter(r => !xi.includes(r))
  const rotation = rest.filter(r => r.x.apps >= games / 3), fringe = rest.filter(r => r.x.apps < games / 3)
  return [{ kind: 'tier', label: `Regular XI · ${shapeLabel}`, note: how }, ...xi,
    ...(rotation.length ? [{ kind: 'tier' as const, label: 'Rotation', note: `a third of the games or more (${Math.ceil(games / 3)}+ apps)` }, ...rotation] : []),
    ...(fringe.length ? [{ kind: 'tier' as const, label: 'Squad & fringe', note: 'fewer appearances' }, ...fringe] : [])]
}

export function ClubSeasonReview({ teamId, world, seasons, initial, pick }: { teamId: number; world: World; seasons: SeasonEntry[]; initial?: string; pick: (p: Player) => void }) {
  const mine = seasons.filter(s => rowsOf(s.rec).some(r => r.team === teamId) || s.rec.tables.some(t => tableOf(s.rec, t.league).some(r => r.team === teamId)))
  const [key, setKey] = useState(initial ?? '')
  const [sort, setSort] = useState<SquadSort>('squad')
  useEffect(() => { if (initial) setKey(initial) }, [initial])
  const e = mine.find(s => s.key === key) ?? mine[mine.length - 1]
  if (!e) return <p className="dim">No season data for this club yet. FC 27 saves carry it; import a save near the end of each season to keep it.</p>
  const { lt, me, finished, zone, comps } = clubHonours(e, teamId), mgr = managerStory(e, teamId, seasons)
  // Trophies (titles, cups, lost finals, Club of the Year) on one line, individual awards (players and manager) on the next.
  const own = seasonHonours(e).list.filter(h => h.team === teamId).sort((a, b) => Number(a.pending) - Number(b.pending) || b.rank - a.rank)
  const clubTrophies = own.filter(h => h.pid == null && !h.manager), clubBadges = own.filter(h => h.pid != null || h.manager)
  // squad: club competitions only (no national-team games)
  const rows = rowsOf(e.rec).filter(r => r.team === teamId && comps.get(r.comp)?.kind !== 'international')
  const per = new Map<number, { apps: number; goals: number; assists: number; cs: number; rsum: number; rated: number; comps: string[] }>()
  for (const r of rows) { const x = per.get(r.pid) ?? per.set(r.pid, { apps: 0, goals: 0, assists: 0, cs: 0, rsum: 0, rated: 0, comps: [] }).get(r.pid)!
    x.apps += r.apps; x.goals += r.goals; x.assists += r.assists; x.cs += r.cs; x.rsum += r.rsum; x.rated += r.rated; if (r.goals) x.comps.push(`${comps.get(r.comp)?.name ?? '?'} ${r.goals}`) }
  const totalGoals = [...per.values()].reduce((s, x) => s + x.goals, 0)
  const squad = squadOrder(per, e, world, sort, teamId)
  const inProgress = e.live && !finished
  return <div className="review">
    {mine.length > 1 && <div className="season-chips small">{mine.map(s => <button key={s.key} className={s === e ? 'on' : ''} onClick={() => setKey(s.key)}>{s.key}</button>)}</div>}
    <div className="review-head">
      <div><span className="arch-kicker">{inProgress ? 'Season so far' : 'Season review'} · {e.key}</span>
        <h2>{me ? <>{me.pos}{['th', 'st', 'nd', 'rd'][me.pos % 10 > 3 || [11, 12, 13].includes(me.pos % 100) ? 0 : me.pos % 10]} in {lt!.t.name.replace(/\s*\(\d\)$/, '')}{calendarYear(lt!.t.name, e.rec.asOf, me.p, lt!.t.live) ? ` ${calendarYear(lt!.t.name, e.rec.asOf, me.p, lt!.t.live)}` : ''}</> : 'No league table'}</h2>
        {zone && <span className={'zone-pill z-' + zone}>{ZONE_LABEL[zone]}{inProgress ? ' (as it stands)' : ''}</span>}
        {mgr && <p className="review-mgr">Manager: <b>{mgr.name}</b>{mgr.midSeason ? <> · took over {fmtDate(new Date(mgr.since!))}{mgr.replaced.length ? <>, replacing <b>{mgr.replaced.join(', ')}</b></> : null}</> : mgr.since ? <span className="dim"> · in charge since {fmtDate(new Date(mgr.since))}</span> : null}</p>}</div>
      {me && <div className="review-kpis">{[['P', me.p], ['W', me.w], ['D', me.d], ['L', me.l], ['GF', me.gf], ['GA', me.ga], ['Pts', me.pts]].map(([k, v]) => <div key={k}><b>{v}</b><span>{k}</span></div>)}</div>}
    </div>
    {clubTrophies.length > 0 && <div className="review-badges"><span className="rb-label">Trophies</span><div className="rb-list">{clubTrophies.map((h, i) => <AwardBadge key={i} h={h} sub={h.title === 'Club of the Year' ? '' : h.value} />)}</div></div>}
    {clubBadges.length > 0 && <div className="review-badges"><span className="rb-label">Awards</span><div className="rb-list">{clubBadges.map((h, i) => <AwardBadge key={i} h={h}
      who={h.pid != null ? <button className="text-btn" onClick={() => { const p = world.playerById.get(h.pid!); if (p) pick(p) }}>{pName(e, h.pid)}</button> : h.manager} />)}</div></div>}
    {inProgress && clubBadges.some(h => h.pending) && <p className="dim small">Dashed blocks are races the club's players lead right now; they're awarded when the season ends.</p>}
    <h3 className="section-h">Squad stats <span className="dim">· club competitions · {totalGoals} goals</span></h3>
    <div className="seg small-seg"><button className={sort === 'squad' ? 'on' : ''} onClick={() => setSort('squad')}>Squad order</button><span className="dim small">or click a column to sort by it</span></div>
    <div className="table-scroll full"><table className="tbl squad-tbl"><thead><tr><th>Player</th>
      {([['ovr', 'OVR'], ['apps', 'Apps'], ['goals', 'Goals'], ['assists', 'Assists'], ['cs', 'CS'], ['avg', 'Avg']] as const).map(([k, l]) => <th key={k} className={'num sortable' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>{l}{sort === k ? ' ▾' : ''}</th>)}<th>Goals by competition</th></tr></thead>
      <tbody>{squad.map(row => row.kind === 'tier' ? <tr key={'t' + row.label} className="tier-row"><td colSpan={8}>{row.label}<span className="dim"> · {row.note}</span></td></tr> : (() => { const { pid, x } = row, p = world.playerById.get(pid), ppl = e.people.get(pid)
        return <tr key={pid} className={p ? 'click' : ''} onClick={() => p && pick(p)}><td className="name">{ppl?.name ?? p?.name ?? `#${pid}`} {ppl && <Pos p={ppl.pos} />}</td><td className="num">{ppl?.ovr ?? '–'}</td><td className="num">{x.apps}</td><td className="num"><b>{x.goals}</b></td><td className="num">{x.assists}</td><td className="num">{x.cs}</td><td className="num">{x.rated ? shownAvg(x).toFixed(2) : '–'}</td><td className="dim small">{x.comps.join(' · ')}</td></tr> })())}</tbody></table></div>
  </div>
}

export function ClubHistory({ teamId, world, seasons, open }: { teamId: number; world: World; seasons: SeasonEntry[]; open: (key: string) => void }) {
  const list = seasons.map(e => {
    const h = clubHonours(e, teamId)
    const scorers = new Map<number, number>(); for (const r of rowsOf(e.rec)) if (r.team === teamId && h.comps.get(r.comp)?.kind !== 'international') scorers.set(r.pid, (scorers.get(r.pid) ?? 0) + r.goals)
    const top = [...scorers].sort((a, b) => b[1] - a[1])[0]
    return { e, ...h, top }
  }).filter(x => x.me || x.top)
  if (!list.length) return <p className="dim">No seasons stored for this club yet. Each season you keep a save for shows up here.</p>
  return <div className="table-scroll"><table className="tbl history"><thead><tr><th>Season</th><th>League</th><th className="num">Pos</th><th className="num">P</th><th className="num">W-D-L</th><th className="num">GD</th><th className="num">Pts</th><th>Manager</th><th>Top scorer</th><th>Trophies</th></tr></thead>
    <tbody>{list.slice().reverse().map(({ e, lt, me, finished, trophies, top }) => <Fragment key={e.key}><tr className="click" onClick={() => open(e.key)}>
      <td><b>{e.key}</b>{e.live && !finished ? <small className="dim"> so far</small> : null}</td><td>{lt?.t.name.replace(/\s*\(\d\)$/, '') ?? '–'}{lt && me && calendarYear(lt.t.name, e.rec.asOf, me.p, lt.t.live) ? <small className="dim"> {calendarYear(lt.t.name, e.rec.asOf, me.p, lt.t.live)}</small> : null}</td><td className="num">{me?.pos ?? '–'}</td><td className="num">{me?.p ?? '–'}</td><td className="num">{me ? `${me.w}-${me.d}-${me.l}` : '–'}</td><td className="num">{me ? `${me.gf - me.ga > 0 ? '+' : ''}${me.gf - me.ga}` : '–'}</td><td className="num"><b>{me?.pts ?? '–'}</b></td>
      <td>{(() => { const m = managerStory(e, teamId, seasons); return m ? <>{m.midSeason && m.replaced.length ? <span className="dim">{m.replaced.join(', ')} → </span> : null}{m.name}{m.midSeason ? <small className="dim"> (from {fmtDate(new Date(m.since!))})</small> : null}</> : '–' })()}</td>
      <td>{top && top[1] > 0 ? <>{pName(e, top[0])} <span className="dim">{top[1]}</span></> : '–'}</td><td>{(() => { const ts = seasonHonours(e).list.filter(h => h.team === teamId && (h.style === 'trophy' || (h.style === 'uefa' && h.title === 'Winners'))); return ts.length ? ts.map((h, i) => <AwardChip key={i} h={h} />) : trophies.length ? trophies.map(t => <span key={t} className="trophy small">🏆 {t}</span>) : <span className="dim">–</span> })()}</td></tr>
      {(() => { const hs = seasonHonours(e).list.filter(h => h.team === teamId && h.style !== 'trophy' && !(h.style === 'uefa' && h.title === 'Winners')).sort((a, b) => b.rank - a.rank)
        return hs.length > 0 && <tr className="hist-awards" onClick={() => open(e.key)}><td></td><td colSpan={9}>{hs.map((h, i) => <span key={i} className="hist-award"><AwardChip h={h} />{h.pid != null ? <small> {pName(e, h.pid)}</small> : h.manager ? <small> {h.manager}</small> : null}</span>)}</td></tr> })()}</Fragment>)}</tbody></table></div>
}
export { avgOf }
