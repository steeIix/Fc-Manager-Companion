import { Table } from './Table'
import React, { Fragment, createContext, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { parseSave, isCareerSave, type Meta } from './parser'
import { Snapshots } from './Snapshots'
import { Transfers } from './Transfers'
import { Market } from './Market'
import { Rankings } from './Rankings'
import { Seasons, useSeasons, ClubSeasonReview, ClubHistory } from './Seasons'
import { Cups } from './Cups'
import { Advisor } from './Advisor'
import { Playstyles } from './Playstyles'
import { Countries } from './Countries'
import { loadLocks } from './locks'
import { HonoursCtx, HonoursProvider, AwardBadge, AwardChip, type Honour } from './Honours'
import { seasonKeyOf, editionOf } from './season'
import { buildInWorker } from './loader'
import { keepOnePerSeason, keyOf } from './snapshots'
import { decodeSave } from './decode'
import { GROWTH_PROFILES } from './fc27'
import type { CompStat } from './fc27stats'
import { fromWorld, saveWithFile, getSnapshot, getSavedFile, saveSnapshot, allSnapshots, setHistoryPosition, recoverFinish, historyKey, type HistoryFinish, listGames, toggleTarget, type Game } from './snapshots'
import { Games, Timeline, Youth, Planner, Shortlist } from './Features'
import { depthIndex, opportunity, lineupIndex, inSavedXI, suitors } from './planning'
import { ARCHETYPES, GROUP_LABEL, archetypeBlurb, type Group } from './archetypes'
import { ROLE_NAMES } from './roles'
import { Logo, logosEnabled, setLogosEnabled } from './Logo'
import type { PSnap, TSnap } from './snapshots'
import { loadOverrides, setOverride } from './names'
import { buildWorld, fmtMoney, fmtDate, posGroup, rankGroupOf, rankOrder, seasonLabel, POS_LONG, GROUP_SHORT, GROUP_PLURAL, GROUP_LONG, POS_ORDER, POS_GROUPS, matchesPos, ATTR_GROUPS, ATTR_LABEL, type World, type Player, type Team, type League, type Names, type ValueModel } from './model'

function useClubTheme(colors?: string[]) {
  useEffect(() => {
    const root = document.documentElement
    const lum = (hex: string) => { const v = hex.replace('#', ''); return (parseInt(v.slice(0, 2), 16) * .299 + parseInt(v.slice(2, 4), 16) * .587 + parseInt(v.slice(4, 6), 16) * .114) / 255 }
    // skip near-white and near-black kit colours — they can't carry the accent
    const club = colors?.find(c => lum(c) > .12 && lum(c) < .72) ?? colors?.[0]
    if (!club) { root.style.removeProperty('--club'); root.style.removeProperty('--club-ink'); root.style.removeProperty('--club-tint'); return }
    const v = club.replace('#', '')
    root.style.setProperty('--club', club)
    root.style.setProperty('--club-ink', lum(club) > .62 ? '#201e1d' : '#ffffff')
    root.style.setProperty('--club-tint', `rgba(${parseInt(v.slice(0, 2), 16)},${parseInt(v.slice(2, 4), 16)},${parseInt(v.slice(4, 6), 16)},.12)`)
  }, [colors?.join()])
}
function useCountUp(target: number, ms = 620) {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setN(target); return }
    let raf = 0; const t0 = performance.now()
    const step = (now: number) => { const t = Math.min((now - t0) / ms, 1); setN(Math.round(target * (1 - Math.pow(1 - t, 3)))); if (t < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return n
}
function Collapse({ open, children }: { open: boolean; children: React.ReactNode }) {
  return <div style={{ display: 'grid', gridTemplateRows: open ? '1fr' : '0fr', overflow: 'hidden', transition: 'grid-template-rows .28s cubic-bezier(.2,.8,.2,1)' }}><div style={{ minHeight: 0, overflow: 'hidden' }}>{children}</div></div>
}
function ClubSwitcher({ world, viewed, go }: { world: World; viewed?: Team; go: (id: number) => void }) {
  const [open, setOpen] = useState(false)
  const t = viewed ?? world.career.club
  const options = useMemo(() => {
    const mine = world.career.club
    const league = t ? world.leagues.find(l => l.id === t.leagueId)?.teams ?? [] : []
    const list = [...(mine ? [mine] : []), ...league.filter(x => x.id !== mine?.id).slice().sort((a, b) => b.ovr - a.ovr)]
    return list.slice(0, 24)
  }, [world, t?.leagueId])
  const swatch = (tm: Team, size = 14) => <Logo team={tm} size={size} />
  if (!t) return null
  return <div className="club-switch">
    <div className="kicker">Active club</div>
    <button className="trigger" onClick={() => setOpen(o => !o)} aria-expanded={open}>{swatch(t, 26)}<span style={{ flex: 1, minWidth: 0 }}><b>{t.name}</b><span className="meta">{t.ovr} OVR · {t.league}</span></span><span style={{ transition: 'transform .2s', transform: open ? 'rotate(180deg)' : 'none' }}>▾</span></button>
    <Collapse open={open}><div className="menu">{options.map(o => <button key={o.id} className={o.id === t.id ? 'on' : ''} onClick={() => { setOpen(false); go(o.id) }}>{swatch(o, 16)}<span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.name}{o.id === world.career.clubId ? ' · yours' : ''}</span><span className="meta">{o.ovr}</span></button>)}</div></Collapse>
    <div className="meta" style={{ marginTop: 12, lineHeight: 1.5 }}>{world.career.manager} · Season {world.career.season} ({seasonLabel(world.career.season)})<br />As of {fmtDate(world.career.asOf)}</div>
  </div>
}

// Previous save in the same game, for ▲/▼ deltas.
type Prev = { map: Map<number, PSnap>; teams: Map<number, TSnap>; label: string } | null
const PrevCtx = createContext<Prev>(null)
function usePrevSnapshot(gameId: string | undefined, currentId: string | undefined, tick: number): Prev {
  const [prev, setPrev] = useState<Prev>(null)
  useEffect(() => {
    let live = true
    if (!gameId) { setPrev(null); return }
    allSnapshots(gameId).then(all => {
      if (!live) return
      const sorted = all.slice().sort((x, y) => (x.order ?? 0) - (y.order ?? 0))
      const i = sorted.findIndex(s => s.id === currentId)
      const p = i > 0 ? sorted[i - 1] : (currentId ? null : sorted[sorted.length - 1])
      setPrev(p ? { map: new Map(p.players.map(x => [x.id, x] as const)), teams: new Map(p.teams.map(x => [x.id, x])), label: `Save ${p.order ?? '?'}${p.label ? ` · ${p.label}` : ''}` } : null)
    }).catch(() => setPrev(null))
    return () => { live = false }
  }, [gameId, currentId, tick])
  return prev
}
const Delta = ({ now, was, money }: { now: number; was?: number; money?: boolean }) => {
  if (was == null || was === now) return null
  const d = now - was, up = d > 0
  return <span className={'trend ' + (up ? 'up' : 'down')} title={`Was ${money ? fmtMoney(was) : was} in the previous save`}>{up ? '▲' : '▼'}{money ? fmtMoney(Math.abs(d)) : Math.abs(d)}</span>
}
const RankTag = ({ p, was }: { p: Player; was?: number }) => p.rank ? <span className="ranktag" title={`#${p.rank} of all ${p.gender ? "women's " : "men's "}${GROUP_PLURAL[rankGroupOf(p.pos)]} in the world · #${p.rankPos} ${POS_LONG[p.pos] ?? p.pos} · #${p.rankLeague} in ${p.league}`}>#{p.rank} <em>{GROUP_SHORT[rankGroupOf(p.pos)]}{p.gender ? ' W' : ''}</em>{was != null && was !== p.rank && <span className={'trend ' + (p.rank < was ? 'up' : 'down')} title={`Was #${was} in the previous save`}>{p.rank < was ? '▲' : '▼'}{Math.abs(p.rank - was)}</span>}</span> : null
const RenameCtx = createContext<(p: Player) => void>(() => {})
const Pencil = ({ p }: { p: Player }) => { const rename = useContext(RenameCtx); return <button className="pencil" title="Set this player's name" aria-label="Set name" onClick={e => { e.stopPropagation(); rename(p) }}>✎</button> }
const ClassTag = ({ p }: { p: Player }) => <span className={'classtag ' + p.classification.tone} title={p.classification.why}>{p.classification.label}</span>

function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => (localStorage.getItem('fc26-theme') as 'light' | 'dark') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('fc26-theme', theme) }, [theme])
  return { theme, toggle: () => setTheme(t => t === 'dark' ? 'light' : 'dark') }
}
const ThemeButton = ({ t }: { t: { theme: string; toggle: () => void } }) => <button className="theme-btn" onClick={t.toggle} aria-label="Toggle dark mode">{t.theme === 'dark' ? '☀ Light' : '☾ Dark'}</button>

type View = { kind: 'market' } | { kind: 'transfers' } | { kind: 'games' } | { kind: 'shortlist' } | { kind: 'snapshots' } | { kind: 'leagues' } | { kind: 'league'; id: number } | { kind: 'club'; id: number } | { kind: 'players' } | { kind: 'my' } | { kind: 'me' } | { kind: 'rankings' } | { kind: 'seasons' } | { kind: 'cups' } | { kind: 'simdesk' } | { kind: 'playstyles' } | { kind: 'countries' }

const Rating = ({ v }: { v: number }) => <span className={'rt ' + (v >= 85 ? 'r5' : v >= 78 ? 'r4' : v >= 70 ? 'r3' : v >= 60 ? 'r2' : 'r1')}>{v}</span>
const Pos = ({ p }: { p: string }) => <span className={'pos ' + posGroup(p).toLowerCase()}>{p}</span>
const Stars = ({ n }: { n: number }) => <span className="stars" title={`${n} stars`}>{'★'.repeat(Math.floor(n))}{n % 1 ? '½' : ''}</span>

const TargetContext = createContext<{ ids: number[]; toggle: (id: number) => void }>({ ids: [], toggle: () => {} })
function StarButton({ p }: { p: Player }) { const targets = useContext(TargetContext); const on = targets.ids.includes(p.id); return <button className="star-btn" aria-label={`${on ? 'Remove' : 'Add'} ${p.name} ${on ? 'from' : 'to'} shortlist`} aria-pressed={on} onClick={e => { e.stopPropagation(); targets.toggle(p.id) }}>{on ? '★' : '☆'}</button> }

// The open screen lives in the URL hash (#/club/123/p/456) so a duplicated tab, a refresh or the
// back button lands on the same page. The save itself is reopened from this browser's storage.

// Animations can be switched off from the rail on slower machines.
const motionOn = () => { try { return localStorage.getItem('fc26-motion') !== 'off' } catch { return true } }
function setMotion(on: boolean) { try { localStorage.setItem('fc26-motion', on ? 'on' : 'off') } catch {} document.documentElement.dataset.motion = on ? 'on' : 'off' }
if (typeof document !== 'undefined') document.documentElement.dataset.motion = motionOn() ? 'on' : 'off'
const SIMPLE_VIEWS = ['market', 'transfers', 'games', 'shortlist', 'snapshots', 'leagues', 'players', 'my', 'me', 'rankings', 'seasons', 'cups', 'simdesk', 'playstyles', 'countries'] as const
function viewToHash(v: View, playerId?: number) {
  const base = 'id' in v ? `#/${v.kind}/${v.id}` : `#/${v.kind}`
  return playerId ? `${base}/p/${playerId}` : base
}
function hashToView(h: string): { view: View; player?: number } | null {
  const parts = h.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (!parts.length) return null
  const [kind, a, b, c] = parts
  let view: View | null = null, rest: string[] = []
  if ((kind === 'league' || kind === 'club') && /^\d+$/.test(a ?? '')) { view = { kind, id: +a }; rest = [b, c] }
  else if ((SIMPLE_VIEWS as readonly string[]).includes(kind)) { view = { kind } as View; rest = [a, b] }
  if (!view) return null
  return { view, player: rest[0] === 'p' && /^\d+$/.test(rest[1] ?? '') ? +rest[1] : undefined }
}
const OPEN_KEY = 'fc26-open-save'
function rememberOpen(gameId: string, snapId: string) { try { localStorage.setItem(OPEN_KEY, JSON.stringify({ gameId, snapId })) } catch {} }
function recallOpen(): { gameId: string; snapId: string } | null { try { const v = JSON.parse(localStorage.getItem(OPEN_KEY) ?? 'null'); return v && typeof v.gameId === 'string' && typeof v.snapId === 'string' ? v : null } catch { return null } }
function forgetOpen() { try { localStorage.removeItem(OPEN_KEY) } catch {} }
export default function App() {
  const loadingFile = useRef(false)
  const [game, setGame] = useState<Game | null>(null)
  // Locked Ballon d'Or podiums belong to the game that's open.
  useEffect(() => { loadLocks(game?.id) }, [game?.id])
  const themeCtl = useTheme()
  const fromHash = useRef(hashToView(location.hash))
  const [reopening, setReopening] = useState(() => !!recallOpen())
  useEffect(() => { listGames().then(async gs => {
    let active = ''; try { active = localStorage.getItem('fc26-active-game') ?? '' } catch {}
    const open = recallOpen(), g = (open && gs.find(x => x.id === open.gameId)) || gs.find(x => x.id === active) || gs[0] || null
    setGame(g)
    // Reopen the save this browser last had open, so a new or refreshed tab skips the loading page.
    if (open && g && g.id === open.gameId) {
      try { const f = await getSavedFile(open.snapId); if (f) await load(new File([f.data], f.name), open.snapId, g, true) } catch {}
    }
    setReopening(false)
  }).catch(e => { setErr(String(e)); setReopening(false) }) }, [])
  useEffect(() => { if (game) try { localStorage.setItem('fc26-active-game', game.id) } catch {} }, [game?.id])
  const [world, setWorld] = useState<World | null>(null)
  const [fileName, setFileName] = useState('')
  const [view, setView] = useState<View>({ kind: 'leagues' })
  const viewedClub = view.kind === 'club' ? world?.teamById.get(view.id) : world?.career.club
  useClubTheme(world ? viewedClub?.colors : undefined)
  const [sel, setSel] = useState<Player | null>(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [notice, setNotice] = useState('')
  const [snapId, setSnapId] = useState<string>()
  const [snapTick, setSnapTick] = useState(0)
  const prev = usePrevSnapshot(game?.id, snapId, snapTick)
  useEffect(() => {
    if (!world) return
    const h = viewToHash(view, sel?.id)
    if (location.hash !== h) history.pushState(null, '', h)
  }, [world, view, sel?.id])
  useEffect(() => {
    const onPop = () => {
      const t = hashToView(location.hash)
      if (!t || !world) return
      setView(t.view); setSel(t.player ? world.playerById.get(t.player) ?? null : null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [world])
  const [, bump] = useState(0)
  const rename = (p: Player) => {
    const v = window.prompt(`Name for player #${p.id}${p.known ? ` (currently "${p.name}")` : ''}. Leave empty to reset.`, p.known ? p.name : '')
    if (v == null) return
    setOverride(p.id, v)
    const nm = v.trim()
    if (nm) { p.name = nm; p.shortName = nm; p.fullName = nm; p.known = true } else { p.known = false; p.name = p.shortName = p.fullName = `Unknown #${p.id}` }
    if (sel && sel.id === p.id) setSel({ ...p })
    bump(x => x + 1)
  }
  const assets = useRef<{ meta: Meta; names: Names; nations: Record<string, string>; vm: ValueModel } | null>(null)

  async function ensureAssets() {
      if (!assets.current) {
        const [meta, names, nations, vm] = await Promise.all(['meta', 'names', 'nations', 'valuemodel'].map(n => fetch(`/data/${n}.json`).then(r => r.json())))
        assets.current = { meta, names, nations, vm }
      }
  }
  function selectGame(g: Game) { if (g.id !== game?.id) { setWorld(null); setSel(null); setSnapId(undefined) }; setGame(g) }
  async function toggle(id: number) { if (!game) return; try { const g = await toggleTarget(game.id, id); setGame({ ...g }); } catch (e) { setErr(String(e)) } }
  async function load(file: File, existingId?: string, selectedGame?: Game, restoring = false) {
    if (loadingFile.current) return
    loadingFile.current = true
    setErr(''); setNotice(''); setBusy('Reading save…')
    try {
      const active = selectedGame ?? game
      if (!active) throw new Error('Select or create a game before opening a save.')
      const buf = await file.arrayBuffer()
      if (!isCareerSave(buf)) throw new Error('This file is not an FC 26 career save. Pick a file that starts with "CmMgr" from your FC settings folder.')
      setBusy('Decoding databases…')
      // Heavy lifting happens in a worker; fall back to this thread if workers are unavailable.
      const viaWorker = buildInWorker(buf, loadOverrides(), setBusy)
      const w = viaWorker ? await viaWorker : await (async () => {
        await ensureAssets(); await new Promise(r => setTimeout(r, 20))
        return decodeSave(buf, assets.current!, loadOverrides(), () => fetch('/data/names-fc27.json').then(r => r.json()), setBusy)
      })()
      const existing = existingId && !restoring ? await getSnapshot(existingId) : undefined
      if (existingId) { setSnapId(existingId); rememberOpen(active.id, existingId); if (existing && !restoring) await saveSnapshot({ ...fromWorld(w, file.name, active.id), id: existing.id, order: existing.order, label: existing.label, savedAt: existing.savedAt }) }
      else {
        // FC 26 and FC 27 worlds don't share IDs or seasons, so keep them in separate games.
        const prior = await allSnapshots(active.id), other = prior.find(x => (x.ver ?? 26) !== w.version)
        if (other && !window.confirm(`This is an FC ${w.version} save, but "${active.name}" already holds FC ${other.ver ?? 26} saves. Comparisons between them won't line up.\n\nOK adds it anyway. Cancel stops so you can create a new game for this career in Games & saves.`)) throw new Error(`Not added: create a new game for your FC ${w.version} career in Games & saves, then import the save there.`)
        const s = fromWorld(w, file.name, active.id); await saveWithFile(s, buf)
        // One save per season: a newer save of the same season replaces the older one.
        const dropped = await keepOnePerSeason(active.id)
        const kept = (await allSnapshots(active.id)).find(x => x.id === s.id) ? s.id : (await allSnapshots(active.id)).find(x => keyOf(x) === s.seasonKey)?.id ?? s.id
        setSnapId(kept); rememberOpen(active.id, kept); setSnapTick(x => x + 1); navigator.storage?.persist?.().catch(() => {})
        const notes: string[] = []
        if (dropped.length) notes.push(`Saved as ${s.seasonKey}. Replaced the earlier save of that season.`)
        // FC 27 wipes club stats in late June: a summer save no longer holds the season that just ended.
        const m = w.career.asOf.getUTCMonth(), clubStats = w.players.some(p => p.seasonStats?.some(x => w.competitions.get(x.comp)?.kind !== 'international'))
        if (w.version === 27 && !clubStats && m >= 5 && m <= 7) { const y = w.career.asOf.getUTCFullYear(); const intl = [...new Set(w.players.flatMap(p => (p.seasonStats ?? []).map(x => w.competitions.get(x.comp)).filter(c => c?.kind === 'international' && editionOf(c.name, w.career.asOf.getTime()) === y).map(c => `${c!.name} ${y}`)))]
          notes.push(`This save is from ${fmtDate(w.career.asOf)}, after FC 27 cleared last season's club stats, so ${y - 1}/${String(y).slice(2)}'s club stats can't be recorded from it${intl.length ? `. Its ${intl.join(' and ')} stats, tables and final are read, though, and added to ${y - 1}/${String(y).slice(2)} (Seasons & awards, Cups & Europe, the Ballon d'Or)` : ''}. For each season, keep a save from mid-June: after the Champions League final, before the stats are cleared.`) }
        if (notes.length) setNotice(notes.join(' ')) }
      const home: View = w.career.mode === 'player' && w.career.me ? { kind: 'me' } : w.career.club ? { kind: 'my' } : { kind: 'leagues' }
      // A reopened tab goes back to the screen in its address; a freshly opened save starts at home.
      const target = restoring ? fromHash.current : null
      const valid = target && (target.view.kind !== 'club' || w.teamById.has(target.view.id)) && (target.view.kind !== 'league' || w.leagues.some(l => l.id === (target.view as { id: number }).id))
      setGame(active); setWorld(w); setFileName(file.name)
      setView(valid ? target!.view : home); setSel(valid && target!.player ? w.playerById.get(target!.player) ?? null : null)
    } catch (e: any) { setErr(e.message || String(e)) }
    setBusy(''); loadingFile.current = false
  }

  const gamePanel = <fieldset className="game-controls" disabled={!!busy}><Games active={game} onSelect={selectGame} onLoad={load} refresh={snapTick} /></fieldset>
  if (!world && reopening) return <div className="landing reopening"><div className="hero"><div><h1>FC Manager Companion</h1><p className="sub" role="status" style={{ margin: 0 }}>{busy || 'Reopening your save…'}</p></div></div><div className="reopen-bar"><i /></div></div>
  if (!world) return <div className="landing">
    <div className="hero"><div><h1>FC Manager Companion</h1><p className="sub" style={{ margin: 0 }}>Open an FC 26 or FC 27 career save and browse every league, club and player in your world — ratings, potential, values, contracts and how they change save by save.</p></div><ThemeButton t={themeCtl} /></div>
    <div className="grid">
      <div className="card"><h2>Add a save</h2><DropScreen onFile={load} busy={busy} err={err} /></div>
      <div className="card"><h2>Your games</h2>{gamePanel}</div>
    </div>
    {game && <details className="landing-history"><summary>Browse this game’s snapshots and player histories</summary><Snapshots key={game.id} gameId={game.id} refresh={snapTick} /></details>}
  </div>

  const c = world.career
  return (<HonoursProvider world={world} gameId={game?.id}><PrevCtx.Provider value={prev}><RenameCtx.Provider value={rename}>
    <TargetContext.Provider value={{ ids: game?.shortlist ?? [], toggle }}><div className="shell">
      <aside className="rail">
        <div className="brand"><small style={{ marginTop: 0, marginBottom: 6 }}>FC Companion · <span className="gbadge">FC {world.version}</span></small>{c.mode === 'player' ? 'Player Desk' : 'Manager Desk'}<small>{fileName}</small></div>
        <ClubSwitcher world={world} viewed={viewedClub ?? undefined} go={id => setView({ kind: 'club', id })} />
        <nav>
          <button className={view.kind === 'games' ? 'on' : ''} onClick={() => setView({ kind: 'games' })}>Games &amp; saves</button>
          <button className={view.kind === 'shortlist' ? 'on' : ''} onClick={() => setView({ kind: 'shortlist' })}>Shortlist ({game?.shortlist.length ?? 0})</button>
          {c.me && <button className={view.kind === 'me' ? 'on' : ''} onClick={() => setView({ kind: 'me' })}>My player</button>}
          {c.club && <button className={view.kind === 'my' ? 'on' : ''} onClick={() => setView({ kind: 'my' })}>My club</button>}
          <button className={view.kind === 'leagues' || view.kind === 'league' ? 'on' : ''} onClick={() => setView({ kind: 'leagues' })}>Leagues &amp; clubs</button>
          <button className={view.kind === 'seasons' ? 'on' : ''} onClick={() => setView({ kind: 'seasons' })}>Seasons &amp; awards</button>
          {world.version === 27 && <button className={view.kind === 'cups' ? 'on' : ''} onClick={() => setView({ kind: 'cups' })}>Cups &amp; Europe</button>}
          <button className={view.kind === 'countries' ? 'on' : ''} onClick={() => setView({ kind: 'countries' })}>Countries</button>
          {world.version === 27 && <button className={view.kind === 'simdesk' ? 'on' : ''} onClick={() => setView({ kind: 'simdesk' })}>Sim desk</button>}
          {world.version === 27 && <button className={view.kind === 'playstyles' ? 'on' : ''} onClick={() => setView({ kind: 'playstyles' })}>Dynamic PlayStyles</button>}
          <button className={view.kind === 'rankings' ? 'on' : ''} onClick={() => setView({ kind: 'rankings' })}>Strongest clubs</button>
          <button className={view.kind === 'players' ? 'on' : ''} onClick={() => setView({ kind: 'players' })}>Player search</button>
          <button className={view.kind === 'market' ? 'on' : ''} onClick={() => setView({ kind: 'market' })}>Market finder</button>
          <button className={view.kind === 'transfers' ? 'on' : ''} onClick={() => setView({ kind: 'transfers' })}>Transfers</button>
          <button className={view.kind === 'snapshots' ? 'on' : ''} onClick={() => setView({ kind: 'snapshots' })}>Snapshots &amp; compare</button>
        </nav>
        <div className="foot">{world.players.length.toLocaleString()} players · {world.teams.length} clubs · {world.leagues.length} leagues<br />Values are estimates from the game's rating curve; wages are shown only where the save holds a contract. In-game date is inferred from the latest event in the save.<div style={{ display: 'flex', gap: 8, marginBottom: 12 }}><ThemeButton t={themeCtl} /><button style={{ margin: 0 }} onClick={() => { forgetOpen(); setWorld(null); setSel(null); setView({ kind: 'leagues' }); history.pushState(null, '', location.pathname) }}>New save</button></div><div className="toggles"><label className="logo-toggle"><input type="checkbox" defaultChecked={logosEnabled()} onChange={e => { setLogosEnabled(e.target.checked); location.reload() }} /> Club crests</label><label className="logo-toggle"><input type="checkbox" defaultChecked={motionOn()} onChange={e => setMotion(e.target.checked)} /> Animations</label></div></div>
      </aside>
      <main className="main">
        {err && <p className="err" role="alert">{err}</p>}{busy && <p role="status">{busy}</p>}
        {notice && <p className="notice" role="status">{notice} <button className="text-btn" onClick={() => setNotice('')}>Dismiss</button></p>}
        {view.kind === 'games' && gamePanel}
        {view.kind === 'shortlist' && game && <Shortlist game={game} world={world} pick={setSel} toggle={toggle} refresh={snapTick} />}
        {view.kind === 'leagues' && <Leagues world={world} open={id => setView({ kind: 'league', id })} />}
        {view.kind === 'league' && <LeagueView league={world.leagues.find(l => l.id === view.id)!} back={() => setView({ kind: 'leagues' })} open={id => setView({ kind: 'club', id })} userClub={c.clubId} pick={setSel} world={world} />}
        {view.kind === 'club' && <ClubView team={world.teamById.get(view.id)!} world={world} back={() => setView({ kind: 'league', id: world.teamById.get(view.id)!.leagueId })} pick={setSel} gameId={game?.id} />}
        {view.kind === 'rankings' && <Rankings world={world} prevTeams={prev?.teams} prevLabel={prev?.label} openClub={id => setView({ kind: 'club', id })} pick={setSel} />}
        {view.kind === 'simdesk' && <Advisor world={world} gameId={game?.id} pick={setSel} openClub={id => setView({ kind: 'club', id })} />}
        {view.kind === 'playstyles' && <Playstyles world={world} gameId={game?.id} pick={setSel} />}
        {view.kind === 'countries' && <Countries world={world} gameId={game?.id} pick={setSel} openClub={id => setView({ kind: 'club', id })} />}
        {view.kind === 'cups' && <Cups world={world} gameId={game?.id} openClub={id => setView({ kind: 'club', id })} />}
        {view.kind === 'seasons' && <Seasons world={world} gameId={game?.id} pick={setSel} openClub={id => setView({ kind: 'club', id })} />}
        {view.kind === 'players' && <Search world={world} pick={setSel} openClub={id => setView({ kind: 'club', id })} />}
        {view.kind === 'market' && <Market world={world} prev={prev?.map ?? null} openClub={id => setView({ kind: 'club', id })} pick={setSel} />}
        {view.kind === 'transfers' && <Transfers world={world} gameId={game?.id} refresh={snapTick} openClub={id => setView({ kind: 'club', id })} pick={id => { const p = world.playerById.get(id); if (p) setSel(p) }} />}
        {view.kind === 'snapshots' && <Snapshots key={game?.id} gameId={game?.id ?? 'legacy'} currentId={snapId} refresh={snapTick} />}
        {view.kind === 'me' && c.me && <MyPlayer me={c.me} world={world} gameId={game?.id} refresh={snapTick} pick={setSel} openClub={id => setView({ kind: 'club', id })} />}
        {view.kind === 'my' && c.club && <MyClub game={game} onGameChange={setGame} world={world} open={() => setView({ kind: 'club', id: c.club!.id })} pick={setSel} />}
      </main>
      {sel && <PlayerModal gameId={game?.id ?? 'legacy'} refresh={snapTick} p={sel} world={world} close={() => setSel(null)} openClub={id => { setSel(null); setView({ kind: 'club', id }) }} />}
    </div></TargetContext.Provider></RenameCtx.Provider></PrevCtx.Provider></HonoursProvider>
  )
}

function DropScreen({ onFile, busy, err }: { onFile: (f: File) => void; busy: string; err: string }) {
  const [over, setOver] = useState(false)
  return (
    <div className="drop">
      <div className={'zone' + (over ? ' over' : '')} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); if (busy) return; const f = e.dataTransfer.files[0]; if (f) onFile(f) }}>
        <strong>Drop your career save here</strong>
        <div>Files are named <span className="path">CmMgrC…</span> (manager career) or <span className="path">CmPlr…</span> (player career) and live in <span className="path">%LOCALAPPDATA%\EA SPORTS FC 26\settings</span></div>
        <label>Choose a file<input disabled={!!busy} type="file" onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f) }} /></label>
        {busy && <div className="progress">{busy}</div>}
      </div>
      {err && <div className="err">{err}</div>}
      <p className="note">Everything is decoded in your browser; the save never leaves your machine. Each save you open is stored as a snapshot in the selected game, so later saves from the same career can be compared.</p>
    </div>
  )
}

function Leagues({ world, open }: { world: World; open: (id: number) => void }) {
  const [g, setG] = useState<'all' | 'men' | 'women'>('all')
  const ls = world.leagues.filter(l => g === 'all' || (g === 'women') === l.women)
  return <>
    <h1>Leagues</h1>
    <p className="sub">Ranked by average club rating. Pick a league to see its clubs.</p>
    <div className="bar"><div className="seg">{(['all', 'men', 'women'] as const).map(k => <button key={k} className={g === k ? 'on' : ''} onClick={() => setG(k)}>{k[0].toUpperCase() + k.slice(1)}</button>)}</div><span className="count">{ls.length} leagues</span></div>
    <div className="lg-grid">{ls.map(l => <button key={l.id} className="lg-card" onClick={() => open(l.id)}>
      <div className="big">{l.avgOvr}</div><div><b>{l.name}</b><span>{l.teams.length} clubs · best {Math.max(...l.teams.map(t => t.ovr))} · {l.teams[0]?.played ? `leader ${l.teams[0].name}` : `strongest ${l.teams.slice().sort((a, b) => b.ovr - a.ovr)[0].name}`}</span></div>
    </button>)}</div>
  </>
}

function useSort<T>(rows: T[], init: string, get: (r: T, k: string) => any, initDesc = true, tie?: (a: T, b: T) => number) {
  const [k, setK] = useState(init); const [desc, setDesc] = useState(initDesc)
  const sorted = useMemo(() => rows.slice().sort((a, b) => { const x = get(a, k), y = get(b, k); const c = typeof x === 'string' ? x.localeCompare(y) : (x ?? 0) - (y ?? 0); return (desc ? -c : c) || (tie ? tie(a, b) : 0) }), [rows, k, desc])
  const Th = ({ id, label, num, asc }: { id: string; label: string; num?: boolean; asc?: boolean }) => <th className={'sortable' + (num ? ' num' : '')} onClick={() => { if (k === id) setDesc(!desc); else { setK(id); setDesc(!asc) } }}>{label}{k === id ? (desc ? ' ▾' : ' ▴') : ''}</th>
  return { sorted, Th }
}

function LeagueBest({ league, open, pick, world }: { league: League; open: (id: number) => void; pick: (p: Player) => void; world: World }) {
  const prev = useContext(PrevCtx)
  const [pos, setPos] = useState(''); const [by, setBy] = useState<'ovr' | 'pot' | 'value' | 'growth'>('ovr'); const [n, setN] = useState(25); const [maxAge, setMaxAge] = useState(99)
  const rows = useMemo(() => {
    const all = league.teams.flatMap(t => t.players).filter(p => matchesPos(p, pos) && p.age <= maxAge)
    all.sort((a, b) => by === 'ovr' ? rankOrder(a, b) : by === 'pot' ? b.pot - a.pot || rankOrder(a, b) : by === 'value' ? b.value - a.value : (b.pot - b.ovr) - (a.pot - a.ovr) || b.pot - a.pot)
    return all.slice(0, n)
  }, [league, pos, by, n, maxAge])
  return <>
    <h2>Best players in {league.name}</h2>
    <div className="bar">
      <select aria-label="Position" value={pos} onChange={e => setPos(e.target.value)}><option value="">Any position</option><optgroup label="Groups">{POS_GROUPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</optgroup><optgroup label="Positions">{POS_ORDER.map(p => <option key={p}>{p}</option>)}</optgroup></select>
      <div className="seg">{(['ovr', 'pot', 'value', 'growth'] as const).map(k => <button key={k} className={by === k ? 'on' : ''} onClick={() => setBy(k)}>{{ ovr: 'Overall', pot: 'Potential', value: 'Value', growth: 'Room to grow' }[k]}</button>)}</div>
      <span className="range">Max age <input type="number" value={maxAge} onChange={e => setMaxAge(+e.target.value || 99)} /></span>
      <div className="seg">{[10, 25, 50, 100].map(k => <button key={k} className={n === k ? 'on' : ''} onClick={() => setN(k)}>Top {k}</button>)}</div>
    </div>
    <Table className="tbl"><thead><tr><th className="num">#</th><th>Player</th><th>Pos</th><th className="num">Age</th><th>Nation</th><th>Club</th><th className="num">World rank</th><th>Class</th><th className="num">OVR</th><th className="num">POT</th><th className="num">Value</th><th className="num">Contract</th></tr></thead><tbody>
      {rows.map((p, i) => <tr key={p.id} className="click" onClick={() => pick(p)}>
        <td className="num dim">{i + 1}</td><td className="name"><span className={p.known ? '' : 'unk'}>{p.name}</span>{!p.known && <Pencil p={p} />}</td><td><Pos p={p.pos} />{pos && !pos.startsWith('G:') && p.pos !== pos && <span className="dim" style={{ marginLeft: 6, fontSize: 12 }}>also {pos}</span>}</td>
        <td className="num">{p.age}</td><td>{p.nation}</td><td><a href="#" className="with-crest" onClick={e => { e.preventDefault(); e.stopPropagation(); open(p.teamId) }}>{world.teamById.get(p.teamId) && <Logo team={world.teamById.get(p.teamId)!} size={18} />}{p.team}</a></td><td className="num"><RankTag p={p} was={prev?.map.get(p.id)?.rk} /></td><td><ClassTag p={p} /></td>
        <td className="num"><Rating v={p.ovr} /></td><td className="num"><Rating v={p.pot} /></td><td className="num">{fmtMoney(p.value)}</td><td className="num">{p.contractUntil || '–'}</td>
      </tr>)}
    </tbody></Table>
  </>
}

function LeagueLeaders({ league, pick, world }: { league: League; pick: (p: Player) => void; world: World }) {
  const comp = [...world.competitions.values()].find(c => c.kind === 'league' && c.leagueId === league.id)
  const rows = useMemo(() => !comp ? [] : world.players.flatMap(p => (p.seasonStats ?? []).filter(s => s.comp === comp.id).map(s => ({ p, s }))), [world, comp])
  if (!comp) return <p className="dim" style={{ marginTop: 28 }}>The game doesn't keep player stats for this league in this save (FC 27 tracks them only for its more detailed simulation leagues).</p>
  const minApps = Math.max(3, Math.round(Math.max(0, ...rows.map(r => r.s.apps)) / 3))
  const boards: [string, (r: { s: CompStat }) => number, (r: { s: CompStat }) => string, (r: { s: CompStat }) => boolean][] = [
    ['Top scorers', r => r.s.goals * 1000 - r.s.apps, r => `${r.s.goals}`, r => r.s.goals > 0],
    ['Most assists', r => r.s.assists * 1000 - r.s.apps, r => `${r.s.assists}`, r => r.s.assists > 0],
    ['Best average rating', r => r.s.rating ?? 0, r => (r.s.avg ?? 0).toFixed(2), r => r.s.apps >= minApps],
    ['Clean sheets (keepers)', r => r.s.cs * 1000 - r.s.apps, r => `${r.s.cs}`, r => r.s.cs > 0 && (world.playerById.get((r as any).p.id)?.pos === 'GK')],
  ]
  return <section className="leaders"><h2>This season's leaders</h2><p className="sub">{comp.name} · {rows.length.toLocaleString()} players have played · ratings need {minApps}+ apps</p>
    <div className="leader-grid">{boards.map(([title, score, show, keep]) => <div key={title} className="leader-card"><h3>{title}</h3><ol>
      {rows.filter(keep).sort((a, b) => score(b) - score(a)).slice(0, 8).map(({ p, s }) => <li key={p.id} onClick={() => pick(p)}><span className="ln">{p.name}<small>{world.teamById.get(s.team)?.name ?? p.team} · {s.apps} apps</small></span><b>{show({ s })}</b></li>)}
    </ol></div>)}</div></section>
}

function LeagueView({ league, back, open, userClub, pick, world }: { league: League; back: () => void; open: (id: number) => void; userClub: number; pick: (p: Player) => void; world: World }) {
  const hasTable = league.teams.some(t => t.played > 0)
  const { sorted, Th } = useSort(league.teams, hasTable ? 'pos' : 'ovr', (t, k) => k === 'pos' ? -(t.tablePos || 99) : k === 'gd' ? t.gf - t.ga : k === 'name' ? t.name : k === 'gameOvr' ? t.game.ovr : k === 'ovr' ? (t.rating?.score ?? t.ovr) : (t as any)[k], true)
  return <>
    <div className="crumb"><button onClick={back}>Leagues</button><span>/</span><span>{league.name}</span></div>
    <h1>{league.name}</h1>
    <p className="sub">{league.teams.length} clubs · average rating {league.avgOvr}{league.women ? ' · women\'s competition' : ''}</p>
    <Table className="tbl"><thead><tr>
      {hasTable && <Th id="pos" label="#" num />}<Th id="name" label="Club" /><Th id="ovr" label="OVR" num /><Th id="gameOvr" label="In-game" num /><Th id="att" label="ATT" num /><Th id="mid" label="MID" num /><Th id="def" label="DEF" num /><th>Stars</th><Th id="squadValue" label="Squad value" num /><Th id="worth" label="Club worth" num /><Th id="squadSize" label="Squad" num /><Th id="avgAge" label="Avg age" num />
      {hasTable && <><Th id="played" label="P" num /><Th id="w" label="W" num /><Th id="d" label="D" num /><Th id="l" label="L" num /><Th id="gd" label="GD" num /><Th id="points" label="Pts" num /></>}
    </tr></thead><tbody>
      {sorted.map(t => <tr key={t.id} className={'click' + (t.id === userClub ? ' user' : '')} onClick={() => open(t.id)}>
        {hasTable && <td className="num dim">{t.tablePos || '–'}</td>}
        <td className="name"><span className="with-crest"><Logo team={t} size={22} />{t.name}</span></td><td className="num" title={t.rating ? `Companion rating ${t.rating.score}` : undefined}><Rating v={t.ovr} /></td><td className="num dim">{t.game.ovr}</td><td className="num">{t.att}</td><td className="num">{t.mid}</td><td className="num">{t.def}</td>
        <td><Stars n={t.stars} /></td><td className="num">{fmtMoney(t.squadValue)}</td><td className="num">{t.worth ? fmtMoney(t.worth) : '–'}</td><td className="num">{t.squadSize}</td><td className="num">{t.avgAge}</td>
        {hasTable && <><td className="num">{t.played}</td><td className="num dim">{t.w}</td><td className="num dim">{t.d}</td><td className="num dim">{t.l}</td><td className="num dim">{t.gf - t.ga > 0 ? '+' : ''}{t.gf - t.ga}</td><td className="num"><b>{t.points}</b></td></>}
      </tr>)}
    </tbody></Table>
    {world.version === 27 && <LeagueLeaders league={league} pick={pick} world={world} />}
    <LeagueBest league={league} open={open} pick={pick} world={world} />
  </>
}

function ClubHeader({ t, world }: { t: Team; world: World }) {
  const ovr = useCountUp(t.ovr)
  const [how, setHow] = useState(false)
  const r = t.rating
  // Our scale sits ~3 points above the game's (it averages the XI; the game discounts it), so only flag a real gap.
  const lag = r ? r.score - GAME_OFFSET - t.game.ovr : 0
  return <div className="club-head">
    <div className="stripe">{t.colors.map((c, i) => <i key={i} style={{ background: c }} />)}</div>
    <div className="body">
      <div className="ovr" title={r ? `Companion rating ${r.score}` : 'Stored game rating'}>{ovr}<small>{r ? 'squad rating' : 'overall'} · <Stars n={t.stars} /></small></div>
      <div className="club-title"><Logo team={t} size={72} className="club-crest" /><div><h1>{t.name}</h1><div className="meta">{t.league}{t.played ? ` · ${ordinal(t.tablePos)} in table, ${t.points} pts from ${t.played}` : ' · season not started'}{t.founded ? ` · est. ${t.founded}` : ''}{t.capacity ? ` · ${t.capacity.toLocaleString()} seats` : ''}{t.id === world.career.clubId ? ' · your club' : ''}</div>
        {world.managers.get(t.id) && <div className="meta club-mgr">Manager <b>{world.managers.get(t.id)}</b>{world.managerSince.get(t.id) ? <span className="dim"> · since {fmtDate(new Date(world.managerSince.get(t.id)!))}</span> : null}</div>}
        {r && <div className="rating-line">{t.ratingRank ? <><b>{ordinal(t.ratingRank)}</b> strongest {t.gender === 1 ? "women's " : ''}squad in the world{t.ratingLeagueRank ? <> · <b>{ordinal(t.ratingLeagueRank)}</b> in the league</> : null} · </> : null}
          <span className="dim">in-game {t.game.ovr} <Stars n={t.game.stars} />{lag >= 3 ? ' — the game hasn\'t caught up with this squad yet' : ''}</span>
          <button className="text-btn how-btn" onClick={() => setHow(h => !h)} aria-expanded={how}>{how ? 'Hide breakdown' : 'How it\'s rated'}</button></div>}
      </div></div>
      <div className="kpis">
        <div className="kpi"><b>{t.att} / {t.mid} / {t.def}{r ? <> / {t.gk}</> : null}</b><span>Attack / midfield / defence{r ? ' / keeper' : ''}</span></div>
        <div className="kpi"><b>{fmtMoney(t.squadValue)}</b><span>Squad value</span></div>
        <div className="kpi"><b>{t.worth ? fmtMoney(t.worth) : '–'}</b><span>Club worth</span></div>
        <div className="kpi"><b>{t.squadSize} · {t.avgAge}</b><span>Players · average age</span></div>
        {world.version === 27 && <div className="kpi"><b>{fmtMoney(t.players.reduce((s, p) => s + (p.wage ?? 0), 0))}</b><span>Wage bill / week</span></div>}
      </div>
    </div>
    {r && <Collapse open={how}><RatingBreakdown t={t} /></Collapse>}
  </div>
}
const GAME_OFFSET = 3.3
const FIT_LABEL = { main: 'main position', secondary: 'secondary −1', adapted: 'adapted −4', out: 'out of position −12', empty: 'no one' } as const
function RatingBreakdown({ t }: { t: Team }) {
  const r = t.rating!
  const lines = (['ATT', 'MID', 'DEF', 'GK'] as const).map(l => ({ l, slots: r.xi.filter(x => x.line === l) }))
  return <div className="rating-break">
    <div className="rb-xi">
      <h3>Strongest XI · {r.formation}</h3>
      {lines.map(({ l, slots }) => <div key={l} className="rb-line"><span className="rb-tag">{l}<b>{r.lines[l]}</b></span>
        <div className="rb-slots">{slots.map((x, i) => <div key={i} className={'rb-slot fit-' + x.fit} title={x.player ? `${x.player.name} · ${x.player.pos} ${x.player.ovr} → ${x.slot} ${x.eff} (${FIT_LABEL[x.fit]})` : 'Empty slot (counts as 50)'}>
          <small>{x.slot}</small><b>{x.player?.shortName ?? '—'}</b><span>{x.eff}{x.fit !== 'main' && x.fit !== 'empty' ? <i> · {x.player!.pos}</i> : null}</span></div>)}</div></div>)}
      {r.bench.length > 0 && <p className="dim rb-bench">Bench depth: {r.bench.map(p => `${p.shortName} ${p.ovr}`).join(' · ')}</p>}
    </div>
    <div className="rb-sum">
      <h3>The formula</h3>
      <div className="rb-row"><span>Core<small>average of the XI above</small></span><b>{r.core}</b><em>× 75%</em></div>
      <div className="rb-row"><span>Star power<small>best three in the XI</small></span><b>{r.top}</b><em>× 15%</em></div>
      <div className="rb-row"><span>Depth<small>best seven on the bench</small></span><b>{r.depth}</b><em>× 10%</em></div>
      <div className="rb-row total"><span>Squad rating<small>{r.score} rounds to {t.ovr}</small></span><b>{r.score}</b><em><Stars n={r.stars} /></em></div>
      <p className="dim">Every formation is tried and the best total wins. A player keeps his full rating in his main position, loses 1 in a listed secondary, 4 in a neighbouring role and 12 anywhere else. Stars: 5 from 85.5, 4½ from 81.5, 4 from 77.5, 3½ from 73.5, 3 from 71. The in-game figure ({t.game.ovr}) only refreshes when the game recalculates it — usually at a new season or when the team sheet is saved.</p>
    </div>
  </div>
}
const ordinal = (n: number) => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4) % 4] ?? 'th')

function Roster({ players, world, pick, wages, highlight }: { players: Player[]; world: World; pick: (p: Player) => void; wages: boolean; highlight?: number }) {
  const prev = useContext(PrevCtx)
  const [mode, setMode] = useState<'pos' | 'ovr' | 'pot' | 'value' | 'age' | 'nation'>('pos')
  const rows = useMemo(() => {
    const r = players.slice()
    if (mode === 'ovr') r.sort(rankOrder); else if (mode === 'pot') r.sort((a, b) => b.pot - a.pot || rankOrder(a, b))
    else if (mode === 'value') r.sort((a, b) => b.value - a.value); else if (mode === 'age') r.sort((a, b) => a.age - b.age || b.ovr - a.ovr)
    else if (mode === 'nation') { const n = new Map<string, number>(); for (const p of r) n.set(p.nation, (n.get(p.nation) ?? 0) + 1); r.sort((a, b) => n.get(b.nation)! - n.get(a.nation)! || a.nation.localeCompare(b.nation) || rankOrder(a, b)) }
    return r
  }, [players, mode])
  const natCount = useMemo(() => { const m = new Map<string, number>(); for (const p of players) m.set(p.nation, (m.get(p.nation) ?? 0) + 1); return m }, [players])
  let lastGrp = ''
  return <>
    <div className="bar"><span style={{ color: 'var(--ink-2)' }}>Order by</span><div className="seg">{(['pos', 'ovr', 'pot', 'value', 'age', 'nation'] as const).map(k => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{{ pos: 'Position', ovr: 'Overall', pot: 'Potential', value: 'Value', age: 'Age', nation: 'Nationality' }[k]}</button>)}</div><span className="count">{players.length} players</span></div>
    <Table className="tbl"><thead><tr><th className="num">#</th><th>Player</th><th>Pos</th><th>Also</th><th className="num">Age</th><th className="num">Rank</th><th>Class</th><th>Archetype</th><th className="num">OVR</th><th className="num">POT</th><th className="num">Value</th>{wages && <th className="num">Wage / wk</th>}<th className="num">Contract</th>{world.version !== 27 ? <th className="num">Goals</th> : <th className="num" title="This season, club competitions: apps · goals · assists">Season</th>}</tr></thead><tbody>
      {rows.map(p => {
        const g = mode === 'pos' ? posGroup(p.pos) : mode === 'nation' ? p.nation : ''
        const label = mode === 'nation' ? `${g} · ${natCount.get(g)} player${natCount.get(g) === 1 ? '' : 's'}` : ({ GK: 'Goalkeepers', DEF: 'Defenders', MID: 'Midfielders', ATT: 'Forwards' } as Record<string, string>)[g]
        const head = g && g !== lastGrp ? <tr className="grp" key={'g' + g}><td colSpan={wages ? 14 : 13}>{label}</td></tr> : null
        lastGrp = g
        return <Fragment key={p.id}>{head}<tr className="click" onClick={() => pick(p)}>
          <td className="num dim">{p.jersey || '–'}</td>
          <td className="name"><span className={p.known ? '' : 'unk'}>{p.name}</span>{!p.known && <Pencil p={p} />}{p.id === world.teamById.get(p.teamId)?.captainId && <span className="tag">C</span>}{p.injury > 0 && <span className="tag inj">Injured</span>}{p.onLoanFrom && <span className="tag loan" title={`From ${p.onLoanFrom} until ${p.loanEnd}`}>Loan record</span>}{mode !== 'nation' && <small className="sub-nation">{p.nation}</small>}</td>
          <td><Pos p={p.pos} /></td><td className="dim">{p.positions.slice(1).join(' ')}</td><td className="num">{p.age}</td><td className="num"><RankTag p={p} was={prev?.map.get(p.id)?.rk} /></td><td><ClassTag p={p} /></td><td className="arch-cell" title={p.nation}>{p.archetype.roleLabel ?? p.archetype.label}</td>
          <td className="num"><Rating v={p.ovr} /></td><td className="num"><Rating v={p.pot} /></td><td className="num">{fmtMoney(p.value)}<Delta now={p.value} was={prev?.map.get(p.id)?.v} money /></td>
          {wages && <td className="num">{p.wage != null ? fmtMoney(p.wage) : '–'}</td>}
          <td className="num">{p.contractUntil || '–'}<small className="sub-nation" title={`Joined ${p.joinedLabel}`}>{p.tenure} at club</small></td>{world.version !== 27 ? <td className="num dim">{p.leagueGoals}</td> : <td className="num dim season-cell">{p.seasonStats ? (() => { const t = seasonTotals(p, world); return <>{t.apps}<i> apps · </i><b>{t.goals}</b><i>g · </i>{t.assists}<i>a</i></> })() : '–'}</td>}
        </tr></Fragment>
      })}
    </tbody></Table>
  </>
}

/** "Today · 4 Dec 2026 · 2026/27": the club as it is in the open save. */
const todayLabel = (w: World) => `Today · ${fmtDate(w.career.asOf)} · ${seasonKeyOf(w)}`
function ClubView({ team, world, back, pick, gameId }: { team: Team; world: World; back: () => void; pick: (p: Player) => void; gameId?: string }) {
  const [tab, setTab] = useState<'today' | 'review' | 'history'>('today'), [reviewKey, setReviewKey] = useState<string>()
  const seasons = useSeasons(world, gameId)
  useEffect(() => { setTab('today') }, [team.id])
  return <>
    <div className="crumb"><button onClick={back}>{team.league}</button><span>/</span><span>{team.name}</span></div>
    <ClubHeader t={team} world={world} />
    <div className="seg club-tabs">{([['today', todayLabel(world)], ['review', 'Season review'], ['history', 'History']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'today' && <Roster players={team.players} world={world} pick={pick} wages={team.id === world.career.clubId || world.version === 27} />}
    {tab === 'review' && <ClubSeasonReview teamId={team.id} world={world} seasons={seasons} initial={reviewKey} pick={pick} />}
    {tab === 'history' && <ClubHistory teamId={team.id} world={world} seasons={seasons} open={k => { setReviewKey(k); setTab('review') }} />}
  </>
}

/** Home screen for a Player Career save: you first, then the squad around you. */
function MyPlayer({ me, world, gameId, refresh, pick, openClub }: { me: Player; world: World; gameId?: string; refresh: number; pick: (p: Player) => void; openClub: (id: number) => void }) {
  const team = world.teamById.get(me.teamId)
  const grp = rankGroupOf(me.pos)
  // Everyone in your ranking pool (same gender and position group, real clubs only), in rank order.
  const pool = useMemo(() => world.players.filter(p => p.rank && p.gender === me.gender && rankGroupOf(p.pos) === grp).sort((a, b) => a.rank - b.rank), [world, me])
  const at = (r: number) => pool[r - 1]
  const milestones = [
    { label: `World's Best ${GROUP_LONG[grp]}`, rank: 1 },
    { label: 'World-Class', rank: 10 },
    { label: 'Elite', rank: 30 },
    { label: 'Top 100', rank: 100 },
  ].filter(m => me.rank > m.rank && at(m.rank)).map(m => ({ ...m, ovr: at(m.rank)!.ovr, gap: at(m.rank)!.ovr - me.ovr }))
  // Your age group: same pool, same age.
  const peers = useMemo(() => pool.filter(p => p.age === me.age).sort((a, b) => b.pot - a.pot || rankOrder(a, b)), [pool, me])
  const peerRank = peers.findIndex(p => p.id === me.id) + 1
  // Competition for your shirt: teammates whose primary position is yours.
  const rivals = useMemo(() => (team?.players ?? []).filter(p => p.pos === me.pos).sort(rankOrder), [team, me])
  const depth = rivals.findIndex(p => p.id === me.id) + 1
  const starter = rivals[0]
  const inGroup = useMemo(() => (team?.players ?? []).filter(p => rankGroupOf(p.pos) === grp).sort(rankOrder), [team, me])
  const groupDepth = inGroup.findIndex(p => p.id === me.id) + 1
  return <>
    <div className="me-hero">
      <div className={'me-card' + (me.ovr >= 85 ? ' gold' : '')}><div className="o">{me.ovr}</div><div className="p">{me.pos}</div><div className="pot">Potential {me.pot}</div></div>
      <div className="me-main">
        <span className="arch-kicker">Player career · Season {world.career.season} ({seasonLabel(world.career.season)})</span>
        <h1>{me.name}</h1>
        <div className="meta">{team ? <a href="#" className="with-crest" onClick={e => { e.preventDefault(); openClub(team.id) }}><Logo team={team} size={20} />{team.name}</a> : 'Free agent'} · {me.league} · {me.nation} · {me.age} years old</div>
        <div className="me-standing"><ClassTag p={me} />{me.rank ? <span>#{me.rank} {GROUP_LONG[grp].toLowerCase()} in the world</span> : null}<span className="dim">{me.archetype.roleLabel ?? me.archetype.label}</span></div>
        <div className="facts">
          <div><span>Still to grow</span><b>+{Math.max(0, me.pot - me.ovr)}</b></div>
          <div><span>Estimated value</span><b>{fmtMoney(me.value)}</b></div>
          <div><span>Wage</span><b>{fmtMoney(me.wage ?? world.career.wage)} / wk</b></div>
          <div><span>Contract until</span><b>{me.contractUntil || '–'}</b></div>
          <div><span>Squad role</span><b>{me.squadPos}{me.jersey ? ` · #${me.jersey}` : ''}</b></div>
          <div><span>At club since</span><b>{me.joinedLabel}<span className="dim" style={{ display: 'block', fontWeight: 400, fontSize: 12 }}>{me.tenure}</span></b></div>
          {world.career.agent && <div><span>Agent</span><b>{world.career.agent}</b></div>}
          {world.version !== 27 && <div><span>League goals</span><b>{me.leagueGoals}</b></div>}
        </div>
        <button className="btn" onClick={() => pick(me)}>Full profile — attributes, roles, history</button>
      </div>
    </div>

    <div className="me-grid">
      <section className="me-panel">
        <h2>Your spot in the squad</h2>
        <p className="sub">{rivals.length <= 1 ? <>You are the only {me.pos} at {team?.name}.</> : depth === 1 ? <>You are first choice at {me.pos} — {rivals.length - 1} {rivals.length === 2 ? 'other' : 'others'} behind you.</> : <>You are {ordinal(depth)} of {rivals.length} at {me.pos}; {starter?.shortName} ({starter?.ovr}) holds the shirt, {starter ? starter.ovr - me.ovr : 0} ahead of you.</>} {ordinal(groupDepth)} of {inGroup.length} {GROUP_PLURAL[grp]} in the squad.</p>
        <Table className="tbl"><thead><tr><th className="num">#</th><th>Player</th><th className="num">Age</th><th className="num">OVR</th><th className="num">POT</th><th>Squad slot</th></tr></thead><tbody>
          {rivals.map((p, i) => <tr key={p.id} className={'click' + (p.id === me.id ? ' me' : '')} onClick={() => pick(p)}><td className="num dim">{i + 1}</td><td className="name">{p.name}</td><td className="num">{p.age}</td><td className="num"><Rating v={p.ovr} /></td><td className="num dim">{p.pot}</td><td className="dim">{p.squadPos}</td></tr>)}
        </tbody></Table>
      </section>

      <section className="me-panel">
        <h2>Road to the top</h2>
        <p className="sub">Where you stand among the world's {me.gender ? "women's " : ''}{GROUP_PLURAL[grp]}, and the overall it currently takes to reach each tier.</p>
        {milestones.length === 0 ? <p>You are the world's best {GROUP_LONG[grp].toLowerCase()}.</p> :
          <div className="milestones">{milestones.map(m => <div key={m.rank} className="ms"><span>{m.label}</span><b>{m.ovr} OVR</b><em className={m.gap <= 0 ? 'ok' : ''}>{m.gap <= 0 ? 'rating is there — rank follows' : `+${m.gap} to go`}</em></div>)}</div>}
        {peers.length > 1 && <p className="sub" style={{ marginTop: 14 }}>Among {peers.length} {me.age}-year-old {GROUP_PLURAL[grp]}, your potential ranks <b>#{peerRank}</b>{peers[0].id !== me.id && <> — {peers[0].shortName} ({peers[0].ovr}/{peers[0].pot}, {peers[0].team}) is top</>}.</p>}
      </section>
    </div>

    <Suitors p={me} world={world} openClub={openClub} />

    <h2>Teammates</h2>
    {team ? <Roster players={team.players} world={world} pick={pick} wages={world.version === 27} highlight={me.id} /> : <p className="dim">You are without a club.</p>}

    {gameId && <Timeline id={me.id} gameId={gameId} refresh={refresh} />}
  </>
}

function MyClub({ world, open, pick, game, onGameChange }: { game: Game | null; onGameChange: (g:Game)=>void; world: World; open: () => void; pick: (p: Player) => void }) {
  const [tab, setTab] = useState('overview'), [reviewKey, setReviewKey] = useState<string>()
  const seasons = useSeasons(world, game?.id)
  const [recordedHistory,setRecordedHistory]=useState<HistoryFinish[]>([])
  useEffect(()=>{let live=true;if(game)allSnapshots(game.id).then(snaps=>{if(live)setRecordedHistory(snaps.flatMap(s=>s.history??[]))});return()=>{live=false}},[game?.id,world])
  async function changeFinish(key:string,position:number|null){if(!game)return;await setHistoryPosition(game.id,key,position);const updated=(await listGames()).find(g=>g.id===game.id);if(updated)onGameChange(updated)}
  const c = world.career, t = c.club!
  const contracted = t.players.filter(p => p.wage != null)
  const wageBill = contracted.reduce((s, p) => s + (p.wage ?? 0), 0)
  const contracts = t.players.filter(p=>p.contractUntil>0)
  const rising = t.players.filter(p => p.pot - p.ovr >= 5).sort((a, b) => b.pot - a.pot).slice(0, 8)
  return <>
    <ClubHeader t={t} world={world} />
    <div className="seg club-tabs">{['overview','review','history','youth','planning'].map(k => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{({overview:todayLabel(world),review:'Season review',history:'History',youth:`Youth (${world.youth.length})`,planning:'Squad planning & depth'} as Record<string,string>)[k]}</button>)}</div>
    {tab === 'review' ? <ClubSeasonReview teamId={t.id} world={world} seasons={seasons} initial={reviewKey} pick={pick} /> : tab === 'history' ? <ClubHistory teamId={t.id} world={world} seasons={seasons} open={k => { setReviewKey(k); setTab('review') }} /> : tab === 'youth' ? <Youth world={world} pick={pick} /> : tab === 'planning' ? <Planner world={world} pick={pick} /> : <>
    <div className="split">
      <div className="kpi"><b>{fmtMoney(wageBill)}</b><span>Weekly wage bill across {contracted.length} contracts</span></div>
      <div className="kpi"><b>{c.manager}</b><span>Manager · season {c.season} ({seasonLabel(c.season)}){c.wage ? <> · {fmtMoney(c.wage)}/wk</> : null}</span></div>
      <div className="kpi"><b>{contracts.length}</b><span>Recorded contract end years</span></div>
    </div>
    {c.history.length > 0 && <>
      <h2>Manager history</h2><p className="sub">This save contains the career’s history from earlier seasons. A zero finishing position means the save has no recorded placement; it is never displayed as 0th. Each history row is not a stored snapshot. The first snapshot you imported can be from a later season.</p>
      <Table className="tbl"><thead><tr><th className="num">Season</th><th>Club</th><th>League</th><th className="num">Pos</th><th className="num">P</th><th className="num">W</th><th className="num">D</th><th className="num">L</th><th className="num">GF</th><th className="num">GA</th><th className="num">Pts</th><th>Biggest signing</th><th>Biggest sale</th><th className="num">Job security</th></tr></thead><tbody>
        {c.history.map((h, i) => <tr key={`${h.season}-${h.teamid}-${i}`}><td className="num">{h.season as number} <span className="dim">{seasonLabel(h.season as number)}</span></td><td className="name">{world.teamById.get(h.teamid as number)?.name ?? '–'}</td><td className="dim">{world.leagues.find(l => l.id === h.leagueid)?.name ?? '–'}</td><td className="num"><HistoryPosition season={Number(h.season)} team={Number(h.teamid)} league={Number(h.leagueid)} recorded={Number(h.tableposition)} currentSeason={c.season} history={recordedHistory} game={game} onSave={changeFinish} /></td><td className="num">{h.games_played as number}</td><td className="num">{h.wins as number}</td><td className="num">{h.draws as number}</td><td className="num">{h.losses as number}</td><td className="num">{h.goals_for as number}</td><td className="num">{h.goals_against as number}</td><td className="num"><b>{h.points as number}</b></td>
          <td>{h.bigbuyplayername ? `${h.bigbuyplayername} (${fmtMoney(h.bigbuyamount as number)})` : '–'}</td><td>{h.bigsellplayername ? `${h.bigsellplayername} (${fmtMoney(h.bigsellamount as number)})` : '–'}</td><td className="num">{h.jobsecurityscore as number}</td></tr>)}
      </tbody></Table>
    </>}
    {rising.length > 0 && <>
      <h2>Room to grow</h2>
      <Table className="tbl"><thead><tr><th>Player</th><th>Pos</th><th>Born</th><th className="num">OVR</th><th className="num">POT</th></tr></thead><tbody>
        {rising.map(p => <tr key={p.id} className="click" onClick={() => pick(p)}><td className="name">{p.name}</td><td><Pos p={p.pos} /></td><td>{p.birth}</td><td className="num"><Rating v={p.ovr} /></td><td className="num"><Rating v={p.pot} /></td></tr>)}
      </tbody></Table>
    </>}
    <h2>Squad</h2>
    <Roster players={t.players} world={world} pick={pick} wages />
    <p className="sub" style={{ marginTop: 12 }}><button className="lg-card" style={{ padding: '8px 14px' }} onClick={open}>Open club page</button></p>
    </>}
  </>
}

const R = ({ v, set }: { v: number[]; set: (v: number[]) => void }) => <><input type="number" value={v[0]} onChange={e => set([+e.target.value, v[1]])} /><span>–</span><input type="number" value={v[1]} onChange={e => set([v[0], +e.target.value])} /></>

// World-wide indexes are rebuilt only when a new save is opened, not on every visit to a screen.
const depthCache = new WeakMap<World, Map<boolean, ReturnType<typeof depthIndex>>>(), lineupCache = new WeakMap<World, ReturnType<typeof lineupIndex>>()
function cachedDepth(w: World, secondary: boolean) { let m = depthCache.get(w); if (!m) depthCache.set(w, m = new Map()); let d = m.get(secondary); if (!d) m.set(secondary, d = depthIndex(w, secondary)); return d }
function cachedLineups(w: World) { let l = lineupCache.get(w); if (!l) lineupCache.set(w, l = lineupIndex(w)); return l }
/** Up to three of a player's Ballon d'Or-level awards as chips, with a count of the rest. */
function HonourChips({ id }: { id: number }) {
  // Ballon d'Or-level awards only (Ballon d'Or, Kopa, Yashin, Gerd Müller): won ones first; at most one race he's only leading.
  const all = useContext(HonoursCtx).get(id)?.filter(h => h.pid != null && h.style === 'gold'); if (!all?.length) return null
  const won = all.filter(h => !h.pending).sort((a, b) => b.rank - a.rank)
  const lead = all.filter(h => h.pending).sort((a, b) => b.rank - a.rank)
  const show = [...won.slice(0, 3), ...(won.length < 3 ? lead.slice(0, 1) : [])], more = all.length - show.length
  return <div className="honour-chips">{show.map((h, i) => <AwardChip key={i} h={h} />)}{more > 0 && <span className="dim small">+{more}</span>}</div>
}

function Search({ world, pick, openClub }: { world: World; pick: (p: Player) => void; openClub: (id: number) => void }) {
  const prev = useContext(PrevCtx)
  const [role, setRole] = useState('all'), [contract, setContract] = useState(''), [foot, setFoot] = useState(''), [minGrowth, setMinGrowth] = useState(''), [minSkill, setMinSkill] = useState(''), [minWeak, setMinWeak] = useState(''), [fit, setFit] = useState(false), [notLoan, setNotLoan] = useState(false)
  const [includeSecondary, setIncludeSecondary] = useState(false), [slotOverride, setSlotOverride] = useState(0), [minAhead, setMinAhead] = useState(0)
  const depth = useMemo(() => cachedDepth(world, includeSecondary), [world, includeSecondary])
  const lineups = useMemo(() => cachedLineups(world), [world])
  const youthIds = useMemo(() => new Set(world.youth.map(y => y.id)), [world])
  const [q, setQ] = useState(''); const [g, setG] = useState<'all' | 0 | 1>(0); const [pos, setPos] = useState('')
  const [adv, setAdv] = useState(false); const [arch, setArch] = useState(''); const [role2, setRole2] = useState(''); const [roleLvl, setRoleLvl] = useState<'any' | '++'>('any'); const [tag, setTag] = useState(''); const [ovr, setOvr] = useState([40, 99]); const [pot, setPot] = useState([40, 99]); const [age, setAge] = useState([15, 45]); const [lg, setLg] = useState(-2); const [nat, setNat] = useState(''); const [gp, setGp] = useState(0); const [page, setPage] = useState(0)
  const specialLeagues = useMemo(() => new Set(world.leagues.filter(l => l.intl).map(l => l.id)), [world])
  // Squad-depth analysis runs over every player, so only do it when a depth filter or column is in use.
  const needDepth = adv || role !== 'all' || minAhead > 0
  const opportunities = useMemo(() => needDepth ? new Map(world.players.map(p => [p.id, opportunity(depth, lineups, p, pos || p.pos, slotOverride)])) : new Map<number, ReturnType<typeof opportunity>>(), [world, depth, lineups, pos, slotOverride, needDepth])
  const dq = useDeferredValue(q)
  const rows = useMemo(() => {
    const s = dq.trim().toLowerCase()
    return world.players.filter(p => !youthIds.has(p.id) &&
      (!contract || (p.contractUntil > 0 && p.contractUntil <= Number(contract))) && (!foot || p.foot === foot) && (!minGrowth || p.pot - p.ovr >= Number(minGrowth)) && (!minSkill || p.skill >= Number(minSkill)) && (!minWeak || p.weak >= Number(minWeak)) && (!fit || !p.injury) && (!notLoan || !p.onLoanFrom) &&
      (!needDepth || opportunities.get(p.id)!.ahead.length >= minAhead) && (role === 'all' || (role === 'backup' && opportunities.get(p.id)!.blocked) || (role === 'best' && opportunities.get(p.id)!.rank !== null && (opportunities.get(p.id)!.slots ?? 0) > 0 && !opportunities.get(p.id)!.blocked) || (role === 'buried' && opportunities.get(p.id)!.blocked && opportunities.get(p.id)!.ahead.length >= 2) || (role === 'bench' && p.teamId >= 0 && ['SUB','RES'].includes(p.squadPos)) || (role === 'xi' && p.teamId >= 0 && inSavedXI(p))) && (g === 'all' || p.gender === g) && (!pos || (pos.startsWith('G:') ? matchesPos(p, pos) : includeSecondary ? p.positions.includes(pos) : p.pos === pos)) && p.ovr >= ovr[0] && p.ovr <= ovr[1] && p.pot >= pot[0] && p.pot <= pot[1] && p.age >= age[0] && p.age <= age[1] && (!arch || p.archetype.id === arch) && (!role2 || p.roles.some(r => r.name === role2 && (roleLvl === 'any' || r.level === '++'))) && (!tag || p.archetype.tags.includes(tag)) && (lg === -2 ? !specialLeagues.has(p.leagueId) && !p.isYouth && !p.isSpecial : p.leagueId === lg) && (!nat || p.nation === nat) && (!gp || p.growthProfile === gp) && (!s || p.name.toLowerCase().includes(s) || p.team.toLowerCase().includes(s) || p.nation.toLowerCase().includes(s)))
  }, [world, dq, g, pos, ovr, pot, age, arch, role2, roleLvl, tag, lg, nat, gp, specialLeagues, role, contract, foot, minGrowth, minSkill, minWeak, fit, notLoan, depth, youthIds, opportunities, minAhead, includeSecondary])
  const allTags = useMemo(() => Array.from(new Set(world.players.flatMap(p => p.archetype.tags))).sort(), [world])
  // Nationalities with player counts for the current gender, A–Z.
  const nations = useMemo(() => { const m = new Map<string, number>(); for (const p of world.players) if ((g === 'all' || p.gender === g) && !p.isSpecial && !p.isYouth) m.set(p.nation, (m.get(p.nation) ?? 0) + 1); return [...m].sort((a, b) => a[0].localeCompare(b[0])) }, [world, g])
  const showDepth = adv || role !== 'all' || minAhead > 0
  const { sorted, Th } = useSort(rows, 'ovr', (p, k) => (p as any)[k], true, rankOrder)
  useEffect(() => setPage(0), [rows])
  const per = 50, pages = Math.ceil(sorted.length / per)
  return <>
    <h1>Player search</h1>
    <p className="sub">Every player in the save. Search by name, club or nation; narrow by rating, potential, age, position and league. Open the squad-depth filters to find players stuck behind better options.</p>
    <div className="bar">
      <input type="text" placeholder="Name, club or nation" value={q} onChange={e => setQ(e.target.value)} />
      <div className="seg"><button className={g === 0 ? 'on' : ''} onClick={() => setG(0)}>Men</button><button className={g === 1 ? 'on' : ''} onClick={() => setG(1)}>Women</button></div>
      <select aria-label="Search position" value={pos} onChange={e => setPos(e.target.value)}><option value="">Any position</option><optgroup label="Groups">{POS_GROUPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</optgroup><optgroup label="Positions">{POS_ORDER.map(p => <option key={p}>{p}</option>)}</optgroup></select>
      <select value={lg} onChange={e => setLg(+e.target.value)}><option value={-2}>Any club league</option><option value={-1}>Free agents</option>{world.leagues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
      <select aria-label="Nationality" value={nat} onChange={e => setNat(e.target.value)}><option value="">Any nationality</option>{nations.map(([n, c]) => <option key={n} value={n}>{n} ({c.toLocaleString()})</option>)}</select>
    </div>
    <div className="bar">
      <span className="range">OVR <R v={ovr} set={setOvr} /></span><span className="range">POT <R v={pot} set={setPot} /></span><span className="range">Age <R v={age} set={setAge} /></span>
      <select aria-label="Archetype" value={arch} onChange={e => setArch(e.target.value)}><option value="">Any archetype</option>{(Object.keys(GROUP_LABEL) as Group[]).map(g => <optgroup key={g} label={GROUP_LABEL[g]}>{ARCHETYPES.filter(x => x.group === g).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}</select>
      <select aria-label="Player role" value={role2} onChange={e => setRole2(e.target.value)}><option value="">Any role</option>{ROLE_NAMES.map(n => <option key={n}>{n}</option>)}</select>
      {role2 && <div className="seg"><button className={roleLvl === 'any' ? 'on' : ''} onClick={() => setRoleLvl('any')}>+ or ++</button><button className={roleLvl === '++' ? 'on' : ''} onClick={() => setRoleLvl('++')}>++ only</button></div>}
      {world.version === 27 && <select aria-label="Growth profile" value={gp} onChange={e => setGp(+e.target.value)}><option value={0}>Any growth profile</option>{Object.entries(GROWTH_PROFILES).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select>}
      <select aria-label="Style tag" value={tag} onChange={e => setTag(e.target.value)}><option value="">Any style tag</option>{allTags.map(t => <option key={t}>{t}</option>)}</select>
      <span className="count">{sorted.length.toLocaleString()} players</span>
    </div>
    <details className="adv" open={adv} onToggle={e => setAdv((e.target as HTMLDetailsElement).open)}><summary>Squad-depth filters (role, starting slots, contract, foot, skills)</summary><div className="bar advanced-filters">
      <label>Club role<select value={role} onChange={e => setRole(e.target.value)}><option value="all">Any role</option><option value="backup">Outside starting slots</option><option value="buried">Buried behind 2+ players</option><option value="best">Within starting slots</option><option value="bench">Saved substitutes / reserves</option><option value="xi">Saved starting XI</option></select></label>
      <label>Position matching<select value={includeSecondary ? 'all' : 'primary'} onChange={e => setIncludeSecondary(e.target.value === 'all')}><option value="primary">Primary position only</option><option value="all">Include secondary positions</option></select></label>
      <label>Starting slots<select aria-label="Starting slots" value={slotOverride} onChange={e => setSlotOverride(Number(e.target.value))}><option value={0}>Auto: recorded XI only</option>{[1,2,3,4].map(n => <option key={n} value={n}>{n} starting slot{n > 1 ? 's' : ''}</option>)}</select></label>
      <label>Minimum players ahead<select value={minAhead} onChange={e => setMinAhead(Number(e.target.value))}>{[0,1,2,3,4].map(n => <option key={n} value={n}>{n === 0 ? 'Any' : `${n}+ higher-rated players`}</option>)}</select></label>
      
      <label>Contract ending by<input type="number" min="2000" placeholder="Year" value={contract} onChange={e => setContract(e.target.value)} /></label>
      <label>Min growth (POT − OVR)<input type="number" min="0" value={minGrowth} onChange={e => setMinGrowth(e.target.value)} /></label>
      <label>Foot<select value={foot} onChange={e => setFoot(e.target.value)}><option value="">Either</option><option>Right</option><option>Left</option></select></label>
      <label>Min skills<select value={minSkill} onChange={e => setMinSkill(e.target.value)}><option value="">Any</option>{[1,2,3,4,5].map(n => <option key={n} value={n}>{n}★</option>)}</select></label>
      <label>Min weak foot<select value={minWeak} onChange={e => setMinWeak(e.target.value)}><option value="">Any</option>{[1,2,3,4,5].map(n => <option key={n} value={n}>{n}★</option>)}</select></label>
      <label><input type="checkbox" checked={fit} onChange={e => setFit(e.target.checked)} /> Fit players only</label><label><input type="checkbox" checked={notLoan} onChange={e => setNotLoan(e.target.checked)} /> Exclude loan records</label>
      <button className="btn" onClick={() => { setQ(''); setG('all'); setPos(''); setOvr([40,99]); setPot([40,99]); setLg(-2); setNat(''); setGp(0); setRole('all'); setContract(''); setFoot(''); setMinGrowth(''); setMinSkill(''); setMinWeak(''); setFit(false); setNotLoan(false); setIncludeSecondary(false); setSlotOverride(0); setMinAhead(0) }}>Reset filters</button>
    </div><p className="note">Primary positions only by default. Slot counts come from the club's saved XI; if none is recorded, pick a slot count. Equal OVR does not count as "ahead".</p></details>
    {!sorted.length && <p className="sub">No players match these filters.</p>}
    <Table className="tbl"><thead><tr><th className="num">#</th><th aria-label="Shortlist"></th><Th id="name" label="Player" /><Th id="nation" label="Nation" asc /><th>Pos</th><Th id="age" label="Age" num /><Th id="team" label="Club" /><Th id="rank" label="Rank" num /><th>Class</th><th>Archetype</th><Th id="ovr" label="OVR" num /><Th id="pot" label="POT" num /><Th id="value" label="Value" num /><Th id="contractUntil" label="Contract" num />{showDepth && <><th>Starting opportunity</th><th>Players ahead at this position</th></>}</tr></thead><tbody>
      {sorted.slice(page * per, page * per + per).map((p, i) => <tr key={p.id} className="click" onClick={() => pick(p)}><td className="num dim">{page * per + i + 1}</td>
        <td><StarButton p={p} /></td><td className="name"><span className={p.known ? '' : 'unk'}>{p.name}</span>{!p.known && <Pencil p={p} />}{p.onLoanFrom && <span className="tag loan">Loan</span>}<HonourChips id={p.id} /></td><td className="nation-cell"><button className="text-btn" title={`Only ${p.nation}`} onClick={e => { e.stopPropagation(); setNat(p.nation) }}>{p.nation}</button></td><td><Pos p={p.pos} />{p.positions.length > 1 && <span className="dim" style={{ color: 'var(--ink-3)', marginLeft: 6, fontSize: 12 }}>{p.positions.slice(1).join(' ')}</span>}</td>
        <td className="num">{p.age}</td><td>{p.teamId >= 0 ? <a href="#" className="with-crest" onClick={e => { e.preventDefault(); e.stopPropagation(); openClub(p.teamId) }}>{world.teamById.get(p.teamId) && <Logo team={world.teamById.get(p.teamId)!} size={18} />}{p.team}</a> : <span className="dim">Free agent</span>}</td><td className="num"><RankTag p={p} was={prev?.map.get(p.id)?.rk} /></td><td><ClassTag p={p} /></td><td className="arch-cell">{p.archetype.roleLabel ?? p.archetype.label}{p.roles[0] && <small className="sub-nation">{p.roles[0].name} {p.roles[0].level}</small>}</td>
        <td className="num"><Rating v={p.ovr} /></td><td className="num"><Rating v={p.pot} /></td><td className="num">{fmtMoney(p.value)}<Delta now={p.value} was={prev?.map.get(p.id)?.v} money /></td><td className="num">{p.contractUntil || '–'}<small className="sub-nation" title={`Joined ${p.joinedLabel}`}>{p.tenure}</small></td>{showDepth && <><td className="hierarchy-cell">{(() => { const h = opportunities.get(p.id)!; return <><b>{h.status}</b><small>{h.rank !== null ? `#${h.rank} · ${pos || p.pos} · ${h.slots ?? '?'} starting slot${h.slots === 1 ? '' : 's'}` : 'Unassigned'}<br />{h.source}</small></> })()}</td><td className="competition-cell">{(() => { const h = opportunities.get(p.id)!; return h.ahead.length ? <>{h.ahead.map(a => <button key={a.id} className="text-btn" onClick={e => { e.stopPropagation(); pick(a) }}>{a.name} · {a.ovr}<small>{a.pos}{a.pos !== (pos || p.pos) ? ' · secondary option' : ' · primary'}{inSavedXI(a) ? ` · saved: ${a.squadPos}` : ''}</small></button>)}</> : h.rank !== null ? <span className="dim">No higher-rated peers</span> : '—' })()}</td></>}
      </tr>)}
    </tbody></Table>
    {pages > 1 && <div className="pager"><button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1} of {pages}</span><button disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</button></div>}
  </>
}

function Suitors({ p, world, openClub }: { p: Player; world: World; openClub: (id: number) => void }) {
  const [open, setOpen] = useState(false)
  const [minStars, setMinStars] = useState(4)
  const [scope, setScope] = useState<'world' | 'league'>('world')
  const [secondary, setSecondary] = useState(false)
  const rows = useMemo(() => open ? suitors(world, p, { minStars, sameLeagueOnly: scope === 'league', includeSecondary: secondary }) : [], [open, world, p, minStars, scope, secondary])
  return <section className="suitors suitors-anchor">
    <button className="disclose" aria-expanded={open} onClick={() => setOpen(o => !o)}>
      <span className="caret" aria-hidden>▸</span>
      <span className="disclose-title">Clubs that could use {p.shortName}</span>
      <span className="disclose-hint">{open ? 'Hide' : 'Where he would be an upgrade'}</span>
    </button>
    <Collapse open={open}>
      <div className="suitors-body">
        <div className="filters">
          <label><span>Club calibre</span><div className="seg">{[5, 4.5, 4, 3].map(s => <button key={s} className={minStars === s ? 'on' : ''} onClick={() => setMinStars(s)}>{s}★+</button>)}</div></label>
          <label><span>Scope</span><div className="seg"><button className={scope === 'world' ? 'on' : ''} onClick={() => setScope('world')}>All leagues</button><button className={scope === 'league' ? 'on' : ''} onClick={() => setScope('league')}>Own league</button></div></label>
          <label className="chk-wrap"><span>Positions</span><label className="chk" title="Also look at clubs needing one of his secondary positions. The club's incumbent is always the player who lists that position as his primary."><input type="checkbox" checked={secondary} onChange={e => setSecondary(e.target.checked)} /> Also his secondary positions</label></label>
        </div>
        {rows.length === 0 ? <p className="dim">No club at this level has a weaker option in {p.positions.join(' / ')}.</p> :
          <Table className="tbl"><thead><tr><th>Club</th><th className="num">OVR</th><th>Stars</th><th>League</th><th>Slot</th><th>Currently</th><th className="num">Upgrade</th></tr></thead><tbody>
            {rows.map(s => <tr key={s.team.id} className="click" onClick={() => openClub(s.team.id)}>
              <td className="name"><span className="with-crest"><Logo team={s.team} size={20} />{s.team.name}</span></td>
              <td className="num"><Rating v={s.team.ovr} /></td><td className="stars-cell"><Stars n={s.team.stars} /></td><td className="dim">{s.team.league}</td>
              <td><Pos p={s.pos} />{s.pos !== p.pos && <span className="tag" title="One of his secondary positions">2nd</span>}</td>
              <td>{s.incumbent ? <span className="incumbent">{s.incumbent.shortName}<small>{s.incumbent.ovr} OVR · {s.incumbent.age}y{s.ageEdge ? ' · older' : ''}{s.coverOnly ? ` · ${s.incumbent.pos} covering` : ''}</small></span> : <span className="dim">nobody</span>}</td>
              <td className="num"><span className="trend up">+{s.gap}</span></td>
            </tr>)}
          </tbody></Table>}
      </div>
    </Collapse>
  </section>
}

function PlayerModal({ p, world, close, openClub, gameId, refresh }: { gameId: string; refresh: number; p: Player; world: World; close: () => void; openClub: (id: number) => void }) {
  const prev = useContext(PrevCtx); const was = prev?.map.get(p.id)
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && close(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [close])
  const gk = p.pos === 'GK'
  const face = gk ? p.gk : p.face
  const groups = ATTR_GROUPS.filter(([n]) => gk ? n !== 'Defending' : n !== 'Goalkeeping')
  return <div className="overlay" onClick={close}><div className="modal" onClick={e => e.stopPropagation()}>
    <button className="x" onClick={close} aria-label="Close">✕</button>
    <div className="top">
      <div className={'card' + (p.ovr >= 85 ? ' gold' : '')}><div className="o">{p.ovr}</div><div className="p">{p.pos}</div><div className="pot">Potential {p.pot}</div></div>
      <div>
        <h1 className={p.known ? '' : 'unk'}><Pencil p={p} /><StarButton p={p} />{p.name}</h1>
        <div className="meta" style={{ color: 'var(--ink-2)' }}>{p.teamId >= 0 ? <a href="#" className="with-crest" onClick={e => { e.preventDefault(); openClub(p.teamId) }}>{world.teamById.get(p.teamId) && <Logo team={world.teamById.get(p.teamId)!} size={18} />}{p.team}</a> : 'Free agent'} · {p.league} · {p.nation}{p.nationalTeam ? ` (${p.nationalTeam} squad)` : ''} · {p.gender ? 'Women' : 'Men'}{p.fullName !== p.name ? ` · full name: ${p.fullName}` : ''}{p.onLoanFrom && ` · loan record: ${p.onLoanFrom}, recorded end ${p.loanEnd}`}</div>
        <div className="facts">
          <div className="standing"><span>Standing</span><b><ClassTag p={p} /> {p.rank ? <span className="dim">#{p.rank} {p.gender ? "women's " : ''}{GROUP_LONG[rankGroupOf(p.pos)].toLowerCase()} in the world{was?.rk != null && was.rk !== p.rank ? <> <span className={'trend ' + (p.rank < was.rk ? 'up' : 'down')}>{p.rank < was.rk ? '▲' : '▼'}{Math.abs(p.rank - was.rk)}</span></> : null} · #{p.rankPos} {POS_LONG[p.pos] ?? p.pos} · #{p.rankLeague} in league</span> : ''}</b></div><div><span>Age</span><b>{p.age} · {p.birth}</b></div><div><span>Positions</span><b>{p.positions.join(', ')}</b></div><div><span>At club since</span><b>{p.joinedLabel} <span className="dim">· {p.tenure}</span></b></div><div><span>Squad role</span><b>{p.squadPos}{p.jersey ? ` · #${p.jersey}` : ''}</b></div>
          <div><span>Estimated value</span><b>{fmtMoney(p.value)} <Delta now={p.value} was={was?.v} money /></b></div>{was && <div><span>Since {prev!.label}</span><b>OVR {was.ovr}→{p.ovr} · POT {was.pot}→{p.pot}{was.rk ? <> · rank #{was.rk}→#{p.rank}</> : null}{was.t !== p.teamId && <> · from {was.team}</>}</b></div>}<div><span>Wage</span><b>{p.wage != null ? fmtMoney(p.wage) + ' / wk' : 'Not in save'}</b></div><div><span>Contract until</span><b>{p.contractUntil || '–'}</b></div>
          {world.version === 27 && <>
            {p.growthProfile > 0 && <div title={GROWTH_PROFILES[p.growthProfile]?.blurb}><span>Growth profile <em className="likely">likely</em></span><b>{GROWTH_PROFILES[p.growthProfile]?.name ?? `Profile ${p.growthProfile}`}</b></div>}
            {p.releaseClause > 0 && <div><span>Release clause</span><b>{fmtMoney(p.releaseClause)}{p.value ? <small className="dim"> · {(p.releaseClause / p.value).toFixed(1)}× value</small> : null}</b></div>}
          </>}
          <div><span>Foot · skill · weak foot</span><b>{p.foot} · {p.skill}★ · {p.weak}★</b></div><div><span>Height · weight</span><b>{p.height} cm · {p.weight} kg</b></div>{world.version !== 27 ? <div><span>League goals</span><b>{p.leagueGoals}{p.injury > 0 ? ' · currently injured' : ''}</b></div> : p.injury > 0 ? <div><span>Fitness</span><b>Currently injured</b></div> : null}
        </div>
      </div>
    </div>

    {p.recentRatings && <RecentRatings r={p.recentRatings} />}
    {p.seasonStats && <SeasonStats p={p} world={world} />}
    <PlayerHonours p={p} world={world} />
    <div className="face">{Object.entries(face).map(([k, v]) => <div key={k}><b>{v}</b><span>{k}</span></div>)}</div>
    <div className="arch">
      <div className="arch-main"><span className="arch-kicker">Archetype · {GROUP_LABEL[p.archetype.group]}</span><b>{p.archetype.roleLabel ?? p.archetype.label}</b>
        <p>{archetypeBlurb(p.archetype.id)}{p.roles[0] && <> Plays as a {p.roles[0].name} for his club.</>}</p>
        {p.roles.length > 0 && <div className="roles"><span className="arch-kicker">Roles the game gives him</span><div className="tags">{p.roles.map(r => <span key={r.name} className={'tag role ' + (r.level === '++' ? 'rpp' : 'rp')} title={`${r.name} at ${r.level === '++' ? 'Role++ — world class in this role' : 'Role+ — accomplished in this role'} (${r.positions.join(', ')})`}>{r.name}<em>{r.level}</em></span>)}</div></div>}
        {p.archetype.tags.length > 0 && <div className="tags" style={{ marginTop: 10 }}>{p.archetype.tags.map(t => <span key={t} className="tag style">{t}</span>)}</div>}</div>
      <div className="arch-scores"><span className="arch-kicker">Profile fit {p.archetype.fit}%</span>{p.archetype.scores.map(sc => <div className="arow" key={sc.id}><div>{sc.name}<div className="bar-bg"><div className="bar-fg" style={{ width: `${sc.score}%`, background: sc.id === p.archetype.id ? 'var(--gold)' : 'var(--green)' }} /></div></div><b>{sc.score}</b></div>)}</div>
    </div>
    <Suitors p={p} world={world} openClub={openClub} />
    <div className="attrs">{groups.map(([name, keys]) => <div key={name}><h3>{name}</h3>{keys.map(k => <div className="arow" key={k}><div>{ATTR_LABEL[k]}<div className="bar-bg"><div className="bar-fg" style={{ width: `${p.attrs[k]}%`, background: p.attrs[k] >= 80 ? 'var(--gold)' : p.attrs[k] >= 65 ? 'var(--green)' : '#8d948f' }} /></div></div><b>{p.attrs[k]}</b></div>)}</div>)}</div>
    <Timeline id={p.id} gameId={gameId} refresh={refresh} />
    {!p.known && <p className="sub" style={{ marginTop: 16 }}>This player's name ID isn't in the bundled name pool. Player ID {p.id}. Click the pencil to set a name; it's remembered in this browser{world.career.club ? '' : ''}.</p>}
  </div></div>
}

/** Every award and trophy in this career, season by season, in the same styled blocks as the awards pages. */
function PlayerHonours({ p, world }: { p: Player; world: World }) {
  const all = useContext(HonoursCtx).get(p.id) ?? []
  if (!all.length) return null
  const bySeason = new Map<string, Honour[]>(); for (const h of all) { const l = bySeason.get(h.season); l ? l.push(h) : bySeason.set(h.season, [h]) }
  const won = all.filter(h => !h.pending), ind = won.filter(h => h.pid != null).length, team = won.length - ind
  return <section className="player-honours"><div className="ph-head"><span className="arch-kicker">Honours in this career</span><span className="dim small">{ind} individual award{ind === 1 ? '' : 's'} · {team} team troph{team === 1 ? 'y' : 'ies'}{all.some(h => h.pending) ? ' · dashed = leading the race now' : ''}</span></div>
    {[...bySeason].map(([season, list]) => <div key={season} className="ph-season"><b className="ph-year">{season}</b><div className="ph-badges">{list.map((h, i) => <AwardBadge key={i} h={h} who={h.pid != null ? undefined : (world.teamById.get(h.team)?.name)} sub={h.pid != null ? <>{h.value}{world.teamById.get(h.team) ? ` · ${world.teamById.get(h.team)!.name}` : ''}</> : undefined} />)}</div></div>)}
  </section>
}

// FC 27: this season's numbers per competition, as the game (and the Live Editor) shows them.
/** A World Cup / Euro row counts for this season only if it's the edition played the summer it ends (see creditTournaments). */
function inThisSeason(world: World, comp: number) {
  const c = world.competitions.get(comp); if (c?.kind !== 'international') return true
  const ed = editionOf(c.name, world.career.asOf.getTime()), start = parseInt(seasonKeyOf(world))
  return ed != null && ed === start + 1
}
/** A World Cup / Euro played this summer, before the new season: it belongs to the season that just ended. */
function inLastSeason(world: World, comp: number) {
  const c = world.competitions.get(comp); if (c?.kind !== 'international') return false
  return editionOf(c.name, world.career.asOf.getTime()) === parseInt(seasonKeyOf(world))
}
function seasonTotals(p: Player, world: World, kinds: string[] = ['league', 'cup', 'continental']) {
  const rows = (p.seasonStats ?? []).filter(s => kinds.includes(world.competitions.get(s.comp)?.kind ?? 'cup') && inThisSeason(world, s.comp))
  const apps = rows.reduce((a, s) => a + s.apps, 0), rated = rows.reduce((a, s) => a + s.rated, 0), rsum = rows.reduce((a, s) => a + s.rsum, 0)
  // Same rule as the game: total rating points over rated matches, truncated to one decimal.
  return { apps, goals: rows.reduce((a, s) => a + s.goals, 0), assists: rows.reduce((a, s) => a + s.assists, 0), cs: rows.reduce((a, s) => a + s.cs, 0), yellows: rows.reduce((a, s) => a + s.yellows, 0), reds: rows.reduce((a, s) => a + s.reds, 0), avg: rated ? Math.floor(rsum / rated) / 10 : null }
}
function SeasonStats({ p, world }: { p: Player; world: World }) {
  const order = { league: 0, continental: 1, cup: 2, international: 3 } as const
  const rows = [...(p.seasonStats ?? [])].sort((a, b) => (order[world.competitions.get(a.comp)?.kind ?? 'cup'] - order[world.competitions.get(b.comp)?.kind ?? 'cup']) || b.apps - a.apps)
  const club = seasonTotals(p, world), all = seasonTotals(p, world, ['league', 'cup', 'continental', 'international'])
  const tone = (x: number | null) => x == null ? '' : x >= 8 ? 'hi' : x >= 7 ? 'ok' : x >= 6 ? 'mid' : 'lo'
  return <div className="season-stats">
    <span className="arch-kicker">This season · {seasonKeyOf(world)}</span>
    <table className="tbl ss"><thead><tr><th>Competition</th><th className="num">Apps</th><th className="num">Goals</th><th className="num">Assists</th><th className="num">CS</th><th className="num" title="Yellow / red cards">Cards</th><th className="num">Avg</th></tr></thead>
      <tbody>{rows.map(s => { const c = world.competitions.get(s.comp), team = world.teamById.get(s.team)
        const earlier = !inThisSeason(world, s.comp)
        return <tr key={s.comp + ':' + s.team} className={earlier ? 'earlier' : ''} title={earlier ? (inLastSeason(world, s.comp) ? 'Played this summer, so it counts for the season that just ended (in Seasons & awards, Cups and the Ballon d\'Or)' : 'Played before this season; kept in the save until the next edition') : undefined}><td>{c?.name ?? `Competition ${s.comp}`}{c?.kind === 'international' && editionOf(c.name, world.career.asOf.getTime()) ? ` ${editionOf(c.name, world.career.asOf.getTime())}` : ''}{team && team.id !== p.teamId ? <small className="sub-nation">{team.name}{earlier ? (inLastSeason(world, s.comp) ? ` · counts for ${parseInt(seasonKeyOf(world)) - 1}/${String(parseInt(seasonKeyOf(world))).slice(2)}, the season that ended that summer` : ' · earlier tournament, not in totals') : ''}</small> : null}</td><td className="num">{s.apps}</td><td className="num"><b>{s.goals}</b></td><td className="num">{s.assists}</td><td className="num">{s.cs}</td><td className="num dim">{s.yellows}{s.reds ? ` / ${s.reds}` : ''}</td><td className="num"><span className={'rr ' + tone(s.avg)}>{s.avg != null ? s.avg.toFixed(2) : '–'}</span></td></tr> })}</tbody>
      {rows.length > 1 && <tfoot>{([['Club total', club], ...(all.apps !== club.apps ? [['All competitions (club + country)', all]] : [])] as [string, typeof club][]).map(([l, x]) => <tr key={l}><td>{l}</td><td className="num">{x.apps}</td><td className="num"><b>{x.goals}</b></td><td className="num">{x.assists}</td><td className="num">{x.cs}</td><td className="num dim">{x.yellows}{x.reds ? ` / ${x.reds}` : ''}</td><td className="num"><span className={'rr ' + tone(x.avg)}>{x.avg != null ? x.avg.toFixed(2) : '–'}</span></td></tr>)}</tfoot>}
    </table></div>
}

function RecentRatings({ r }: { r: number[] }) {
  const avg = r.reduce((a, b) => a + b, 0) / r.length
  const tone = (x: number) => x >= 8 ? 'hi' : x >= 7 ? 'ok' : x >= 6 ? 'mid' : 'lo'
  return <div className="recent"><span className="arch-kicker">Last 10 match ratings · average <b className={'rr ' + tone(avg)}>{avg.toFixed(2)}</b></span>
    <div className="rr-row">{r.map((x, i) => <span key={i} className={'rr ' + tone(x)} style={{ ['--h' as string]: `${Math.max(8, (x - 4) / 6 * 100)}%` }}><i />{x.toFixed(1)}</span>)}</div></div>
}

function HistoryPosition({season,team,league,recorded,currentSeason,history,game,onSave}: {season:number;team:number;league:number;recorded:number;currentSeason:number;history:HistoryFinish[];game:Game|null;onSave:(key:string,position:number|null)=>Promise<void>}) {
  const key=historyKey(season,team,league), manual=game?.historyPositions?.[key], recovered=recorded>0?null:recoverFinish(history,season,team,league)
  const [editing,setEditing]=useState(false), [value,setValue]=useState(''), [busy,setBusy]=useState(false),[error,setError]=useState('')
  const position=manual??(recorded>0?recorded:recovered)
  async function save(position:number|null){setBusy(true);setError('');try{await onSave(key,position);setEditing(false)}catch(e){setError(String(e))}finally{setBusy(false)}}
  return <div className="history-position"><b>{position??(season>=currentSeason?'In progress':'Not recorded')}</b>{manual!=null?<small>User-entered</small>:recovered!=null&&recorded<=0?<small>Recorded in another save</small>:null}
  {game && (editing?<div><input aria-label={`Finish for season ${season} club ${team}`} type="number" min="1" max="100" value={value} onChange={e=>setValue(e.target.value)} /><button className="btn" disabled={busy||!value} onClick={()=>save(Number(value))}>Save finish</button><button className="btn" disabled={busy} onClick={()=>setEditing(false)}>Cancel</button>{manual!=null&&<button className="btn" disabled={busy} onClick={()=>save(null)}>Use recorded result</button>}</div>:<button className="btn" onClick={()=>{setValue(position==null?'':String(position));setEditing(true)}}>{position==null?'Set known finish':'Edit finish'}</button>)}{error&&<small role="alert">{error}</small>}</div>
}
