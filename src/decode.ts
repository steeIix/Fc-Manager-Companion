// One path from a save file to a World, shared by the worker and the main-thread fallback.
import { parseSave, unpackSave, type Meta } from './parser'
import { buildWorld, type Names, type ValueModel, type World } from './model'
import { normalizeFc27, readRecentRatings, readCareerDate } from './fc27'
import { readSeasonStats, nameCompetitions, readLeagueTables, readFinals } from './fc27stats'
import { readCompObjects, compInfo, readCups, finalsOf, describeComp, nationName, readLeagueLive, readStructureTables, type Cup } from './fc27comps'

export interface Assets { meta: Meta; names: Names; nations: Record<string, string>; vm: ValueModel }
export async function decodeSave(buf: ArrayBuffer, a: Assets, overrides: Record<string, string>, names27: () => Promise<Record<string, string>>, stage: (s: string) => void = () => {}): Promise<World> {
  const u = unpackSave(buf)
  if (u.version === 27) stage('Decoding FC 27 databases…')
  const tables = parseSave(u.data, a.meta)
  if (!tables.players?.length) throw new Error('No player table was found in this save.')
  if (u.version === 27) {
    normalizeFc27(tables)
    const ids = new Set(tables.players.map(r => r.playerid as number))
    const [n27] = await Promise.all([names27().catch(() => ({}))])
    stage('Building players and clubs…')
    // Season stats and league tables live in the competitions section; a failure there must not stop the save opening.
    let seasonStats, competitions, standings, finals, cups: Cup[] | undefined, leagueLive: Map<number, number> | undefined, structTables: ReturnType<typeof readStructureTables> | undefined
    const today = readCareerDate(u) ?? undefined
    try {
      const teamIds = new Set(tables.teams.map(r => r.teamid as number)), valid = (id: number) => teamIds.has(id)
      // The competition structure (stages, groups, ties) names cups properly and gives finals directly.
      let info: ReturnType<typeof compInfo> | undefined
      try {
        const objs = readCompObjects(u); info = compInfo(objs); cups = readCups(u, objs, valid)
        const leagueOf = new Map<number, number>(); for (const l of tables.leagueteamlinks ?? []) leagueOf.set(l.teamid as number, l.leagueid as number)
        leagueLive = readLeagueLive(u, objs, valid, leagueOf)
        const size = new Map<number, number>(); for (const l of tables.leagueteamlinks ?? []) size.set(l.leagueid as number, (size.get(l.leagueid as number) ?? 0) + 1)
        structTables = readStructureTables(u, objs, valid, leagueOf, size)
      } catch { cups = undefined }
      seasonStats = readSeasonStats(u); competitions = nameCompetitions(seasonStats, tables, info); standings = readLeagueTables(u, tables)
      // The structure's tables are the reliable source; the older row-run reader fills in any league it doesn't have.
      if (structTables?.out.size) { const leagueOf = new Map((tables.leagueteamlinks ?? []).map(l => [l.teamid as number, l.leagueid as number]))
        for (const [team, st] of standings) if (structTables.leagues.has(leagueOf.get(team) ?? -1)) standings.delete(team)
        for (const [team, st] of structTables.out) standings.set(team, st) }
      if (info) for (const c of cups ?? []) if (!competitions.has(c.comp)) { const ci = info.get(c.comp); if (ci) { const [name, kind] = describeComp(ci); competitions.set(c.comp, { id: c.comp, name, kind, nation: nationName(ci.nation) || undefined, teams: new Set(c.stages.flatMap(s => s.groups.flatMap(g => g.rows.map(r => r.team)))).size }) } }
      finals = cups?.length ? finalsOf(cups) : readFinals(u, seasonStats, competitions, valid, today ? new Date(Date.UTC(Math.floor(today / 10000), Math.floor(today / 100) % 100 - 1, today % 100)) : undefined)
    } catch { /* older or unexpected layout */ }
    return buildWorld(tables, a.names, a.nations, a.vm, overrides, { version: 27, title: u.title, names27: n27, recentRatings: readRecentRatings(u, ids), today, seasonStats, competitions, standings, finals, cups, leagueLive })
  }
  stage('Building players and clubs…')
  return buildWorld(tables, a.names, a.nations, a.vm, overrides, { version: 26, title: u.title })
}
