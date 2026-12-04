// Seasons & awards: league tables, award races, the Ballon d'Or and the hall of fame, per stored season.
import { Fragment, useEffect, useMemo, useState } from 'react'
import { posGroup, type Player, type World } from './model'
import { allSnapshots, keyOf } from './snapshots'
import { avgOf, computeAwards, creditTournaments, KIARIKA, recFromWorld, rowsOf, seasonKeyOf, shownAvg, tableOf, zoneOf, ZONE_LABEL, type Person, type Ranked, type SeasonAwards, type SeasonRec, type TeamRanked, type Zone } from './season'
import { Logo } from './Logo'

export interface SeasonEntry { key: string; rec: SeasonRec; people: Map<number, Person>; teams: Map<number, { name: string; league: string }>; live: boolean }

/** Every season of this game: stored seasons (one save each) plus the open save's season, live. */
export function useSeasons(world: World, gameId: string | undefined, refresh = 0): SeasonEntry[] {
  const [stored, setStored] = useState<SeasonEntry[]>([])
  useEffect(() => { let live = true
    if (gameId) allSnapshots(gameId).then(snaps => { if (!live) return
      setStored(snaps.filter(s => s.rec && (s.ver ?? 26) === world.version).map(s => ({ key: keyOf(s), rec: s.rec!, live: false,
        people: new Map(s.players.map(p => [p.id, { name: p.n, pos: p.pos, age: p.age }])),
        teams: new Map(s.teams.map(t => [t.id, { name: t.n, league: t.lg }])) }))) })
    return () => { live = false } }, [gameId, world, refresh])
  return useMemo(() => {
    const cur: SeasonEntry = { key: seasonKeyOf(world), rec: recFromWorld(world), live: true,
      people: new Map(world.players.map(p => [p.id, { name: p.name, pos: p.pos, age: p.age }])),
      teams: new Map(world.teams.map(t => [t.id, { name: t.name, league: t.league }])) }
    const byKey = new Map(stored.map(s => [s.key, s])); byKey.set(cur.key, cur)
    return creditTournaments([...byKey.values()].sort((a, b) => a.key.localeCompare(b.key)))
  }, [stored, world])
}
const awardCache = new WeakMap<SeasonRec, SeasonAwards>()
export const awardsOf = (e: SeasonEntry) => { let a = awardCache.get(e.rec); if (!a) awardCache.set(e.rec, a = computeAwards(e.rec, e.people)); return a }

const Pos = ({ p }: { p: string }) => <span className={'pos ' + posGroup(p).toLowerCase()}>{p}</span>
function TeamCell({ id, e, world, size = 20 }: { id: number; e: SeasonEntry; world: World; size?: number }) {
  const t = world.teamById.get(id), name = e.teams.get(id)?.name ?? t?.name ?? `Club #${id}`
  return <span className="with-crest">{t ? <Logo team={t} size={size} /> : <span className="crest-ph" style={{ width: size, height: size }} />}<span>{name}</span></span>
}
const pName = (e: SeasonEntry, pid: number) => e.people.get(pid)?.name ?? `#${pid}`
/** A season is over once every league with player stats has played all its games (calendar-year leagues like Norway's don't count). */
const done = (e: SeasonEntry) => {
  if (!e.live) return true
  const fin = (league: number) => { const r = tableOf(e.rec, league); return r.length > 0 && r.every(x => x.p === (r.length - 1) * 2) }
  const tracked = e.rec.comps.filter(c => c.kind === 'league' && c.leagueId != null && e.rec.tables.some(t => t.league === c.leagueId)).map(c => c.leagueId!)
  return tracked.length ? tracked.every(fin) : e.rec.tables.some(t => fin(t.league))
}

export function Seasons({ world, gameId, pick, openClub }: { world: World; gameId?: string; pick: (p: Player) => void; openClub: (id: number) => void }) {
  const seasons = useSeasons(world, gameId)
  const [key, setKey] = useState('')
  const [tab, setTab] = useState<'tables' | 'awards' | 'ballon' | 'fame'>('tables')
  const e = seasons.find(s => s.key === key) ?? seasons[seasons.length - 1]
  if (!e) return null
  const pickId = (pid: number) => { const p = world.playerById.get(pid); if (p) pick(p) }
  return <>
    <h1>Seasons & awards</h1>
    <p className="sub">One record per season of this career: final tables, award races and the Ballon d'Or. The open save's season updates live; earlier seasons come from the save you kept for each one.</p>
    <div className="season-chips">{seasons.map(s => <button key={s.key} className={s === e ? 'on' : ''} onClick={() => setKey(s.key)}>{s.key}{s.live ? <small>{done(s) ? 'current save' : 'in progress'}</small> : <small>stored</small>}</button>)}</div>
    <div className="seg club-tabs">{([['tables', 'League tables'], ['awards', 'League awards'], ['ballon', "Ballon d'Or & trophies"], ['fame', 'Hall of fame']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'tables' && <Tables e={e} world={world} openClub={openClub} />}
    {tab === 'awards' && <LeagueAwardsView e={e} world={world} pick={pickId} />}
    {tab === 'ballon' && <Ballon e={e} world={world} pick={pickId} />}
    {tab === 'fame' && <Fame seasons={seasons} world={world} pick={pickId} />}
  </>
}

// ---- League tables, styled like the game's: zone strip, form of the season, champion badge
function Tables({ e, world, openClub }: { e: SeasonEntry; world: World; openClub: (id: number) => void }) {
  const leagues = e.rec.tables.filter(t => t.rows.length >= 14 * 7)
  const userLeague = world.career.club?.leagueId
  const [lg, setLg] = useState<number>(-1)
  const cur = leagues.find(l => l.league === lg) ?? leagues.find(l => l.league === userLeague) ?? leagues[0]
  if (!cur) return <p className="dim">No league tables in this season's save.</p>
  const rows = tableOf(e.rec, cur.league), size = rows.length, finished = rows.every(r => r.p === (size - 1) * 2)
  const zonesUsed = [...new Set(rows.map(r => zoneOf(cur.name, r.pos, size)).filter(Boolean))] as Zone[]
  return <>
    <div className="bar"><select value={cur.league} onChange={ev => setLg(+ev.target.value)} aria-label="League">{leagues.map(l => <option key={l.league} value={l.league}>{l.name}</option>)}</select>
      <span className="count">{finished ? 'Final table' : `As it stands · ${Math.max(...rows.map(r => r.p))} of ${(size - 1) * 2} games`}</span></div>
    <div className="fc-table">
      <div className="fc-head"><span>Pos</span><span>Club</span><span>P</span><span>W</span><span>D</span><span>L</span><span className="hide-s">GF</span><span className="hide-s">GA</span><span>GD</span><span>Pts</span></div>
      {rows.map(r => { const z = zoneOf(cur.name, r.pos, size), user = r.team === world.career.clubId
        return <div key={r.team} className={'fc-row' + (user ? ' user' : '') + (z ? ' z-' + z : '')} onClick={() => world.teamById.has(r.team) && openClub(r.team)}>
          <span className="fc-pos">{r.pos}</span><span className="fc-club"><TeamCell id={r.team} e={e} world={world} />{r.pos === 1 && finished && z === 'champion' && <span className="champ-tag">Champions</span>}</span>
          <span>{r.p}</span><span>{r.w}</span><span>{r.d}</span><span>{r.l}</span><span className="hide-s">{r.gf}</span><span className="hide-s">{r.ga}</span><span>{r.gf - r.ga > 0 ? '+' : ''}{r.gf - r.ga}</span><span className="fc-pts">{r.pts}</span></div> })}
    </div>
    {zonesUsed.length > 0 && <div className="zone-legend">{zonesUsed.map(z => <span key={z} className={'z-' + z}><i />{ZONE_LABEL[z]}</span>)}</div>}
    <p className="dim small">Zones follow the usual real-world allocation for each league; UEFA's extra European Performance Spots and cup-winner places aren't modelled.</p>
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

// ---- Ballon d'Or and the other trophies
function TeamBoard({ title, list, e, world, coach }: { title: string; list: TeamRanked[]; e: SeasonEntry; world: World; coach?: boolean }) {
  const [w, ...rest] = list
  return <div className="award-card"><h3>{title}</h3>{!w ? <p className="dim">Not enough data yet.</p> : <>
    <div className="award-winner"><b className="aw-val">{w.score.toFixed(0)}<small> pts</small></b><div><strong>{coach ? w.manager : <TeamCell id={w.team} e={e} world={world} size={16} />}</strong>{coach ? <TeamCell id={w.team} e={e} world={world} size={16} /> : <small className="dim">{w.value}</small>}</div></div>
    {w.detail.length > 0 && <p className="dim small">{w.detail.join(' · ')}</p>}
    <ol start={2}>{rest.slice(0, 4).map(r => <li key={r.team}><span>{coach ? r.manager : e.teams.get(r.team)?.name ?? world.teamById.get(r.team)?.name}<small>{coach ? e.teams.get(r.team)?.name ?? world.teamById.get(r.team)?.name : r.value}</small></span><b>{r.score.toFixed(0)}</b></li>)}</ol></>}</div>
}
function Ballon({ e, world, pick }: { e: SeasonEntry; world: World; pick: (pid: number) => void }) {
  const a = awardsOf(e), [open, setOpen] = useState<number | null>(null)
  if (!a.ballon.length) return <p className="dim">No player stats in this season's save yet.</p>
  return <div className="ballon-layout">
    <section className="ballon-list"><h2>Ballon d'Or {e.live && !done(e) ? '· the race' : ''}</h2>
      <p className="sub">Scored like the KIARIKA Career Mode Overhaul (FC 27): league title +{KIARIKA.league}, Champions League +{KIARIKA.ucl}, league top scorer +{KIARIKA.top1} (2nd +{KIARIKA.top2}), top assists +{KIARIKA.ast1} (2nd +{KIARIKA.ast2}). On top, so every player is ranked: 2 per goal, 1.5 per assist, 20 × (average rating − 6.8), 1.5 per clean sheet for keepers, +25 for winning the World Cup or a continental tournament. All competitions count, club and country; 10+ apps.</p>
      <ol className="ballon">{a.ballon.slice(0, 30).map((b, i) => { const ppl = e.people.get(b.pid)
        return <li key={b.pid} className={i === 0 ? 'first' : ''}>
          <button className="bl-row" onClick={() => setOpen(open === b.pid ? null : b.pid)} aria-expanded={open === b.pid}>
            <span className="bl-rank">{i + 1}</span><span className="bl-name"><b onClick={ev => { ev.stopPropagation(); pick(b.pid) }}>{pName(e, b.pid)}</b>{ppl && <Pos p={ppl.pos} />}<small><TeamCell id={b.team} e={e} world={world} size={14} /></small></span><span className="bl-pts">{b.value}</span></button>
          {open === b.pid && <ul className="bl-detail">{b.detail?.map((d, k) => <li key={k}>{d}</li>)}</ul>}</li> })}</ol>
    </section>
    <aside className="award-grid narrow">
      <Board title="Kopa Trophy" list={a.kopa.map(k => ({ ...k }))} e={e} world={world} pick={pick} unit=" pts" note="Best player under 21 (Ballon d'Or score)" />
      <Board title="Yashin Trophy" list={a.yashin} e={e} world={world} pick={pick} note="Best goalkeeper: clean sheets, rating and titles" />
      <Board title="Gerd Müller Trophy" list={a.muller} e={e} world={world} pick={pick} unit=" goals" note="Most goals, club and country" />
      <TeamBoard title="Johan Cruyff Trophy (Coach of the Year)" list={a.cruyff} e={e} world={world} coach />
      <TeamBoard title="Club of the Year" list={a.club} e={e} world={world} />
    </aside>
  </div>
}

// ---- Hall of fame: every season's winners
function Fame({ seasons, world, pick }: { seasons: SeasonEntry[]; world: World; pick: (pid: number) => void }) {
  const rows = seasons.map(e => ({ e, a: awardsOf(e) }))
  const leagues = [...new Map(rows.flatMap(({ a }) => a.leagues.map(l => [l.leagueId, l.comp.name] as const))).entries()]
  const P = ({ e, r, v }: { e: SeasonEntry; r?: Ranked; v?: string }) => r ? <button className="fame-p" onClick={() => pick(r.pid)}>{pName(e, r.pid)}<small>{v ?? r.value}</small></button> : <span className="dim">–</span>
  const T = ({ e, r, coach }: { e: SeasonEntry; r?: TeamRanked; coach?: boolean }) => r ? <span className="fame-p">{coach ? r.manager : (e.teams.get(r.team)?.name ?? world.teamById.get(r.team)?.name)}<small>{coach ? e.teams.get(r.team)?.name : ''}</small></span> : <span className="dim">–</span>
  return <>
    <h2>Season honours</h2>
    <div className="table-scroll"><table className="tbl fame"><thead><tr><th>Season</th><th>Ballon d'Or</th><th>Kopa</th><th>Yashin</th><th>Gerd Müller</th><th>Coach of the Year</th><th>Club of the Year</th><th>Champions League</th></tr></thead>
      <tbody>{rows.map(({ e, a }) => <tr key={e.key}><td><b>{e.key}</b>{e.live && !done(e) ? <small className="dim"> so far</small> : null}</td><td><P e={e} r={a.ballon[0]} /></td><td><P e={e} r={a.kopa[0]} /></td><td><P e={e} r={a.yashin[0]} v={a.yashin[0]?.value.split(' ·')[0]} /></td><td><P e={e} r={a.muller[0]} v={`${a.muller[0]?.value} goals`} /></td><td><T e={e} r={a.cruyff[0]} coach /></td><td><T e={e} r={a.club[0]} /></td><td>{a.uclWinner != null ? <span className="fame-p">{e.teams.get(a.uclWinner)?.name ?? world.teamById.get(a.uclWinner)?.name}</span> : <span className="dim">–</span>}</td></tr>)}</tbody></table></div>
    {leagues.map(([id, name]) => <Fragment key={id}><h2>{name}</h2>
      <div className="table-scroll"><table className="tbl fame"><thead><tr><th>Season</th><th>Champions</th><th>Player of the Season</th><th>Golden Boot</th><th>Playmaker</th><th>Golden Glove</th><th>Young Player</th></tr></thead>
        <tbody>{rows.map(({ e, a }) => { const l = a.leagues.find(x => x.leagueId === id); if (!l) return null
          return <tr key={e.key}><td><b>{e.key}</b>{!l.finished ? <small className="dim"> so far</small> : null}</td><td>{l.champion != null ? <span className="fame-p">{e.teams.get(l.champion)?.name ?? world.teamById.get(l.champion)?.name}{!l.finished ? <small>leading</small> : null}</span> : '–'}</td>
            <td><P e={e} r={l.pots[0]} /></td><td><P e={e} r={l.boot[0]} v={`${l.boot[0]?.value} goals`} /></td><td><P e={e} r={l.playmaker[0]} v={`${l.playmaker[0]?.value} assists`} /></td><td><P e={e} r={l.glove[0]} v={`${l.glove[0]?.value} CS`} /></td><td><P e={e} r={l.young[0]} /></td></tr> })}</tbody></table></div></Fragment>)}
  </>
}

// ---- Club: season review and history (used on club pages)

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

export function ClubSeasonReview({ teamId, world, seasons, initial, pick }: { teamId: number; world: World; seasons: SeasonEntry[]; initial?: string; pick: (p: Player) => void }) {
  const mine = seasons.filter(s => rowsOf(s.rec).some(r => r.team === teamId) || s.rec.tables.some(t => tableOf(s.rec, t.league).some(r => r.team === teamId)))
  const [key, setKey] = useState(initial ?? '')
  useEffect(() => { if (initial) setKey(initial) }, [initial])
  const e = mine.find(s => s.key === key) ?? mine[mine.length - 1]
  if (!e) return <p className="dim">No season data for this club yet. FC 27 saves carry it; import a save near the end of each season to keep it.</p>
  const { lt, me, finished, zone, trophies, finals, honours, comps } = clubHonours(e, teamId)
  // squad: club competitions only (no national-team games)
  const rows = rowsOf(e.rec).filter(r => r.team === teamId && comps.get(r.comp)?.kind !== 'international')
  const per = new Map<number, { apps: number; goals: number; assists: number; cs: number; rsum: number; rated: number; comps: string[] }>()
  for (const r of rows) { const x = per.get(r.pid) ?? per.set(r.pid, { apps: 0, goals: 0, assists: 0, cs: 0, rsum: 0, rated: 0, comps: [] }).get(r.pid)!
    x.apps += r.apps; x.goals += r.goals; x.assists += r.assists; x.cs += r.cs; x.rsum += r.rsum; x.rated += r.rated; if (r.goals) x.comps.push(`${comps.get(r.comp)?.name ?? '?'} ${r.goals}`) }
  const squad = [...per].sort((x, y) => y[1].goals - x[1].goals || y[1].assists - x[1].assists || y[1].apps - x[1].apps)
  const totalGoals = squad.reduce((s, [, x]) => s + x.goals, 0)
  const inProgress = e.live && !finished
  return <div className="review">
    {mine.length > 1 && <div className="season-chips small">{mine.map(s => <button key={s.key} className={s === e ? 'on' : ''} onClick={() => setKey(s.key)}>{s.key}</button>)}</div>}
    <div className="review-head">
      <div><span className="arch-kicker">{inProgress ? 'Season so far' : 'Season review'} · {e.key}</span>
        <h2>{me ? <>{me.pos}{['th', 'st', 'nd', 'rd'][me.pos % 10 > 3 || [11, 12, 13].includes(me.pos % 100) ? 0 : me.pos % 10]} in {lt!.t.name.replace(/\s*\(\d\)$/, '')}</> : 'No league table'}</h2>
        {zone && <span className={'zone-pill z-' + zone}>{ZONE_LABEL[zone]}{inProgress ? ' (as it stands)' : ''}</span>}</div>
      {me && <div className="review-kpis">{[['P', me.p], ['W', me.w], ['D', me.d], ['L', me.l], ['GF', me.gf], ['GA', me.ga], ['Pts', me.pts]].map(([k, v]) => <div key={k}><b>{v}</b><span>{k}</span></div>)}</div>}
    </div>
    {(trophies.length > 0 || finals.length > 0 || honours.length > 0) && <div className="review-honours">
      {trophies.map(t => <span key={t} className="trophy">🏆 {t}</span>)}{finals.map(t => <span key={t} className="trophy silver">Runners-up · {t}</span>)}
      {honours.map(h => <span key={h} className="honour">★ {h}</span>)}</div>}
    <h3 className="section-h">Squad stats <span className="dim">· club competitions · {totalGoals} goals</span></h3>
    <div className="table-scroll"><table className="tbl"><thead><tr><th>Player</th><th className="num">Apps</th><th className="num">Goals</th><th className="num">Assists</th><th className="num">CS</th><th className="num">Avg</th><th>Goals by competition</th></tr></thead>
      <tbody>{squad.map(([pid, x]) => { const p = world.playerById.get(pid), ppl = e.people.get(pid)
        return <tr key={pid} className={p ? 'click' : ''} onClick={() => p && pick(p)}><td className="name">{ppl?.name ?? p?.name ?? `#${pid}`} {ppl && <Pos p={ppl.pos} />}</td><td className="num">{x.apps}</td><td className="num"><b>{x.goals}</b></td><td className="num">{x.assists}</td><td className="num">{x.cs}</td><td className="num">{x.rated ? shownAvg(x).toFixed(2) : '–'}</td><td className="dim small">{x.comps.join(' · ')}</td></tr> })}</tbody></table></div>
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
  return <div className="table-scroll"><table className="tbl history"><thead><tr><th>Season</th><th>League</th><th className="num">Pos</th><th className="num">P</th><th className="num">W-D-L</th><th className="num">GD</th><th className="num">Pts</th><th>Top scorer</th><th>Trophies</th></tr></thead>
    <tbody>{list.slice().reverse().map(({ e, lt, me, finished, trophies, top, honours }) => <Fragment key={e.key}><tr className="click" onClick={() => open(e.key)}>
      <td><b>{e.key}</b>{e.live && !finished ? <small className="dim"> so far</small> : null}</td><td>{lt?.t.name.replace(/\s*\(\d\)$/, '') ?? '–'}</td><td className="num">{me?.pos ?? '–'}</td><td className="num">{me?.p ?? '–'}</td><td className="num">{me ? `${me.w}-${me.d}-${me.l}` : '–'}</td><td className="num">{me ? `${me.gf - me.ga > 0 ? '+' : ''}${me.gf - me.ga}` : '–'}</td><td className="num"><b>{me?.pts ?? '–'}</b></td>
      <td>{top && top[1] > 0 ? <>{pName(e, top[0])} <span className="dim">{top[1]}</span></> : '–'}</td><td>{trophies.length ? trophies.map(t => <span key={t} className="trophy small">🏆 {t}</span>) : <span className="dim">–</span>}</td></tr>
      {honours.length > 0 && <tr className="hist-awards" onClick={() => open(e.key)}><td></td><td colSpan={8}>{honours.map(h => <span key={h} className="honour">★ {h}</span>)}</td></tr>}</Fragment>)}</tbody></table></div>
}
export { avgOf }
