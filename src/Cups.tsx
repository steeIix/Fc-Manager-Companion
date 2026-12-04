// Cups & Europe: every cup, European and international competition in a season, with its tables and knockout tree.
import { useMemo, useState } from 'react'
import type { World } from './model'
import { useSeasons, cupsOf, type SeasonEntry } from './Seasons'
import { played, tieWinner, type Cup, type CupGroup, type CupStage, type GRow } from './fc27comps'
import { Logo } from './Logo'
import { editionOf } from './season'

type Comp = { id: number; name: string; kind: string; nation?: string }
const GROUP_ORDER = ['Europe', 'International', 'Other continents']

function Crest({ id, e, world, size = 18 }: { id: number; e: SeasonEntry; world: World; size?: number }) {
  const t = world.teamById.get(id), name = id < 0 ? 'To be decided' : e.teams.get(id)?.name ?? t?.name ?? `Club #${id}`
  return <span className={'with-crest' + (id < 0 ? ' tbd' : '')}>{t ? <Logo team={t} size={size} /> : <span className="crest-ph" style={{ width: size, height: size }} />}<span>{name}</span></span>
}

export function Cups({ world, gameId, openClub }: { world: World; gameId?: string; openClub: (id: number) => void }) {
  const seasons = useSeasons(world, gameId)
  const withCups = seasons.filter(s => cupsOf(s).length)
  const [key, setKey] = useState(''), [sel, setSel] = useState(-1)
  const e = withCups.find(s => s.key === key) ?? withCups[withCups.length - 1]
  const cups = e ? cupsOf(e) : []
  const comps = useMemo(() => {
    const byId = new Map<number, Comp>(e?.rec.comps.map(c => [c.id, c]) ?? [])
    // World Cup / Euro stay in the save until the next edition: name the edition.
    const label = (c: Comp): Comp => c.kind === 'international' && e && editionOf(c.name, e.rec.asOf) ? { ...c, name: `${c.name} ${editionOf(c.name, e.rec.asOf)}` } : c
    return cups.map(c => ({ cup: c, comp: label(byId.get(c.comp) ?? { id: c.comp, name: `Competition ${c.comp}`, kind: 'cup' }) }))
      .filter(x => !/Friendl/i.test(x.comp.name))
  }, [e, cups])
  if (!e) return <><h1>Cups & Europe</h1><p className="sub">No cup data yet. FC 27 saves from this version on carry every cup's tables and knockout rounds; open or re-read an FC 27 save.</p></>
  const groupOf = (c: Comp) => c.kind === 'continental' ? (/^UEFA /.test(c.name) ? 'Europe' : 'Other continents') : c.kind === 'international' ? 'International' : c.nation ?? 'Other cups'
  const groups = new Map<string, typeof comps>(); for (const x of comps) { const g = groupOf(x.comp); (groups.get(g) ?? groups.set(g, []).get(g)!).push(x) }
  const ordered = [...groups.entries()].sort((a, b) => (GROUP_ORDER.indexOf(a[0]) + 1 || 9) - (GROUP_ORDER.indexOf(b[0]) + 1 || 9) || a[0].localeCompare(b[0]))
  const ucl = comps.find(x => x.comp.name === 'UEFA Champions League')
  const cur = comps.find(x => x.comp.id === sel) ?? ucl ?? comps[0]
  return <>
    <h1>Cups & Europe</h1>
    <p className="sub">Every cup, European and international competition in the season: league phases and groups as tables, knockout rounds as a bracket. Earlier seasons come from the save you kept for each one.</p>
    <div className="season-chips">{withCups.map(s => <button key={s.key} className={s === e ? 'on' : ''} onClick={() => setKey(s.key)}>{s.key}<small>{s.live ? 'current save' : 'stored'}</small></button>)}</div>
    <div className="cup-picker">{ordered.map(([g, list]) => <div key={g} className="cup-group"><span className="arch-kicker">{g}</span><div>{list.map(x => <button key={x.comp.id} className={(x === cur ? 'on ' : '') + (x.comp.kind === 'continental' ? 'uefa' : '')} onClick={() => setSel(x.comp.id)}>{x.comp.kind === 'continental' ? x.comp.name.replace(/^UEFA /, '') : x.comp.name}</button>)}</div></div>)}</div>
    {cur && <CupView cup={cur.cup} comp={cur.comp} e={e} world={world} openClub={openClub} />}
  </>
}

function CupView({ cup, comp, e, world, openClub }: { cup: Cup; comp: Comp; e: SeasonEntry; world: World; openClub: (id: number) => void }) {
  const final = e.rec.finals.find(f => f.comp === comp.id)
  // Qualifying rounds come before the main event: list them with the early rounds, not in the bracket.
  const isQual = (s: CupStage) => /Qualif|Play-off round|Preliminary/i.test(s.name)
  const ko = cup.stages.filter(s => s.kind === 'knockout' && !isQual(s)), quals = cup.stages.filter(s => s.kind === 'knockout' && isQual(s)), tables = cup.stages.filter(s => s.kind === 'table')
  // The bracket shows the last rounds (up to 16 ties); bigger early rounds are listed as results.
  let cut = ko.length; while (cut > 0 && ko[cut - 1].groups.length <= 16 && ko.length - cut < 5) cut--
  const early = [...quals, ...ko.slice(0, cut)], tree = ko.slice(cut)
  const lastKo = ko[ko.length - 1], finalStage = lastKo && /Final/i.test(lastKo.name) && !/Semi|Quarter/i.test(lastKo.name) ? lastKo : undefined
  const name = (id: number) => id < 0 ? 'TBD' : e.teams.get(id)?.name ?? world.teamById.get(id)?.name ?? `#${id}`
  return <div className={'cup-view' + (comp.kind === 'continental' ? ' uefa-theme' : '')}>
    <div className="cup-head"><div><span className="arch-kicker">{e.key}{comp.nation ? ` · ${comp.nation}` : ''}</span><h2>{comp.name}</h2></div>
      <div className="cup-status">{final ? <><span className="arch-kicker">Winners</span><b><Crest id={final.winner} e={e} world={world} size={26} /></b><small>Beat {name(final.runnerUp)} {final.score} in the final</small></>
        : finalStage ? <><span className="arch-kicker">Final</span><b>{finalStage.groups[0]?.rows.every(r => r.team >= 0) ? finalStage.groups[0].rows.map(r => name(r.team)).join(' v ') : 'To be decided'}</b><small>Not played yet in this save</small></>
        : <><span className="arch-kicker">Status</span><b>In progress</b><small>Latest round: {(cup.stages.filter(s => s.groups.some(g => g.rows.some(r => played(r) > 0))).pop() ?? cup.stages[cup.stages.length - 1]).name}</small></>}</div></div>
    {tables.map((st, i) => <StageTables key={'t' + i} st={st} e={e} world={world} openClub={openClub} />)}
    {tree.length > 0 && <><h3 className="section-h">Knockout rounds</h3><Bracket stages={tree} e={e} world={world} openClub={openClub} /></>}
    {early.length > 0 && <><h3 className="section-h">{tree.length ? 'Earlier rounds' : 'Rounds played'}</h3>{early.slice().reverse().map((st, i) => <details key={i} className="early-round"><summary>{st.name} <span className="dim">· {st.groups.length} ties</span></summary><div className="tie-list">{st.groups.map((g, k) => <Tie key={k} g={g} e={e} world={world} openClub={openClub} />)}</div></details>)}</>}
  </div>
}

// ---- Tables: a league phase (one big table) or groups (several small ones)
function StageTables({ st, e, world, openClub }: { st: CupStage; e: SeasonEntry; world: World; openClub: (id: number) => void }) {
  const single = st.groups.length === 1
  return <section className="cup-stage"><h3 className="section-h">{st.name}</h3>
    <div className={single ? '' : 'group-grid'}>{st.groups.map((g, i) => <GroupTable key={i} g={g} title={single ? '' : g.name || `Group ${String.fromCharCode(65 + i)}`} big={single} e={e} world={world} openClub={openClub} />)}</div>
    {single && st.groups[0].rows.length >= 30 && <div className="zone-legend"><span className="z-ko"><i />Round of 16</span><span className="z-po"><i />Knockout play-offs</span></div>}
  </section>
}
function GroupTable({ g, title, big, e, world, openClub }: { g: CupGroup; title: string; big: boolean; e: SeasonEntry; world: World; openClub: (id: number) => void }) {
  const rows = g.rows.filter(r => r.team >= 0).map(r => ({ r, p: played(r), w: r.hw + r.aw, d: r.hd + r.ad, l: r.hl + r.al, gf: r.hgf + r.agf, ga: r.hga + r.aga }))
    .sort((a, b) => b.r.pts - a.r.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf)
  const n = rows.length, zone = (i: number) => n >= 30 ? (i < 8 ? 'z-ko' : i < 24 ? 'z-po' : '') : i < 2 ? 'z-ko' : ''
  return <div className="cup-table">{title && <h4>{title}</h4>}
    <div className={'fc-table' + (big ? '' : ' compact')}>
      <div className="fc-head"><span>Pos</span><span>Club</span><span>P</span><span>W</span><span>D</span><span>L</span><span className="hide-s">GF</span><span className="hide-s">GA</span><span>GD</span><span>Pts</span></div>
      {rows.map((x, i) => <div key={x.r.team} className={'fc-row ' + zone(i) + (x.r.team === world.career.clubId ? ' user' : '')} onClick={() => world.teamById.has(x.r.team) && openClub(x.r.team)}>
        <span className="fc-pos">{i + 1}</span><span className="fc-club"><Crest id={x.r.team} e={e} world={world} /></span><span>{x.p}</span><span>{x.w}</span><span>{x.d}</span><span>{x.l}</span><span className="hide-s">{x.gf}</span><span className="hide-s">{x.ga}</span><span>{x.gf - x.ga > 0 ? '+' : ''}{x.gf - x.ga}</span><span className="fc-pts">{x.r.pts}</span></div>)}
    </div></div>
}

// ---- Knockout bracket: each round's ties ordered so winners line up with the next round
function orderStages(stages: CupStage[]): CupGroup[][] {
  const cols = stages.map(s => s.groups.slice())
  for (let k = cols.length - 2; k >= 0; k--) {
    const next = cols[k + 1].flatMap(g => g.rows.map(r => r.team)).filter(t => t >= 0)
    const pos = (g: CupGroup) => { const i = Math.min(...g.rows.map(r => { const j = next.indexOf(r.team); return j < 0 ? 1e9 : j })); return i }
    cols[k] = cols[k].map((g, i) => ({ g, i, p: pos(g) })).sort((a, b) => a.p - b.p || a.i - b.i).map(x => x.g)
  }
  return cols
}
function Bracket({ stages, e, world, openClub }: { stages: CupStage[]; e: SeasonEntry; world: World; openClub: (id: number) => void }) {
  const cols = orderStages(stages), h = Math.max(...cols.map(c => c.length)) * 92
  return <div className="bracket-scroll"><div className="bracket" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(170px, 1fr))` }}>
    {cols.map((col, k) => <div key={k} className="br-col"><div className="br-title">{stages[k].name}</div>
      <div className="br-ties" style={{ height: h }}>{col.map((g, i) => <Tie key={i} g={g} e={e} world={world} openClub={openClub} final={k === cols.length - 1 && col.length === 1} />)}</div></div>)}
  </div></div>
}
function Tie({ g, e, world, openClub, final }: { g: CupGroup; e: SeasonEntry; world: World; openClub: (id: number) => void; final?: boolean }) {
  const w = tieWinner(g), [a, b] = g.rows
  if (!a || !b) return null
  const agg = (r: GRow) => r.hgf + r.agf, legs = played(a) >= 2
  const level = played(a) > 0 && agg(a) === agg(b) && w != null
  const line = (r: GRow, i: number) => <div key={i} className={'tie-team' + (w === i ? ' win' : w != null ? ' out' : '')} onClick={() => world.teamById.has(r.team) && openClub(r.team)}>
    <Crest id={r.team} e={e} world={world} size={16} /><b>{played(r) ? agg(r) : ''}</b></div>
  return <div className={'tie' + (final ? ' final' : '') + (played(a) ? '' : ' upcoming')}>
    {line(a, 0)}{line(b, 1)}
    {(legs || level) && <div className="tie-note">{legs ? `${a.hgf}–${b.agf} · ${b.hgf}–${a.agf}` : ''}{legs && level ? ' · ' : ''}{level ? (legs ? 'level on aggregate' : 'won on penalties') : ''}</div>}
  </div>
}
