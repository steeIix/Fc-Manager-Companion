// Countries: strongest nations by their best possible XI, each nation's XI, bench, manager and called-up squad,
// and a National Team of the Year from each season's competitive internationals.
import { useMemo, useState } from 'react'
import { posGroup, type Player, type World } from './model'
import { useSeasons, cupsOf, type SeasonEntry } from './Seasons'
import { editionOf } from './season'
import type { Cup } from './fc27comps'
import { Logo } from './Logo'
import { concluded } from './Advisor'
import { nationsOf, nationalTeamOfYear, FORMATIONS, type Nation } from './nations'

const Pos = ({ p }: { p: string }) => <span className={'pos ' + posGroup(p).toLowerCase()}>{p}</span>

/** Cups of a season, with World Cups / Euros taken from whichever save holds most of the edition that ends that season. */
function seasonCups(seasons: SeasonEntry[], e: SeasonEntry): Cup[] {
  const start = parseInt(e.key), intlEd = (s: SeasonEntry, id: number) => { const c = s.rec.comps.find(x => x.id === id); return c?.kind === 'international' ? editionOf(c.name, s.rec.asOf) : null }
  const own = cupsOf(e).filter(c => intlEd(e, c.comp) == null)
  const best = new Map<number, { cup: Cup; asOf: number }>()
  for (const s of seasons) for (const c of cupsOf(s)) if (intlEd(s, c.comp) === start + 1) { const o = best.get(c.comp); if (!o || o.asOf < s.rec.asOf) best.set(c.comp, { cup: c, asOf: s.rec.asOf }) }
  return [...own, ...[...best.values()].map(x => x.cup)]
}

export function Countries({ world, gameId, pick, openClub }: { world: World; gameId?: string; pick: (p: Player) => void; openClub: (id: number) => void }) {
  const nations = useMemo(() => nationsOf(world), [world])
  const [tab, setTab] = useState<'strongest' | 'year'>('strongest')
  const [sel, setSel] = useState<string | null>(null)
  const nation = nations.find(n => n.nation === sel)
  return <>
    <h1>Countries</h1>
    <p className="sub">Every nation's best possible XI from all its players, in whichever formation suits them best, with the bench, the manager and the squad he actually called up. Ranked by strength, plus a National Team of the Year from each season's competitive internationals.</p>
    <div className="seg club-tabs">{([['strongest', `Strongest nations (${nations.length})`], ['year', 'National Team of the Year']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setSel(null) }}>{l}</button>)}</div>
    {nation ? <NationView n={nation} rank={nations.indexOf(nation) + 1} back={() => setSel(null)} pick={pick} openClub={openClub} world={world} />
      : tab === 'strongest' ? <Strongest nations={nations} open={setSel} pick={pick} />
      : <OfTheYear world={world} gameId={gameId} nations={nations} open={setSel} />}
  </>
}

function Strongest({ nations, open, pick }: { nations: Nation[]; open: (n: string) => void; pick: (p: Player) => void }) {
  return <div className="table-scroll"><table className="fc-table nations">
    <thead><tr><th>#</th><th>Nation</th><th>Manager</th><th>Best XI</th><th title="85% best XI, 15% bench">Strength</th><th>Bench</th><th title="The game's rating of the squad he called up">Squad (game)</th><th>Formation</th><th>Best player</th></tr></thead>
    <tbody>{nations.map((n, i) => <tr key={n.nation} className="clickable" onClick={() => open(n.nation)}>
      <td>{i + 1}</td>
      <td className="nat-name">{n.team ? <Logo team={n.team} size={18} /> : <span className="nat-dot" />}<b>{n.team?.name ?? n.nation}</b></td>
      <td>{n.manager ?? <span className="dim small">not in the game</span>}</td>
      <td><b>{n.best!.avg.toFixed(1)}</b></td><td>{n.best!.strength.toFixed(1)}</td><td>{n.best!.benchAvg.toFixed(1)}</td>
      <td>{n.team ? n.team.game.ovr : '–'}</td><td>{n.best!.formation}</td>
      <td>{n.topPlayer && <button className="text-btn" onClick={e => { e.stopPropagation(); pick(n.topPlayer!) }}>{n.topPlayer.name} ({n.topPlayer.ovr})</button>}</td>
    </tr>)}</tbody></table></div>
}

function NationView({ n, rank, back, pick, openClub, world }: { n: Nation; rank: number; back: () => void; pick: (p: Player) => void; openClub: (id: number) => void; world: World }) {
  const b = n.best!, rows = FORMATIONS[b.formation]
  const inXI = new Set(b.xi.map(x => x.p.id)), inBest = new Set([...inXI, ...b.bench.map(p => p.id)])
  const left = b.xi.map(x => x.p).concat(b.bench).filter(p => n.called.length && !n.called.includes(p))
  const order = ['GK', 'CB', 'RB', 'LB', 'RWB', 'LWB', 'CDM', 'CM', 'CAM', 'RM', 'LM', 'RW', 'LW', 'CF', 'ST']
  const called = n.called.slice().sort((a, c) => order.indexOf(a.pos) - order.indexOf(c.pos) || c.ovr - a.ovr)
  const Card = ({ p, slot, value }: { p: Player; slot: string; value: number }) => { const t = world.teamById.get(p.teamId)
    return <button className="pitch-card" onClick={() => pick(p)} title={`${p.name}, ${p.pos} at ${p.team}${value !== p.ovr ? ` (plays ${slot} at about ${value})` : ''}`}>
      <span className="pc-ovr">{p.ovr}</span><span className="pc-slot">{slot}</span>
      <span className="pc-name">{p.name}</span><span className="pc-club">{t?.name ?? p.team}</span></button> }
  return <div className="nation">
    <button className="link-btn" onClick={back}>← All nations</button>
    <header className="nation-head">
      {n.team && <Logo team={n.team} size={40} />}
      <div><h2>{n.team?.name ?? n.nation} <span className="dim small">#{rank} strongest</span></h2>
        <div className="small">{n.manager ? <>Manager <b>{n.manager}</b></> : <span className="dim">No national team in the game: this is the side its players would make.</span>}
          {' · '}Best XI <b>{b.avg.toFixed(1)}</b> · bench {b.benchAvg.toFixed(1)} · {b.formation}{n.team ? <> · the game rates his squad <b>{n.team.game.ovr}</b></> : null} · {n.players.length} players</div></div>
    </header>
    <div className="nation-body">
      <section className="pitch">{rows.map((r, ri) => <div key={ri} className="pitch-row">{r.map((s, ci) => { const x = b.xi.find(y => y.row === ri && y.col === ci)!; return <Card key={ci} p={x.p} slot={s} value={x.value} /> })}</div>)}</section>
      <aside className="nation-side">
        <h3>Bench</h3>
        <ul className="nat-list">{b.bench.map(p => <li key={p.id}><Pos p={p.pos} /> <button className="text-btn" onClick={() => pick(p)}>{p.name}</button> <b>{p.ovr}</b> <span className="dim small">{p.age} · <button className="text-btn" onClick={() => openClub(p.teamId)}>{p.team}</button></span></li>)}</ul>
        {n.called.length > 0 && <>
          <h3>Called up by {n.manager ?? 'the manager'} <span className="dim small">({n.called.length})</span></h3>
          <ul className="nat-list">{called.map(p => <li key={p.id} className={inXI.has(p.id) ? 'nat-xi' : inBest.has(p.id) ? '' : 'nat-out'}>
            <Pos p={p.pos} /> <button className="text-btn" onClick={() => pick(p)}>{p.name}</button> <b>{p.ovr}</b> <span className="dim small">{p.team}</span>
            {inXI.has(p.id) ? <span className="nat-tag">best XI</span> : !inBest.has(p.id) ? <span className="nat-tag out">not in the best 23</span> : null}</li>)}</ul>
          {left.length > 0 && <><h3>Left out <span className="dim small">(in the best 23, not called up)</span></h3>
            <ul className="nat-list">{left.map(p => <li key={p.id}><Pos p={p.pos} /> <button className="text-btn" onClick={() => pick(p)}>{p.name}</button> <b>{p.ovr}</b> <span className="dim small">{p.team}</span></li>)}</ul></>}
        </>}
      </aside>
    </div>
  </div>
}

function OfTheYear({ world, gameId, nations, open }: { world: World; gameId?: string; nations: Nation[]; open: (n: string) => void }) {
  const seasons = useSeasons(world, gameId)
  const list = useMemo(() => seasons.map(e => ({ e, res: nationalTeamOfYear(e.rec, seasonCups(seasons, e)) })).filter(x => x.res.length), [seasons])
  const [key, setKey] = useState('')
  // Default: the latest season that's over (a summer save's new season has barely started).
  const done = new Map(list.map((x, i) => [x.e.key, concluded(x.e, i < list.length - 1)]))
  const cur = list.find(x => x.e.key === key) ?? [...list].reverse().find(x => done.get(x.e.key)) ?? list[list.length - 1]
  if (!cur) return <p className="dim">No competitive internationals in your stored seasons yet.</p>
  const nationOfTeam = new Map(nations.filter(n => n.team).map(n => [n.team!.id, n.nation]))
  return <>
    <div className="sd-season"><span className="dim small">Season</span><div className="seg">{list.map(x => <button key={x.e.key} className={x === cur ? 'on' : ''} onClick={() => setKey(x.e.key)}>{x.e.key}{!done.get(x.e.key) && <span className="sd-live"> · in progress</span>}</button>)}</div>
      <span className="small dim">Competitive internationals only (friendlies left out). A World Cup or Euro counts for the season that ends that summer.</span></div>
    <ol className="ntoy">{cur.res.slice(0, 20).map((r, i) => { const t = world.teamById.get(r.team), nat = nationOfTeam.get(r.team)
      return <li key={r.team} className={i === 0 ? 'top' : ''}>
        <span className="ntoy-rank">{i + 1}</span>
        {t && <Logo team={t} size={i === 0 ? 34 : 22} />}
        <div className="ntoy-main"><button className="text-btn" disabled={!nat} onClick={() => nat && open(nat)}><b>{t?.name ?? `Team ${r.team}`}</b></button>
          {i === 0 && <span className="ntoy-award">National Team of the Year</span>}
          <div className="small dim">{r.detail.join(' · ')}{world.managers.get(r.team) ? ` · ${world.managers.get(r.team)}` : ''}</div></div>
        <span className="ntoy-score">{r.score.toFixed(1)}</span>
      </li> })}</ol>
    <details className="small dim"><summary>How it's scored</summary>
      <p>Points per game × 15 + goal difference per game × 6 + 0.5 per game played (up to 12), plus how far they went in a World Cup (full) or Euro / continental tournament (¾): group stage 0, knockout round 3, last 16 8, quarter-finals 14, semi-finals 22, final 32, winners 45.</p></details>
  </>
}
