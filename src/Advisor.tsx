// Sim desk: transfer ideas and rating changes suggested by one season of this career, plus Live Editor scripts.
import { useMemo, useState } from 'react'
import { posGroup, type Player, type Team, type World } from './model'
import { useSeasons, finalStatus, cupsOf, awardsOf, type SeasonEntry } from './Seasons'
import { seasonHonours } from './Honours'
import { leagueWeight, tableOf } from './season'
import { seasonLines, verdictOf, contextOf, ratingSuggestions, transferSuggestions, luaScript, transferLua, money, UCL_STAGE,
  type AwardBoost, type Contract, type Dest, type RatingSuggestion, type TransferKind, type TransferSuggestion, type UclRecord } from './advisor'
import { Logo } from './Logo'
import { useLocks } from './locks'

const Pos = ({ p }: { p: string }) => <span className={'pos ' + posGroup(p).toLowerCase()}>{p}</span>

/** Is this season over? Every tracked league has played all its games and the Champions League final (if there is one) is done.
 *  A season with a later one stored after it is over by definition, whatever date its save was taken. */
export function concluded(e: SeasonEntry, later: boolean): boolean {
  if (later) return true
  const tracked = e.rec.comps.filter(c => c.kind === 'league' && c.leagueId != null && e.rec.tables.some(t => t.league === c.leagueId)).map(c => c.leagueId!)
  const leaguesDone = tracked.length > 0 && tracked.every(l => { const r = tableOf(e.rec, l); return r.length > 0 && r.every(x => x.p === (r.length - 1) * 2) })
  const ucl = e.rec.comps.find(c => c.name === 'UEFA Champions League')
  return leaguesDone && (!ucl || finalStatus(e, ucl.id) !== 'pending')
}

/** Champions League: each club's furthest stage per season (6 = winners, 5 = beaten finalist). */
function uclRecord(entries: SeasonEntry[]): UclRecord {
  const depth = new Map<string, Map<number, number>>()
  const stageDepth = (n: string) => /qualif|play.?off.?round/i.test(n) ? -1 : /semi/i.test(n) ? 4 : /quarter/i.test(n) ? 3 : /16/.test(n) ? 2 : /knockout|play.?off/i.test(n) ? 1 : /final/i.test(n) ? 5 : 0
  for (const e of entries) {
    const c = e.rec.comps.find(x => x.name === 'UEFA Champions League'); if (!c) continue
    const m = new Map<number, number>(), cup = cupsOf(e).find(x => x.comp === c.id)
    for (const st of cup?.stages ?? []) { const d = stageDepth(st.name); if (d < 0) continue
      for (const g of st.groups) for (const r of g.rows) if (r.team >= 0 && r.team !== 0xffffffff) m.set(r.team, Math.max(m.get(r.team) ?? 0, d)) }
    const f = e.rec.finals.find(x => x.comp === c.id); if (f) { m.set(f.winner, 6); m.set(f.runnerUp, 5) }
    depth.set(e.key, m)
  }
  return { depth, seasons: entries.map(e => e.key) }
}

/** Individual awards of a season, turned into rating points: Ballon d'Or-level trophies most, league awards scaled by league strength. Capped at +3. */
function awardBoost(e: SeasonEntry): AwardBoost {
  const leagueOf = new Map<number, string>(); for (const t of e.rec.tables) for (const r of tableOf(e.rec, t.league)) leagueOf.set(r.team, t.name)
  const raw = new Map<number, { w: number; labels: string[] }>()
  const add = (pid: number | undefined, w: number, label: string) => { if (pid == null || w <= 0) return; const x = raw.get(pid) ?? raw.set(pid, { w: 0, labels: [] }).get(pid)!; x.w += w; x.labels.push(label) }
  for (const h of seasonHonours(e).list) {
    if (h.pid == null) continue
    const label = `${h.pending ? 'leading the ' : ''}${h.title}${h.scope ? ` (${h.scope})` : ''}${h.pending ? ' race' : ''}`, half = h.pending ? 0.5 : 1
    if (h.style === 'gold') add(h.pid, (h.title === "Ballon d'Or" ? 3 : 2) * half, label)
    else if (h.style === 'league') { const lw = 0.4 + 0.6 * leagueWeight(leagueOf.get(h.team) ?? ''), base = { 'Player of the Season': 1.5, 'Golden Boot': 1, 'Young Player of the Season': 1 }[h.title] ?? 0.75; add(h.pid, base * lw * half, label) }
    else if (h.style === 'uefa') { const k = /Champions|\bEuro\b|World Cup/.test(h.scope ?? '') ? 1 : /Europa/.test(h.scope ?? '') ? 0.5 : 0.3, base = { 'Player of the Competition': 2, 'Top scorer': 1.25 }[h.title] ?? 0.75; add(h.pid, base * k * half, label) }
  }
  const b = awardsOf(e).ballon; [1, 2].forEach(i => b[i] && add(b[i].pid, 1.5, `Ballon d'Or ${i === 1 ? '2nd' : '3rd'}`))
  const out: AwardBoost = new Map()
  for (const [pid, x] of raw) { const bonus = Math.min(3, Math.round(x.w)); if (bonus >= 1) out.set(pid, { bonus, labels: x.labels }) }
  return out
}

export function Advisor({ world, gameId, pick, openClub }: { world: World; gameId?: string; pick: (p: Player) => void; openClub: (id: number) => void }) {
  const seasons = useSeasons(world, gameId)
  const [tab, setTab] = useState<'transfers' | 'ratings' | 'how'>('transfers')
  const [chosen, setChosen] = useState('')
  // Seasons up to the one in the save you have open: the suggestions (and the Lua scripts) apply to that save.
  const withStats = useMemo(() => { const open = seasons.find(s => s.live)?.key ?? '~'; return seasons.filter(s => s.rec.stats.length && s.key <= open) }, [seasons])
  const over = useMemo(() => new Map(withStats.map((s, i) => [s.key, concluded(s, i < withStats.length - 1)])), [withStats])
  // Default: the most recent season that's finished. Mid-season, that's last season, until a save from after the UCL final arrives.
  const auto = [...withStats].reverse().find(s => over.get(s.key)) ?? withStats[withStats.length - 1]
  const sel = withStats.find(s => s.key === chosen) ?? auto
  const lv = useLocks()
  const data = useMemo(() => {
    void lv
    if (!sel) return null
    const upTo = withStats.filter(s => s.key <= sel.key), ctx = contextOf(sel)
    const lines = seasonLines(upTo), verdicts = new Map([...lines].map(([pid, l]) => [pid, verdictOf(pid, l)]))
    return { verdicts, ctx, ucl: uclRecord(upTo), ratings: ratingSuggestions(world, verdicts, ctx, awardBoost(sel)), used: upTo.map(s => s.key) }
  }, [withStats, sel, world, lv])
  // Rating choices live here so the transfer ideas can be read after them.
  const [rs, setRs] = useState<RateState | null>(null)
  const rate: RateState | null = !data || !sel ? null : rs && rs.key === sel.key ? rs : defaultRate(sel.key, data.ratings)
  const all = data ? [...data.ratings.up, ...data.ratings.down, ...data.ratings.positions] : []
  const adj = useMemo(() => new Map(rate ? all.filter(x => rate.on.has(x.p.id)).map(x => [x.p.id, rate.delta.get(x.p.id) ?? x.delta] as [number, number]).filter(([, d]) => d) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rate, data])
  const transfers = useMemo(() => data ? transferSuggestions(world, data.verdicts, data.ctx, data.ucl, adj) : [], [data, world, adj])
  if (world.version !== 27) return <><h1>Sim desk</h1><p className="sub">The Sim desk needs FC 27 saves, which carry each player's season stats.</p></>
  if (!sel || !data) return <><h1>Sim desk</h1><p className="sub">No season stats in this save yet.</p></>
  const isOver = over.get(sel.key)
  const next = withStats.find(s => s.key > sel.key)
  const when = `${sel.key}, save of ${world.career.asOf.toISOString().slice(0, 10)}`
  const nRate = data.ratings.up.length + data.ratings.down.length + data.ratings.positions.length
  return <>
    <h1>Sim desk</h1>
    <p className="sub">Suggestions, not simulations, for the season that's just been played, focused on superstars and young high-potential players. Each player's {sel.key} is compared with players of the same rating and position{data.used.length > 1 ? ` (earlier seasons count a little: ${data.used.slice(0, -1).join(', ')})` : ''}, allowing for league strength, where his team finished and the Champions League.</p>
    <div className="sd-season">
      <span className="dim small">Season</span>
      <div className="seg">{withStats.map(s => <button key={s.key} className={s.key === sel.key ? 'on' : ''} onClick={() => setChosen(s.key === auto?.key ? '' : s.key)}>
        {s.key}{!over.get(s.key) && <span className="sd-live"> · in progress</span>}</button>)}</div>
      <span className="small dim sd-note">{!isOver
        ? `${sel.key} hasn't finished yet (leagues or the Champions League final still to play), so these are early reads.`
        : sel.key !== auto?.key ? `Looking back at ${sel.key}. The latest finished season is ${auto?.key}.`
        : next ? `Latest finished season. ${next.key} is in progress: the Sim desk moves to it once a save from after its Champions League final is loaded.`
        : 'Latest finished season. Ratings and clubs are from the save you have open.'}</span>
    </div>
    <div className="seg club-tabs">{([['transfers', `Transfer ideas (${transfers.length})`], ['ratings', `Rating changes (${nRate})`], ['how', 'How it works']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'transfers' && <Transfers key={sel.key} list={transfers} adj={adj} pick={pick} openClub={openClub} when={when} />}
    {tab === 'ratings' && rate && <Ratings plan={data.ratings} rate={rate} setRate={setRs} pick={pick} when={when} />}
    {tab === 'how' && <How />}
  </>
}

function Club({ t, onClick }: { t: Team; onClick: () => void }) {
  return <button className="sd-club" onClick={onClick}><Logo team={t} size={18} /><span>{t.name}</span></button>
}

const KIND: Record<TransferKind, string> = { lastshot: 'Superstar · time for a new challenge', outgrown: 'Outgrown his club', breakout: 'Prospect · ready to step up', minutes: 'Prospect · needs minutes (loan)', swap: 'Not producing · swap' }
const MONTHS = [6, 12, 18, 24, 36, 48, 60]

function Terms({ t, set }: { t: Contract; set: (t: Contract) => void }) {
  return <div className="sd-terms">
    <label className="sd-check"><input type="checkbox" checked={t.loan} onChange={e => set({ ...t, loan: e.target.checked, months: e.target.checked ? 12 : Math.max(t.months, 24) })} /> Loan</label>
    {!t.loan && <label>Fee <input type="number" min={0} step={0.5} value={+(t.fee / 1e6).toFixed(1)} onChange={e => set({ ...t, fee: Math.max(0, +e.target.value) * 1e6 })} />M</label>}
    {!t.loan && <label>Wage <input type="number" min={0} step={1} value={Math.round(t.wage / 1000)} onChange={e => set({ ...t, wage: Math.max(0, +e.target.value) * 1000 })} />K/wk</label>}
    <label>{t.loan ? 'Length' : 'Contract'} <select value={t.months} onChange={e => set({ ...t, months: +e.target.value })}>{MONTHS.map(m => <option key={m} value={m}>{m % 12 ? `${m} months` : `${m / 12} yr${m > 12 ? 's' : ''}`}</option>)}</select></label>
  </div>
}

function Transfers({ list, adj, pick, openClub, when }: { list: TransferSuggestion[]; adj: Map<number, number>; pick: (p: Player) => void; openClub: (id: number) => void; when: string }) {
  const Ovr = ({ p }: { p: Player }) => { const d = adj.get(p.id); return d ? <span title={`${p.ovr} now; ${d > 0 ? '+' : ''}${d} in your rating changes`}>{p.ovr + d}<small className={'sd-adj ' + (d > 0 ? 'up' : 'down')}>{d > 0 ? '+' : ''}{d}</small></span> : <>{p.ovr}</> }
  const [on, setOn] = useState<Set<number>>(new Set())
  const [dest, setDest] = useState<Map<number, number>>(new Map())          // player → chosen club
  const [terms, setTerms] = useState<Map<string, Contract>>(new Map())       // player:club → edited terms
  const nAdj = adj.size
  if (!list.length) return <p className="dim">No clear moves stand out in this season. Suggestions need season stats, so they get better as you store more seasons.</p>
  const dOf = (s: TransferSuggestion) => s.options.find(o => o.to.id === dest.get(s.p.id)) ?? s.options[0]
  const tOf = (s: TransferSuggestion, d: Dest) => terms.get(`${s.p.id}:${d.to.id}`) ?? d.terms
  const chosen = list.filter(s => on.has(s.p.id))
  const script = transferLua(chosen.map(s => { const d = dOf(s); return { s, d, t: tOf(s, d) } }), when, adj)
  const toggle = (id: number) => setOn(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n })
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([script], { type: 'text/plain' })); a.download = `transfers-${when.slice(0, 7).replace('/', '-')}.lua`; a.click(); URL.revokeObjectURL(a.href) }
  const top = list[0]?.options[0]?.score ?? 1
  return <>
    <p className="dim small sd-adjnote">{nAdj ? `Read after your rating changes: the ${nAdj} ticked on the Rating changes tab are applied first (shown with a small +/−), and everyone else is judged on form as well as overall. Change them there and these update.` : 'No rating changes ticked: players are judged on their overall plus their form this season.'} Each move lists up to three clubs, best fit first.</p>
    <div className="sd-grid">{list.map(s => { const d = dOf(s), t = tOf(s, d); return <article key={s.p.id} className={'sd-card ' + s.kind + (on.has(s.p.id) ? ' picked' : '')}>
      <header>
        <div className="sd-cardtop"><span className="sd-kind">{KIND[s.kind]}</span>
          <label className="sd-check"><input type="checkbox" checked={on.has(s.p.id)} onChange={() => toggle(s.p.id)} /> Add to script</label></div>
        <div className="sd-who"><button className="sd-name" onClick={() => pick(s.p)}>{s.p.name}</button><Pos p={s.p.pos} /><b className="sd-ovr"><Ovr p={s.p} /></b>{(s.kind === 'breakout' || s.kind === 'minutes' || s.p.age <= 23) && <span className="sd-pot">POT {s.p.pot}</span>}<span className="dim small">{s.p.age} yrs · {s.p.nation}</span></div>
        <div className="sd-from"><span className="dim small">From</span><Club t={s.from} onClick={() => openClub(s.from.id)} /></div>
        {s.incoming && <div className="small">Replacement at {s.from.name}: <button className="text-btn" onClick={() => pick(s.incoming!)}><b>{s.incoming.name}</b></button> (<Ovr p={s.incoming} />, {s.incoming.team})</div>}
      </header>
      <ul>{s.reasons.map((r, k) => <li key={k}>{r}</li>)}</ul>
      <ol className="sd-opts">{s.options.map((o, k) => <li key={o.to.id} className={o === d ? 'on' : ''}>
        <div className="sd-opt-head">
          <label className="sd-radio"><input type="radio" name={`dest-${s.p.id}`} checked={o === d} onChange={() => setDest(m => new Map(m).set(s.p.id, o.to.id))} /><span className="sd-rank">{k + 1}</span></label>
          <Club t={o.to} onClick={() => openClub(o.to.id)} />
          {o.replaces && <span className="small dim">for <button className="text-btn" onClick={() => pick(o.replaces!)}>{o.replaces.name}</button> (<Ovr p={o.replaces} />)</span>}
          <span className="sd-fit" title={`Fit score ${o.score.toFixed(1)}`}><i style={{ width: `${Math.max(8, Math.min(100, o.score / top * 100))}%` }} /></span>
        </div>
        <ul className="sd-notes">{o.notes.map((n, j) => <li key={j}>{n}</li>)}</ul>
      </li>)}</ol>
      <footer className="sd-foot"><span className="dim small">To {d.to.name}: {t.loan ? `loan, ${t.months} months` : `${money(t.fee)} fee · ${money(t.wage)}/wk · ${t.months / 12} yrs`}</span>
        {on.has(s.p.id) && <Terms t={t} set={x => setTerms(m => new Map(m).set(`${s.p.id}:${d.to.id}`, x))} />}</footer>
    </article> })}</div>
    <section className="sd-lua"><h2>Live Editor transfer script</h2>
      <p className="dim small">Ticked moves only ({chosen.length}){chosen.length ? `: ${chosen.map(s => `${s.p.name} → ${dOf(s).to.name}`).join(', ')}` : '. Tick "Add to script" on the moves you want, pick the club, and the terms open up so you can change the fee, wage, length or make it a loan'}. In Live Editor, with your career loaded: Lua Engine → paste → Execute. Moves go through at once, even with the window shut, using Live Editor's TransferPlayer / LoanPlayer. The wage only counts when the buying club is yours. A player who's moved or changed rating since is skipped and logged. Back up your save first.</p>
      <div className="bar"><button className="btn primary" disabled={!chosen.length} onClick={() => navigator.clipboard?.writeText(script)}>Copy script</button><button className="btn" disabled={!chosen.length} onClick={download}>Download .lua</button></div>
      {chosen.length > 0 && <pre className="sd-code">{script}</pre>}</section>
  </>
}

type Plan = { up: RatingSuggestion[]; down: RatingSuggestion[]; positions: RatingSuggestion[] }
interface RateState { key: string; on: Set<number>; posOn: Set<number>; delta: Map<number, number>; pot: Map<number, number> }
const defaultRate = (key: string, plan: Plan): RateState => ({ key, on: new Set([...plan.up, ...plan.down.filter(x => x.line90)].map(x => x.p.id)), posOn: new Set([...plan.up, ...plan.down, ...plan.positions].filter(x => x.newPos).map(x => x.p.id)), delta: new Map(), pot: new Map() })

function Ratings({ plan, rate, setRate, pick, when }: { plan: Plan; rate: RateState; setRate: (r: RateState) => void; pick: (p: Player) => void; when: string }) {
  const all = [...plan.up, ...plan.down, ...plan.positions]
  const { on, posOn, delta, pot } = rate
  const [open, setOpen] = useState<number | null>(null)
  const setDelta = (f: (m: Map<number, number>) => Map<number, number>) => setRate({ ...rate, delta: f(delta) })
  const setPot = (f: (m: Map<number, number>) => Map<number, number>) => setRate({ ...rate, pot: f(pot) })
  const d = (x: RatingSuggestion) => delta.get(x.p.id) ?? x.delta
  const pd = (x: RatingSuggestion) => pot.get(x.p.id) ?? x.potDelta
  const chosen = all.filter(x => on.has(x.p.id) && (d(x) !== 0 || pd(x) !== 0 || (x.newPos && posOn.has(x.p.id))))
  const script = luaScript(chosen.map(x => ({ id: x.p.id, name: x.p.name, ovr: x.p.ovr, delta: d(x), potDelta: pd(x), pos: x.newPos && posOn.has(x.p.id) ? x.newPos : undefined })), when)
  const flip = (o: Set<number>, id: number) => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n }
  const toggle = (id: number) => setRate({ ...rate, on: flip(on, id) }), togglePos = (id: number) => setRate({ ...rate, posOn: flip(posOn, id) })
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([script], { type: 'text/plain' })); a.download = `rating-changes-${when.slice(0, 7).replace('/', '-')}.lua`; a.click(); URL.revokeObjectURL(a.href) }
  const range = (lo: number, hi: number) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
  const Row = ({ x }: { x: RatingSuggestion }) => <li className={'sd-rate' + (on.has(x.p.id) ? ' on' : '')}>
    <div className="sd-rate-main">
      <input type="checkbox" checked={on.has(x.p.id)} onChange={() => toggle(x.p.id)} aria-label={`Include ${x.p.name}`} />
      <button className="sd-name" onClick={() => pick(x.p)}>{x.p.name}</button><Pos p={x.p.pos} />
      {x.tag !== 'award' && <span className={'sd-tag ' + x.tag}>{x.tag === 'star' ? 'Star' : x.tag === 'young' ? 'Prospect' : 'Underrated'}</span>}
      {x.line90 && <span className="sd-tag line90" title={x.reasons.find(r => /90/.test(r))}>90 line</span>}
      {x.award && <span className="sd-tag award" title={x.award.join(', ')}>{x.award.length > 1 ? `${x.award.length} awards` : x.award[0].replace(/\s*\(.*\)$/, '')}</span>}
      <span className="dim small">{x.p.team} · {x.p.age} · POT {x.p.pot}</span>
      {x.newPos && <label className="sd-check sd-poschg" title={`Plays ${x.newPos} in his club's XI`}><input type="checkbox" checked={posOn.has(x.p.id)} onChange={() => togglePos(x.p.id)} /> {x.p.pos} → <b>{x.newPos}</b></label>}
      <span className="sd-change">
        <b>{x.p.ovr}</b><span className="sd-arrow">→</span><b className={d(x) > 0 ? 'up' : d(x) < 0 ? 'down' : ''}>{x.p.ovr + d(x)}</b>
        <select value={d(x)} onChange={e => setDelta(m => new Map(m).set(x.p.id, +e.target.value))} aria-label="Overall change">{range(-6, 6).map(n => <option key={n} value={n}>{n > 0 ? '+' : ''}{n}</option>)}</select>
        <span className="sd-potlbl">POT</span>
        <select value={pd(x)} onChange={e => setPot(m => new Map(m).set(x.p.id, +e.target.value))} aria-label="Potential change">{range(-8, 6).map(n => <option key={n} value={n}>{n > 0 ? '+' : ''}{n}</option>)}</select>
      </span>
      <button className="link-btn" onClick={() => setOpen(open === x.p.id ? null : x.p.id)}>{open === x.p.id ? 'Hide why' : 'Why'}</button>
    </div>
    {open === x.p.id && <ul className="sd-why">{x.reasons.map((r, k) => <li key={k}>{r}</li>)}</ul>}
  </li>
  return <div className="sd-ratings">
    <section><h2>Should go up <span className="dim small">({plan.up.length})</span></h2><ol className="sd-list">{plan.up.map(x => <Row key={x.p.id} x={x} />)}</ol></section>
    {plan.down.length > 0 && <section><h2>Should come down <span className="dim small">({plan.down.length})</span></h2><ol className="sd-list">{plan.down.map(x => <Row key={x.p.id} x={x} />)}</ol></section>}
    {plan.positions.length > 0 && <section><h2>Playing a different position <span className="dim small">({plan.positions.length})</span></h2><p className="dim small">Rating looks right, but he plays another position in his club's XI. Tick to change his listed position.</p><ol className="sd-list">{plan.positions.map(x => <Row key={x.p.id} x={x} />)}</ol></section>}
    <section className="sd-lua"><h2>Live Editor rating script</h2>
      <p className="dim small">Ticked players only ({chosen.length}). In Live Editor, with your career loaded: Lua Engine → paste → Execute. It moves each player's attributes by the overall change, sets overall and potential, and where a position is ticked puts that position first in his list: if he already had it, it just moves up; if not, his other positions shift down one and stay in order (only a player with four listed loses the last). The game may show a slightly different overall in a new position. Players are matched by ID and their current overall, so run it before they change in-game. Back up your save first.</p>
      <div className="bar"><button className="btn primary" onClick={() => navigator.clipboard?.writeText(script)}>Copy script</button><button className="btn" onClick={download}>Download .lua</button></div>
      <pre className="sd-code">{script}</pre></section>
  </div>
}

function How() {
  return <div className="sd-how">
    <h3>Season score</h3>
    <ul><li>Each player's club season (8+ games) gets a production score: average rating (adjusted for how his team is doing, since ratings run low at struggling sides), goal involvement per game for attackers and midfielders, clean sheets per game for defenders and keepers, and league strength.</li>
      <li>He's compared with players in the same line (keepers, defenders, midfielders, forwards) rated within 2 of him. The result is how many standard deviations above or below them he was.</li>
      <li>The Sim desk works one season at a time: the season picked at the top (by default the last one that's finished). Only players who played that season are suggested; earlier seasons add context (60%, then 35%), and small samples are pulled towards zero.</li>
      <li>A season counts as finished once its leagues have played every game and the Champions League final is done, or once a later season is stored. A mid-season save keeps showing last season until you load a save from after the final.</li>
      <li>Club context (where a team finished, points per game) comes from that season's final tables.</li></ul>
    <h3>Rating changes</h3>
    <ul><li>Superstars (84+), young players with high potential (23 or under with 82+ potential, or 21 and under already 78+), underrated regulars at big clubs (4½+ stars, 7+ European prestige; 76+, 25+ games, +1 sd or better), and any 78+ player who won an individual award.</li>
      <li><b>The 90 line:</b> 90+ is for clearly elite seasons. A 90+ player aged 27 or over needs +0.5 sd against players rated around him to keep his rating (under 27, a dip in form isn't held against him); otherwise he drops to 89 (88 if he's below −0.5 sd), or to 90 if he won a Ballon d'Or-level award, at most 6 in one go, potential unchanged. These are ticked by default. Reaching 90 needs +1 sd, 91 needs +1.5, higher needs +2 (awards count half).</li>
      <li>Potential is never changed for players 86+.</li>
      <li>Suggested change ≈ 2.5 × the season score, down to −6. Rises are capped by how high he already is: +2 at 90+, +3 at 87–89, +4 at 84–86, +6 below. Players 32+ rise a point less.</li>
      <li>Individual awards add up to +3: Ballon d'Or +3; Kopa, Yashin and Gerd Müller +2; Ballon d'Or 2nd/3rd +1.5; league awards (Player of the Season, Golden Boot, Young Player, Playmaker, Golden Glove) +0.75 to +1.5 scaled by league strength; Champions League awards +0.75 to +2 (Europa and Conference less). Awards still being decided count half.</li>
      <li>Prospects below 86: potential moves with their overall, up about ¾ of the rise, or down one more than the drop when they aren't delivering.</li>
      <li>Position: if he's been a regular (20+ games) and his club's XI plays him somewhere else (a winger at ST, a CM at CDM), the change of preferred position is offered too. Side-for-side equivalents (RM/RW, RB/RWB, CF/ST) don't count.</li>
      <li>Up to 20 rises (at most six defenders or keepers), 20 drops and 12 position-only fixes. Ranked on the strength of the case (season score plus half the award points), with superstars ×1.5 and prospects ×1.3 or more ahead of other award winners.</li></ul>
    <h3>Transfer ideas: who (superstars only)</h3>
    <ul><li><b>Superstar · time for a new challenge:</b> 86+, aged 26–31, 2½+ years at a club in a European league that hasn't won the Champions League in the seasons stored here (the app can't see further back), and producing at least close to his rating.</li>
      <li><b>Outgrown his club:</b> 85+, producing, at a club that can't realistically win, or 8+ above his XI's average at a club that isn't five-star, however well they did (a Nico Paz at Como).</li>
      <li><b>Not producing · swap:</b> an 86+ starter at a big club well below his rating, plus a producing player who plays the same job to replace him.</li>
      <li>Prospects are left to the game. Up to 18 in all (10 superstars, 6 outgrown, 3 swaps), one per player, at most two leaving any one club.</li></ul>
    <h3>Transfer ideas: where (up to three clubs each)</h3>
    <ul><li><b>Pool:</b> superstars go only to five-star clubs, so some have fewer than three options. "Outgrown" stars can be topped up to three with 4½-star clubs of high European prestige (marked as such); their first choice is always five-star. Swaps: a club in a decent league where he'd be one of the best.</li>
      <li><b>Position fit:</b> he replaces a starter in the job he actually plays (a right winger replaces the right winger, not the No. 10). A neighbouring job (a No. 10 as a No. 8) costs 1, one of his other listed positions 1.5.</li>
      <li><b>Form, not just overall:</b> every player is rated as he's playing, his overall plus 2.5 × his season score (±5), so an 84 having a great season counts as more. Players with a ticked rating change count at the new rating instead. The upgrade has to be real: +2 for superstars and resets, +3 for "outgrown".</li>
      <li><b>Need:</b> a weak spot in their XI (the starter below the team's level), and how far they were from winning: finished 2nd or lower, out before the Champions League semi-finals. A club that won the league, reached the Champions League final and has the starter in form gets a big penalty (bigger than any Champions League pull): no pressing need.</li>
      <li><b>Cover:</b> if they already have someone on the bench in that role playing as well as the starter, he's the one to beat, and it's a penalty.</li>
      <li><b>Compatriots:</b> a bonus for each player of his nationality in the squad (up to three), more if they're international teammates.</li>
      <li><b>Rivals:</b> classic rivalries (Real–Barça, City–United, Arsenal–Spurs, Inter–Milan, Celtic–Rangers and so on) are never suggested; a direct top-four rival in the same league is a penalty.</li>
      <li><b>League:</b> a bonus for a new league after four or more years at his club; a small penalty for staying in the same league after five.</li>
      <li><b>Ambition:</b> for superstars, how far the club went in the Champions League and whether it won the league. For "outgrown", how much bigger the club is.</li>
      <li>No club is the first choice more than twice (the next option moves up).</li></ul>
    <h3>Suggested terms</h3>
    <ul><li>Fee: his estimated value, ×0.7 with a year or less left on his deal, ×1.15 with three or more, plus 10% for 86+.</li>
      <li>Wage per week: from his rating and the buying league's strength (never below 1.2× his current wage, where the save has it).</li>
      <li>Length: 5 years up to 27, 4 up to 29, 3 up to 31, then 2. Loans: 12 months.</li>
      <li>Tick "Add to script" on a move to edit its terms; the transfer script uses Live Editor's TransferPlayer / LoanPlayer and skips anyone who's moved since.</li></ul>
  </div>
}
