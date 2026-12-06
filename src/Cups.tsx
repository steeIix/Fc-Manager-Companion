// Cups & Europe: every cup, European and international competition in a season, with its tables and knockout tree.
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { World } from './model'
import { useSeasons, cupsOf, keyPicks, type SeasonEntry } from './Seasons'
import { played, tieWinner, type Cup, type CupGroup, type CupStage, type GRow } from './fc27comps'
import { Logo } from './Logo'
import { editionOf } from './season'

type Comp = { id: number; name: string; kind: string; nation?: string }
/** Clicking a club pins its tournament card; several can be pinned to compare. */
type Pin = { pinned: Set<number>; toggle: (team: number) => void }
const GROUP_ORDER = ['Europe', 'International', 'Other continents']

function Crest({ id, e, world, size = 18 }: { id: number; e: SeasonEntry; world: World; size?: number }) {
  const t = world.teamById.get(id), name = id < 0 ? 'To be decided' : e.teams.get(id)?.name ?? t?.name ?? `Club #${id}`
  return <span className={'with-crest' + (id < 0 ? ' tbd' : '')}>{t ? <Logo team={t} size={size} /> : <span className="crest-ph" style={{ width: size, height: size }} />}<span>{name}</span></span>
}

export function Cups({ world, gameId, openClub }: { world: World; gameId?: string; openClub: (id: number) => void }) {
  const seasons = useSeasons(world, gameId)
  // A World Cup or Euro belongs to the season that ends the summer it's played (like the stats, see creditTournaments).
  // It's shown there, from whichever save holds the most of it: often the next season's summer save.
  const perSeason = useMemo(() => {
    const start = (k: string) => parseInt(k), edOf = (s: SeasonEntry, id: number) => { const c = s.rec.comps.find(x => x.id === id); return c?.kind === 'international' ? editionOf(c.name, s.rec.asOf) : undefined }
    const best = new Map<string, { cup: Cup; comp: Comp; asOf: number }>()   // `${edition}:${comp}`
    for (const s of seasons) for (const c of cupsOf(s)) { const ed = edOf(s, c.comp); if (ed == null) continue
      const k = ed + ':' + c.comp, o = best.get(k); if (!o || o.asOf < s.rec.asOf) best.set(k, { cup: c, comp: s.rec.comps.find(x => x.id === c.comp)!, asOf: s.rec.asOf }) }
    return seasons.map(s => {
      const own = cupsOf(s).filter(c => edOf(s, c.comp) == null).map(c => ({ cup: c, comp: s.rec.comps.find(x => x.id === c.comp) as Comp | undefined }))
      const intl = [...best].filter(([k]) => +k.split(':')[0] === start(s.key) + 1).map(([k, v]) => ({ cup: v.cup, comp: { ...v.comp, name: `${v.comp.name} ${k.split(':')[0]}` } as Comp | undefined }))
      return { e: s, list: [...own, ...intl] }
    }).filter(x => x.list.length)
  }, [seasons])
  const withCups = perSeason.map(x => x.e)
  const [key, setKey] = useState(''), [sel, setSel] = useState(-1)
  const cur0 = perSeason.find(x => x.e.key === key) ?? perSeason[perSeason.length - 1]
  const e = cur0?.e
  const comps = useMemo(() => (cur0?.list ?? []).map(x => ({ cup: x.cup, comp: x.comp ?? { id: x.cup.comp, name: `Competition ${x.cup.comp}`, kind: 'cup' } as Comp }))
    .filter(x => !/Friendl/i.test(x.comp.name)), [cur0])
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
  const [pinned, setPinned] = useState<Set<number>>(new Set()), [dockMin, setDockMin] = useState(false)
  useEffect(() => setPinned(new Set()), [comp.id, e])
  const pin: Pin = { pinned, toggle: t => t >= 0 && setPinned(o => { const n = new Set(o); n.has(t) ? n.delete(t) : n.add(t); return n }) }
  return <div className={'cup-view' + (comp.kind === 'continental' ? ' uefa-theme' : '') + (pinned.size && !dockMin ? ' has-dock' : '')}>
    <div className="cup-head"><div><span className="arch-kicker">{e.key}{comp.nation ? ` · ${comp.nation}` : ''}</span><h2>{comp.name}</h2></div>
      <div className="cup-status">{final ? <><span className="arch-kicker">Winners</span><b><Crest id={final.winner} e={e} world={world} size={26} /></b><small>Beat {name(final.runnerUp)} {final.score} in the final</small></>
        : finalStage ? <><span className="arch-kicker">Final</span><b>{finalStage.groups[0]?.rows.every(r => r.team >= 0) ? finalStage.groups[0].rows.map(r => name(r.team)).join(' v ') : 'To be decided'}</b><small>Not played yet in this save</small></>
        : <><span className="arch-kicker">Status</span><b>In progress</b><small>Latest round: {(cup.stages.filter(s => s.groups.some(g => g.rows.some(r => played(r) > 0))).pop() ?? cup.stages[cup.stages.length - 1]).name}</small></>}</div></div>
    <p className="dim small run-hint">Click any club to pin its run in this competition, with its manager and key players. Pinned cards stay docked at the bottom of the screen while you scroll; pin several to compare.</p>
    {tables.map((st, i) => <StageTables key={'t' + i} st={st} e={e} world={world} pin={pin} />)}
    {tree.length > 0 && <><h3 className="section-h">Knockout rounds</h3><Bracket stages={tree} e={e} world={world} pin={pin} /></>}
    {pinned.size > 0 && createPortal(<div className={'run-dock' + (comp.kind === 'continental' ? ' uefa' : '') + (dockMin ? ' min' : '')}><div className="run-dock-head"><b>Pinned · {comp.name}</b><button className="link-btn" onClick={() => setDockMin(m => !m)}>{dockMin ? 'Show' : 'Hide'}</button><button className="link-btn" onClick={() => setPinned(new Set())}>Clear</button></div>
      {!dockMin && <div className="run-cards">{[...pinned].map(t => <RunCard key={t} team={t} cup={cup} comp={comp} e={e} world={world} openClub={openClub} close={() => pin.toggle(t)} />)}</div>}</div>, document.body)}
    {early.length > 0 && <><h3 className="section-h">{tree.length ? 'Earlier rounds' : 'Rounds played'}</h3>{early.slice().reverse().map((st, i) => <details key={i} className="early-round"><summary>{st.name} <span className="dim">· {st.groups.length} ties</span></summary><div className="tie-list">{st.groups.map((g, k) => <Tie key={k} g={g} e={e} world={world} pin={pin} />)}</div></details>)}</>}
  </div>
}

// ---- Tables: a league phase (one big table) or groups (several small ones)
function StageTables({ st, e, world, pin }: { st: CupStage; e: SeasonEntry; world: World; pin: Pin }) {
  const single = st.groups.length === 1
  return <section className="cup-stage"><h3 className="section-h">{st.name}</h3>
    <div className={single ? '' : 'group-grid'}>{st.groups.map((g, i) => <GroupTable key={i} g={g} title={single ? '' : g.name || `Group ${String.fromCharCode(65 + i)}`} big={single} e={e} world={world} pin={pin} />)}</div>
    {single && st.groups[0].rows.length >= 30 && <div className="zone-legend"><span className="z-ko"><i />Round of 16</span><span className="z-po"><i />Knockout play-offs</span></div>}
  </section>
}
function GroupTable({ g, title, big, e, world, pin }: { g: CupGroup; title: string; big: boolean; e: SeasonEntry; world: World; pin: Pin }) {
  const rows = g.rows.filter(r => r.team >= 0).map(r => ({ r, p: played(r), w: r.hw + r.aw, d: r.hd + r.ad, l: r.hl + r.al, gf: r.hgf + r.agf, ga: r.hga + r.aga }))
    .sort((a, b) => b.r.pts - a.r.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf)
  const n = rows.length, zone = (i: number) => n >= 30 ? (i < 8 ? 'z-ko' : i < 24 ? 'z-po' : '') : i < 2 ? 'z-ko' : ''
  return <div className="cup-table">{title && <h4>{title}</h4>}
    <div className={'fc-table' + (big ? '' : ' compact')}>
      <div className="fc-head"><span>Pos</span><span>Club</span><span>P</span><span>W</span><span>D</span><span>L</span><span className="hide-s">GF</span><span className="hide-s">GA</span><span>GD</span><span>Pts</span></div>
      {rows.map((x, i) => <div key={x.r.team} className={'fc-row ' + zone(i) + (x.r.team === world.career.clubId ? ' user' : '') + (pin.pinned.has(x.r.team) ? ' pinned' : '')} onClick={() => pin.toggle(x.r.team)}>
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
function Bracket({ stages, e, world, pin }: { stages: CupStage[]; e: SeasonEntry; world: World; pin: Pin }) {
  const cols = orderStages(stages), h = Math.max(...cols.map(c => c.length)) * 92
  return <div className="bracket-scroll"><div className="bracket" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(170px, 1fr))` }}>
    {cols.map((col, k) => <div key={k} className="br-col"><div className="br-title">{stages[k].name}</div>
      <div className="br-ties" style={{ height: h }}>{col.map((g, i) => <Tie key={i} g={g} e={e} world={world} pin={pin} final={k === cols.length - 1 && col.length === 1} />)}</div></div>)}
  </div></div>
}
function Tie({ g, e, world, pin, final }: { g: CupGroup; e: SeasonEntry; world: World; pin: Pin; final?: boolean }) {
  const w = tieWinner(g), [a, b] = g.rows
  if (!a || !b) return null
  const agg = (r: GRow) => r.hgf + r.agf, legs = played(a) >= 2
  const level = played(a) > 0 && agg(a) === agg(b) && w != null
  const line = (r: GRow, i: number) => <div key={i} className={'tie-team' + (w === i ? ' win' : w != null ? ' out' : '') + (pin.pinned.has(r.team) ? ' pinned' : '')} onClick={() => pin.toggle(r.team)}>
    <Crest id={r.team} e={e} world={world} size={16} /><b>{played(r) ? agg(r) : ''}</b></div>
  return <div className={'tie' + (final ? ' final' : '') + (played(a) ? '' : ' upcoming')}>
    {line(a, 0)}{line(b, 1)}
    {(legs || level) && <div className="tie-note">{legs ? `${a.hgf}–${b.agf} · ${b.hgf}–${a.agf}` : ''}{legs && level ? ' · ' : ''}{level ? (legs ? 'level on aggregate' : 'won on penalties') : ''}</div>}
  </div>
}

/** A club's run in this competition: each round's result, its manager and its key players in this competition. */
function RunCard({ team, cup, comp, e, world, openClub, close }: { team: number; cup: Cup; comp: Comp; e: SeasonEntry; world: World; openClub: (id: number) => void; close: () => void }) {
  const name = (id: number) => id < 0 ? 'TBD' : e.teams.get(id)?.name ?? world.teamById.get(id)?.name ?? `#${id}`
  const steps: { stage: string; text: string; res: 'w' | 'l' | 'p' | 't' }[] = []
  for (const st of cup.stages) for (const g of st.groups) {
    const i = g.rows.findIndex(r => r.team === team); if (i < 0) continue
    if (st.kind === 'table') {
      const sorted = g.rows.filter(r => r.team >= 0).slice().sort((a, b) => b.pts - a.pts || (b.hgf + b.agf - b.hga - b.aga) - (a.hgf + a.agf - a.hga - a.aga))
      const r = g.rows[i], pos = sorted.indexOf(r) + 1, p = played(r)
      steps.push({ stage: st.name, text: p ? `${pos}${['th', 'st', 'nd', 'rd'][pos % 10 > 3 || [11, 12, 13].includes(pos % 100) ? 0 : pos % 10]} · ${r.pts} pts from ${p}` : 'not started', res: 't' })
    } else {
      const me = g.rows[i], op = g.rows[1 - i]; if (!op) continue
      const w = tieWinner(g), gf = me.hgf + me.agf, ga = op.hgf + op.agf
      steps.push({ stage: st.name, text: played(me) ? `${gf}–${ga} v ${name(op.team)}` : `v ${name(op.team)} (to play)`, res: w == null ? 'p' : w === i ? 'w' : 'l' })
    }
  }
  const mgr = e.rec.managers.find(m => m[0] === team)?.[1], picks = keyPicks(e, team, comp.id, false)
  const won = e.rec.finals.find(f => f.comp === comp.id)?.winner === team
  return <div className={'run-card' + (won ? ' champion' : '')}>
    <div className="run-head"><Crest id={team} e={e} world={world} size={20} />{won && <span className="champ-tag">Winners</span>}<button className="run-x" onClick={close} aria-label="Unpin">×</button></div>
    <ol className="run-steps">{steps.map((s, i) => <li key={i} className={'r-' + s.res}><span>{s.stage}</span><b>{s.text}</b></li>)}</ol>
    <ul className="run-people"><li><span>Manager</span><b>{mgr ?? '–'}</b><small /></li>
      {picks.map(k => <li key={k.pid}><span>{k.label}</span><b>{e.people.get(k.pid)?.name ?? world.playerById.get(k.pid)?.name ?? `#${k.pid}`}</b><small>{k.stat}</small></li>)}
      {!picks.length && <li className="dim small">No player stats for this competition.</li>}</ul>
    {world.teamById.has(team) && <button className="link-btn" onClick={() => openClub(team)}>Club page →</button>}
  </div>
}
