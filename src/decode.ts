// One path from a save file to a World, shared by the worker and the main-thread fallback.
import { parseSave, unpackSave, type Meta } from './parser'
import { buildWorld, type Names, type ValueModel, type World } from './model'
import { normalizeFc27, readRecentRatings, readCareerDate } from './fc27'
import { readSeasonStats, nameCompetitions, readLeagueTables, readFinals } from './fc27stats'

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
    let seasonStats, competitions, standings, finals
    const today = readCareerDate(u) ?? undefined
    try {
      seasonStats = readSeasonStats(u); competitions = nameCompetitions(seasonStats, tables); standings = readLeagueTables(u, tables)
      const teamIds = new Set(tables.teams.map(r => r.teamid as number)); finals = readFinals(u, seasonStats, competitions, id => teamIds.has(id), today ? new Date(Date.UTC(Math.floor(today / 10000), Math.floor(today / 100) % 100 - 1, today % 100)) : undefined)
    } catch { /* older or unexpected layout */ }
    return buildWorld(tables, a.names, a.nations, a.vm, overrides, { version: 27, title: u.title, names27: n27, recentRatings: readRecentRatings(u, ids), today, seasonStats, competitions, standings, finals })
  }
  stage('Building players and clubs…')
  return buildWorld(tables, a.names, a.nations, a.vm, overrides, { version: 26, title: u.title })
}
