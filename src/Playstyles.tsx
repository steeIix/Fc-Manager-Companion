// Dynamic PlayStyles: pick a season, pick any player, see the PlayStyles his season has earned (or lost), adjust them,
// and get a Live Editor script for everyone you've changed.
import { useMemo, useState } from 'react'
import { posGroup, type Player, type Team, type World } from './model'
import { useSeasons } from './Seasons'
import { concluded } from './Advisor'
import { seasonLines } from './advisor'
import { evaluate, suggest, seasonStatsOf, playstylesLua, stateOf, PLAYSTYLES, capsFor, type PSState, type PSDef, type PSSeason, type PSSuggestion } from './dynamic'
import { Logo } from './Logo'

const Pos = ({ p }: { p: string }) => <span className={'pos ' + posGroup(p).toLowerCase()}>{p}</span>
const CHANGE: Record<PSSuggestion['change'], string> = { add: 'New', 'add+': 'New +', upgrade: 'Upgrade to +', downgrade: 'Down to PlayStyle', remove: 'Remove' }
const GROUPS = ['Shooting', 'Passing', 'Defending', 'Ball control', 'Physical', 'Goalkeeping']

function Chip({ d, s, from }: { d: PSDef; s: PSState; from?: PSState }) {
  if (s === 'none') return <span className="ps-chip gone" title="Removed">{d.name}</span>
  return <span className={'ps-chip' + (s === 'plus' ? ' plus' : '') + (from && from !== s ? ' changed' : '')}>{d.name}{s === 'plus' ? '+' : ''}</span>
}

export function Playstyles({ world, gameId, pick }: { world: World; gameId?: string; pick: (p: Player) => void }) {
  const seasons = useSeasons(world, gameId)
  const withStats = useMemo(() => { const open = seasons.find(s => s.live)?.key ?? '~'; return seasons.filter(s => s.rec.stats.length && s.key <= open) }, [seasons])
  const over = useMemo(() => new Map(withStats.map((s, i) => [s.key, concluded(s, i < withStats.length - 1)])), [withStats])
  const auto = [...withStats].reverse().find(s => over.get(s.key)) ?? withStats[withStats.length - 1]
  const [chosen, setChosen] = useState(''), sel = withStats.find(s => s.key === chosen) ?? auto
  const [pid, setPid] = useState<number | null>(null), [q, setQ] = useState(''), [grp, setGrp] = useState('')
  // Your edits, per player: the PlayStyles you want (only where they differ from the save).
  const [edits, setEdits] = useState<Map<number, Map<string, PSState>>>(new Map())

  const data = useMemo(() => {
    if (!sel) return null
    const stats = seasonStatsOf(sel.rec)
    const lines = seasonLines(withStats.filter(s => s.key <= sel.key)), z = new Map<number, number>()
    for (const [id, ls] of lines) { const l = ls.find(x => x.season === sel.key); if (l) z.set(id, l.z) }
    // Stand-out seasons: players 75+ with something to change, strongest cases first.
    const board: { p: Player; s: PSSeason; sg: PSSuggestion[]; weight: number }[] = []
    for (const p of world.players) {
      if (p.isSpecial || p.gender || p.ovr < 75 || p.name.startsWith('Unknown')) continue
      const s = stats.get(p.id); if (!s || s.apps < 15) continue
      const sg = suggest(p, evaluate(p, s, z.get(p.id) ?? 0), true).filter(x => x.change !== 'remove' && x.change !== 'downgrade')
      if (!sg.length) continue
      board.push({ p, s, sg, weight: sg.reduce((t, x) => t + (x.score - (x.to === 'plus' ? x.def.plus : x.def.base)) + x.boost, 0) + (p.ovr - 75) * 0.4 })
    }
    board.sort((a, b) => b.weight - a.weight)
    return { stats, z, board }
  }, [sel, withStats, world])

  if (world.version !== 27) return <><h1>Dynamic PlayStyles</h1><p className="sub">Needs FC 27 saves, which carry each player's season stats.</p></>
  if (!sel || !data) return <><h1>Dynamic PlayStyles</h1><p className="sub">No season stats in this save yet.</p></>

  const found = q.trim().length >= 2 ? world.players.filter(p => !p.isSpecial && p.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.ovr - a.ovr).slice(0, 12) : []
  const board = data.board.filter(x => !grp || posGroup(x.p.pos) === grp).slice(0, 40)
  const player = pid != null ? world.playerById.get(pid) : undefined
  const setState = (p: Player, d: PSDef, st: PSState) => setEdits(m => {
    const n = new Map(m), e = new Map(n.get(p.id) ?? [])
    if (st === stateOf(p, d)) e.delete(d.key); else e.set(d.key, st)
    if (e.size) n.set(p.id, e); else n.delete(p.id); return n })
  const queue = [...edits].map(([id, e]) => ({ p: world.playerById.get(id)!, changes: [...e].map(([k, to]) => ({ def: PLAYSTYLES.find(d => d.key === k)!, to })) })).filter(x => x.p)
  const when = `${sel.key}, save of ${world.career.asOf.toISOString().slice(0, 10)}`
  const script = playstylesLua(queue, when)
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([script], { type: 'text/plain' })); a.download = `playstyles-${sel.key.replace('/', '-')}.lua`; a.click(); URL.revokeObjectURL(a.href) }

  return <>
    <h1>Dynamic PlayStyles</h1>
    <p className="sub">PlayStyles earned by what a player actually did. Pick a season and any player: his goals, assists, rating, clean sheets, cards and games are read against what his position usually produces, together with his attributes and roles, and the PlayStyles and PlayStyles+ that season has earned (or lost) are suggested. Change anything, then run the script in Live Editor.</p>
    <div className="sd-season">
      <span className="dim small">Season</span>
      <div className="seg">{withStats.map(s => <button key={s.key} className={s.key === sel.key ? 'on' : ''} onClick={() => setChosen(s.key === auto?.key ? '' : s.key)}>{s.key}{!over.get(s.key) && <span className="sd-live"> · in progress</span>}</button>)}</div>
    </div>
    <div className="dps">
      <aside className="dps-side">
        <input className="dps-search" placeholder="Any player: search by name" value={q} onChange={e => setQ(e.target.value)} />
        {found.length > 0 && <ul className="dps-list">{found.map(p => <li key={p.id}><button className={pid === p.id ? 'on' : ''} onClick={() => { setPid(p.id); setQ('') }}><b>{p.name}</b> <Pos p={p.pos} /> <span className="dim small">{p.ovr} · {p.team}</span></button></li>)}</ul>}
        <h3>Stand-out seasons</h3>
        <div className="seg small">{[['', 'All'], ['ATT', 'ATT'], ['MID', 'MID'], ['DEF', 'DEF'], ['GK', 'GK']].map(([k, l]) => <button key={k} className={grp === k ? 'on' : ''} onClick={() => setGrp(k)}>{l}</button>)}</div>
        <ul className="dps-list">{board.map(({ p, s, sg }) => <li key={p.id}><button className={pid === p.id ? 'on' : ''} onClick={() => setPid(p.id)}>
          <span className="dps-row1"><b>{p.name}</b> <Pos p={p.pos} /> <span className="dim small">{p.ovr}</span>{edits.has(p.id) && <span className="dps-dot" title="In the script">●</span>}</span>
          <span className="dps-row2 small dim">{p.team} · {s.goals} G {s.assists} A{posGroup(p.pos) === 'DEF' || p.pos === 'GK' ? ` ${s.cs} CS` : ''} · {s.avg.toFixed(2)} in {s.apps}</span>
          <span className="dps-row2 small">{sg.map(x => x.def.name + (x.to === 'plus' ? '+' : '')).join(', ')}</span>
        </button></li>)}</ul>
      </aside>
      <section className="dps-main">
        {!player ? <p className="dim">Choose a player from the list, or search for anyone.</p> : <PlayerPanel key={player.id + sel.key} p={player} team={world.teamById.get(player.teamId)} s={data.stats.get(player.id)} z={data.z.get(player.id) ?? 0} season={sel.key}
          edits={edits.get(player.id)} setState={(d, st) => setState(player, d, st)} pick={pick} />}
      </section>
    </div>
    <section className="sd-lua"><h2>Live Editor PlayStyles script</h2>
      <p className="dim small">{queue.length ? `${queue.length} player${queue.length === 1 ? '' : 's'}: ${queue.map(x => `${x.p.name} (${x.changes.map(c => c.def.name + (c.to === 'plus' ? '+' : c.to === 'none' ? ' removed' : '')).join(', ')})`).join('; ')}.` : 'No changes yet: tick suggestions or set PlayStyles on a player and he joins the script.'} In Live Editor, with your career loaded: Lua Engine → paste → Execute. Only the PlayStyles you changed are written; hidden traits are left alone. The game can still add PlayStyles of its own later (through training and development). Back up your save first.</p>
      <div className="bar"><button className="btn primary" disabled={!queue.length} onClick={() => navigator.clipboard?.writeText(script)}>Copy script</button><button className="btn" disabled={!queue.length} onClick={download}>Download .lua</button>
        {queue.length > 0 && <button className="link-btn" onClick={() => setEdits(new Map())}>Clear all</button>}</div>
      {queue.length > 0 && <pre className="sd-code">{script}</pre>}
    </section>
  </>
}

function PlayerPanel({ p, team, s, z, season, edits, setState, pick }: { p: Player; team?: Team; s?: PSSeason; z: number; season: string; edits?: Map<string, PSState>; setState: (d: PSDef, st: PSState) => void; pick: (p: Player) => void }) {
  const evals = useMemo(() => evaluate(p, s, z), [p, s, z])
  const withStats = !!s && s.apps >= 10
  const sg = useMemo(() => suggest(p, evals, withStats), [p, evals, withStats])
  const [why, setWhy] = useState<string | null>(null)
  const want = (d: PSDef) => edits?.get(d.key) ?? stateOf(p, d)
  const caps = capsFor(p.ovr)
  const now = PLAYSTYLES.filter(d => stateOf(p, d) !== 'none'), after = PLAYSTYLES.filter(d => want(d) !== 'none')
  const evalOf = new Map(evals.map(e => [e.def.key, e]))
  const isGK = p.pos === 'GK'
  return <div className="dps-player">
    <header className="dps-head">
      <div><button className="sd-name" onClick={() => pick(p)}>{p.name}</button> <Pos p={p.pos} /> <b className="sd-ovr">{p.ovr}</b> <span className="dim small">{p.age} yrs · {p.positions.join('/')}</span></div>
      <div className="dps-club">{team && <Logo team={team} size={18} />} {p.team}</div>
      <div className="small dim">{p.roles.length ? 'Roles: ' + p.roles.map(r => r.name + r.level).join(', ') : 'No roles listed'}</div>
      <div className="dps-stats">{s ? <>{season}: <b>{s.apps}</b> games · <b>{s.goals}</b> goals · <b>{s.assists}</b> assists · <b>{s.cs}</b> clean sheets · <b>{s.avg.toFixed(2)}</b> average · {s.cards} card points{z ? <> · <b>{z > 0 ? '+' : ''}{z.toFixed(1)}</b> sd against players rated like him</> : null}</> : <>No club games in {season}: suggestions come from his attributes only.</>}</div>
    </header>
    <div className="dps-now"><span className="dim small">Now ({now.length})</span>{now.length ? now.map(d => <Chip key={d.key} d={d} s={stateOf(p, d)} />) : <span className="dim small">none</span>}</div>
    {edits?.size ? <div className="dps-now"><span className="dim small">After ({after.length})</span>{PLAYSTYLES.filter(d => want(d) !== 'none' || stateOf(p, d) !== 'none').map(d => <Chip key={d.key} d={d} s={want(d)} from={stateOf(p, d)} />)}</div> : null}
    <h3>Suggested from {season} <span className="dim small">(at his level: up to {caps.total} PlayStyles, {caps.plus} of them +; at most 3 gains a season)</span></h3>
    {sg.length ? <ul className="dps-sugg">{sg.map(x => { const on = edits?.get(x.def.key) === x.to
      return <li key={x.def.key} className={'ch-' + x.change}>
        <label className="sd-check"><input type="checkbox" checked={on} onChange={() => setState(x.def, on ? stateOf(p, x.def) : x.to)} /></label>
        <span className="dps-ch">{CHANGE[x.change]}</span><Chip d={x.def} s={x.to} />
        <span className="small dim">score {x.score} vs {x.to === 'plus' ? x.def.plus : x.def.base} · season {x.boost > 0 ? '+' : ''}{x.boost}</span>
        <button className="link-btn" onClick={() => setWhy(why === x.def.key ? null : x.def.key)}>{why === x.def.key ? 'Hide' : 'Why'}</button>
        {why === x.def.key && <ul className="sd-why">{x.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
      </li> })}</ul> : <p className="dim small">Nothing his {season} earns that he doesn't already have.</p>}
    {sg.length > 0 && <div className="bar"><button className="btn" onClick={() => sg.forEach(x => (x.change !== 'remove' && x.change !== 'downgrade') && setState(x.def, x.to))}>Tick all gains</button></div>}
    <h3>All PlayStyles <span className="dim small">(set any of them yourself)</span></h3>
    <div className="dps-grid">{GROUPS.filter(g => isGK ? true : g !== 'Goalkeeping').map(g => <div key={g} className="dps-group"><h4>{g}</h4>
      {PLAYSTYLES.filter(d => d.group === g).map(d => { const e = evalOf.get(d.key), cur = stateOf(p, d), w = want(d)
        return <div key={d.key} className={'dps-ps' + (w !== cur ? ' edited' : '')}>
          <span className="dps-name" title={e ? e.reasons.join(' · ') : 'Not a fit for his positions'}>{d.name}{e && <span className="dps-score"> {e.score}</span>}</span>
          <span className="seg tiny">{(['none', 'base', 'plus'] as PSState[]).map(st => <button key={st} className={(w === st ? 'on' : '') + (cur === st ? ' cur' : '')} onClick={() => setState(d, st)}>{st === 'none' ? '–' : st === 'base' ? 'PS' : 'PS+'}</button>)}</span>
        </div> })}</div>)}</div>
  </div>
}
