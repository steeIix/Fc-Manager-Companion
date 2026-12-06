// Sim desk: transfer ideas and rating changes suggested by the seasons in this career, plus a Live Editor script.
import { useMemo, useState } from 'react'
import { posGroup, type Player, type Team, type World } from './model'
import { useSeasons, finalStatus, type SeasonEntry } from './Seasons'
import { tableOf } from './season'
import { seasonLines, verdictOf, contextOf, ratingSuggestions, transferSuggestions, luaScript, type RatingSuggestion, type TransferSuggestion } from './advisor'
import { Logo } from './Logo'

const Pos = ({ p }: { p: string }) => <span className={'pos ' + posGroup(p).toLowerCase()}>{p}</span>

/** Is this season over? Every tracked league has played all its games and the Champions League final (if there is one) is done.
 *  A season with a later one stored after it is over by definition, whatever date its save was taken. */
function concluded(e: SeasonEntry, later: boolean): boolean {
  if (later) return true
  const tracked = e.rec.comps.filter(c => c.kind === 'league' && c.leagueId != null && e.rec.tables.some(t => t.league === c.leagueId)).map(c => c.leagueId!)
  const leaguesDone = tracked.length > 0 && tracked.every(l => { const r = tableOf(e.rec, l); return r.length > 0 && r.every(x => x.p === (r.length - 1) * 2) })
  const ucl = e.rec.comps.find(c => c.name === 'UEFA Champions League')
  return leaguesDone && (!ucl || finalStatus(e, ucl.id) !== 'pending')
}

export function Advisor({ world, gameId, pick, openClub }: { world: World; gameId?: string; pick: (p: Player) => void; openClub: (id: number) => void }) {
  const seasons = useSeasons(world, gameId)
  const [tab, setTab] = useState<'transfers' | 'ratings' | 'how'>('transfers')
  const [chosen, setChosen] = useState('')
  // Seasons up to the one in the save you have open: the suggestions (and the Lua script) apply to that save.
  const withStats = useMemo(() => { const open = seasons.find(s => s.live)?.key ?? '~'; return seasons.filter(s => s.rec.stats.length && s.key <= open) }, [seasons])
  const over = useMemo(() => new Map(withStats.map((s, i) => [s.key, concluded(s, i < withStats.length - 1)])), [withStats])
  // Default: the most recent season that's finished. Mid-season, that's last season, until a save from after the UCL final arrives.
  const auto = [...withStats].reverse().find(s => over.get(s.key)) ?? withStats[withStats.length - 1]
  const sel = withStats.find(s => s.key === chosen) ?? auto
  const data = useMemo(() => {
    if (!sel) return null
    const upTo = withStats.filter(s => s.key <= sel.key), ctx = contextOf(sel)
    const lines = seasonLines(upTo), verdicts = new Map([...lines].map(([pid, l]) => [pid, verdictOf(pid, l)]))
    return { verdicts, ratings: ratingSuggestions(world, verdicts, ctx), transfers: transferSuggestions(world, verdicts, ctx), used: upTo.map(s => s.key) }
  }, [withStats, sel, world])
  if (world.version !== 27) return <><h1>Sim desk</h1><p className="sub">The Sim desk needs FC 27 saves, which carry each player's season stats.</p></>
  if (!sel || !data) return <><h1>Sim desk</h1><p className="sub">No season stats in this save yet.</p></>
  const isOver = over.get(sel.key)
  const next = withStats.find(s => s.key > sel.key)
  return <>
    <h1>Sim desk</h1>
    <p className="sub">Suggestions, not simulations, for the season that's just been played. Each player's {sel.key} is compared with players of the same rating and position{data.used.length > 1 ? ` (earlier seasons count a little: ${data.used.slice(0, -1).join(', ')})` : ''}, allowing for league strength and where his team finished.</p>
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
    <div className="seg club-tabs">{([['transfers', `Transfer ideas (${data.transfers.length})`], ['ratings', `Rating changes (${data.ratings.up.length + data.ratings.down.length})`], ['how', 'How it works']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'transfers' && <Transfers list={data.transfers} pick={pick} openClub={openClub} />}
    {tab === 'ratings' && <Ratings key={sel.key} up={data.ratings.up} down={data.ratings.down} pick={pick} when={`${sel.key} (save of ${world.career.asOf.toISOString().slice(0, 10)})`} />}
    {tab === 'how' && <How />}
  </>
}

function Club({ t, onClick }: { t: Team; onClick: () => void }) {
  return <button className="sd-club" onClick={onClick}><Logo team={t} size={18} /><span>{t.name}</span></button>
}

function Transfers({ list, pick, openClub }: { list: TransferSuggestion[]; pick: (p: Player) => void; openClub: (id: number) => void }) {
  if (!list.length) return <p className="dim">No clear moves stand out in this save yet. Suggestions need season stats, so they get better as you store more seasons.</p>
  return <div className="sd-grid">{list.map((s, i) => <article key={i} className={'sd-card ' + s.kind}>
    <header>
      <span className="sd-kind">{s.kind === 'outgrown' ? 'Outgrown his club' : 'Not producing · swap'}</span>
      <div className="sd-who"><button className="sd-name" onClick={() => pick(s.p)}>{s.p.name}</button><Pos p={s.p.pos} /><b className="sd-ovr">{s.p.ovr}</b><span className="dim small">{s.p.age} yrs</span></div>
      <div className="sd-move"><Club t={s.from} onClick={() => openClub(s.from.id)} /><span className="sd-arrow">→</span><Club t={s.to} onClick={() => openClub(s.to.id)} /></div>
      {s.replaces && <div className="small dim">Would replace <button className="text-btn" onClick={() => pick(s.replaces!)}>{s.replaces.name}</button> ({s.replaces.ovr})</div>}
      {s.incoming && <div className="small">Replacement at {s.from.name}: <button className="text-btn" onClick={() => pick(s.incoming!)}><b>{s.incoming.name}</b></button> ({s.incoming.ovr}, {s.incoming.team})</div>}
    </header>
    <ul>{s.reasons.map((r, k) => <li key={k}>{r}</li>)}</ul>
  </article>)}</div>
}

function Ratings({ up, down, pick, when }: { up: RatingSuggestion[]; down: RatingSuggestion[]; pick: (p: Player) => void; when: string }) {
  const all = [...up, ...down]
  const [on, setOn] = useState<Set<number>>(() => new Set(up.map(x => x.p.id)))
  const [delta, setDelta] = useState<Map<number, number>>(new Map())
  const [open, setOpen] = useState<number | null>(null)
  const d = (x: RatingSuggestion) => delta.get(x.p.id) ?? x.delta
  const chosen = all.filter(x => on.has(x.p.id) && d(x) !== 0)
  const script = luaScript(chosen.map(x => ({ id: x.p.id, name: x.p.name, ovr: x.p.ovr, delta: d(x) })), when)
  const toggle = (id: number) => setOn(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n })
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([script], { type: 'text/plain' })); a.download = `rating-adjustments-${when}.lua`; a.click(); URL.revokeObjectURL(a.href) }
  const Row = ({ x }: { x: RatingSuggestion }) => <li className={'sd-rate' + (on.has(x.p.id) ? ' on' : '')}>
    <div className="sd-rate-main">
      <input type="checkbox" checked={on.has(x.p.id)} onChange={() => toggle(x.p.id)} aria-label={`Include ${x.p.name}`} />
      <button className="sd-name" onClick={() => pick(x.p)}>{x.p.name}</button><Pos p={x.p.pos} /><span className="dim small">{x.p.team} · {x.p.age}</span>
      <span className="sd-change"><b>{x.p.ovr}</b><span className="sd-arrow">→</span><b className={d(x) > 0 ? 'up' : 'down'}>{x.p.ovr + d(x)}</b>
        <select value={d(x)} onChange={e => setDelta(m => new Map(m).set(x.p.id, +e.target.value))} aria-label="Change">{[-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n > 0 ? '+' : ''}{n}</option>)}</select></span>
      <button className="link-btn" onClick={() => setOpen(open === x.p.id ? null : x.p.id)}>{open === x.p.id ? 'Hide why' : 'Why'}</button>
    </div>
    {open === x.p.id && <ul className="sd-why">{x.reasons.map((r, k) => <li key={k}>{r}</li>)}</ul>}
  </li>
  return <div className="sd-ratings">
    <section><h2>Should go up</h2><ol className="sd-list">{up.map(x => <Row key={x.p.id} x={x} />)}</ol></section>
    {down.length > 0 && <section><h2>Should come down</h2><ol className="sd-list">{down.map(x => <Row key={x.p.id} x={x} />)}</ol></section>}
    <section className="sd-lua"><h2>Live Editor script</h2>
      <p className="dim small">Ticked players only ({chosen.length}). In Live Editor, with your career loaded: Lua Engine → paste → Execute. It moves each player's attributes by the change, which moves his overall by about the same, and logs every player it changed. Players are matched by ID and their current overall, so run it before they change in-game. Back up your save first. The log lists anyone it couldn't find.</p>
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
    <ul><li>Suggested change ≈ 2.5 × that score, up to ±6. Players 32+ rise a point less; players 23 and under drop a point less.</li>
      <li>Rises: the ten strongest cases rated 80+, at most four defenders or keepers. Drops: the five strongest rated 82+.</li></ul>
    <h3>Transfer ideas</h3>
    <ul><li><b>Outgrown his club:</b> an 85+ player (83+ if 23 or under), 31 or under, producing at least to his rating, at a club that can't realistically win (a weaker league, a struggling team, or 6+ above his XI's average). He's paired with a competing club in a strong league with a starter in one of his positions at least 3 below him.</li>
      <li><b>Not producing · swap:</b> an 84+ starter at a big club playing well below his rating, a producing player who plays the same position from a smaller club to take his place, and a club where the star could reset.</li>
      <li>Up to 15, best first, one per player, no club suggested as a destination more than twice.</li></ul>
  </div>
}
