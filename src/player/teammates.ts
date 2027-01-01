// Every teammate a player shared the floor with in a season, most
// possessions together first, and his team's net rating with both on, with only him, and with only
// the teammate: RAPM splits credit within a group that plays together, so
// a reader should see who the group is. From yarapm's lineup `segments`
// (one season is about 800KB of the columns read), counted over the same
// games as `onoff`: a team's regular-season games while he was on it.
// No DOM here; render.ts draws it. Design:
// https://github.com/llimllib/stepback.club/issues/46
import { read } from "../kit/data"
import { retry } from "./load"

// points and possessions, his team's (us) and its opponents' (them)
interface Tally {
  usPts: number
  usPoss: number
  themPts: number
  themPoss: number
}
const tally = (): Tally => ({ usPts: 0, usPoss: 0, themPts: 0, themPoss: 0 })
const net = (t: Tally) =>
  t.usPoss && t.themPoss
    ? (100 * t.usPts) / t.usPoss - (100 * t.themPts) / t.themPoss
    : NaN
const minus = (a: Tally, b: Tally): Tally => ({
  usPts: a.usPts - b.usPts,
  usPoss: a.usPoss - b.usPoss,
  themPts: a.themPts - b.themPts,
  themPoss: a.themPoss - b.themPoss,
})

export interface Mate {
  id: string
  // his team's possessions with both on the floor, and their share of his
  poss: number
  share: number
  // net per 100: both on, only him, only the teammate
  both: number
  himOnly: number
  mateOnly: number
}

export interface TeamMates {
  teamId: string
  mates: Mate[]
}

const cols = [
  "game_date",
  "game_type",
  "off_team_id",
  "def_team_id",
  "off_player_ids",
  "def_player_ids",
  "poss",
  "pts",
]

export async function teammates(
  id: string,
  season: number,
): Promise<TeamMates[]> {
  const rows = (
    await retry(() => read("yarapm", "segments", season, cols))
  ).filter(r => r.game_type === "regular_season" || r.game_type === "cup_final")
  return count(id, rows)
}

type Seg = Record<string, any>
const day = (d: unknown) => +new Date(d as string | Date)

// Exported for testing. The teams he played for, in order, each with the
// days its games count from and to: his first team's from the season's
// start, a later one's from his first game for it, each until his first
// game for the next (as `onoff` counts them)
export function count(id: string, rows: Seg[]): TeamMates[] {
  const first = new Map<string, number>()
  for (const r of rows) {
    const team = (r.off_player_ids as string[]).includes(id)
      ? r.off_team_id
      : (r.def_player_ids as string[]).includes(id)
        ? r.def_team_id
        : undefined
    if (team === undefined) continue
    const d = day(r.game_date)
    if (!first.has(team) || d < first.get(team)!) first.set(team, d)
  }
  const teams = [...first].sort((a, b) => a[1] - b[1])
  return teams.map(([teamId], i) => {
    const from = i === 0 ? -Infinity : teams[i][1]
    const to = teams[i + 1]?.[1] ?? Infinity
    return { teamId, mates: mates(id, teamId, rows, from, to) }
  })
}

function mates(
  id: string,
  team: string,
  rows: Seg[],
  from: number,
  to: number,
): Mate[] {
  const him = tally()
  // with him on, and with him off, each teammate's possessions on
  const withHim = new Map<string, Tally>()
  const without = new Map<string, Tally>()
  const add = (m: Map<string, Tally>, p: string) => {
    let t = m.get(p)
    if (!t) m.set(p, (t = tally()))
    return t
  }
  for (const r of rows) {
    const us = r.off_team_id === team
    if (!us && r.def_team_id !== team) continue
    const d = day(r.game_date)
    if (d < from || d >= to) continue
    const lineup = (us ? r.off_player_ids : r.def_player_ids) as string[]
    const on = lineup.includes(id)
    const [pts, poss] = [Number(r.pts) || 0, Number(r.poss) || 0]
    const bump = (t: Tally) => {
      if (us) {
        t.usPts += pts
        t.usPoss += poss
      } else {
        t.themPts += pts
        t.themPoss += poss
      }
    }
    if (on) bump(him)
    for (const p of lineup) if (p !== id) bump(add(on ? withHim : without, p))
  }
  return [...withHim]
    .map(([p, both]) => ({
      id: p,
      poss: both.usPoss,
      share: him.usPoss ? both.usPoss / him.usPoss : NaN,
      both: net(both),
      himOnly: net(minus(him, both)),
      mateOnly: net(without.get(p) ?? tally()),
    }))
    .filter(m => m.poss > 0)
    .sort((a, b) => b.poss - a.poss)
}
