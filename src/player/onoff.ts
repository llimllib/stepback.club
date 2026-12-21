// A player's on/off: his team with him on the floor and off it, a season
// and team to a row, from yarapm's `onoff` (built from its lineup
// segments; see DATA.md in llimllib/yarapm). No DOM here; render.ts draws
// it. Design: https://github.com/llimllib/stepback.club/issues/45
import { metadata, readWhere, type DatasetInfo } from "../kit/data"
import { retry } from "./load"

// one side's offense over some possessions. `dreb` is the other side's
// defensive rebounds of its misses, so oreb / (oreb + dreb) is its
// offensive rebound rate
export interface Side {
  poss: number
  pts: number
  fg2a: number
  fg2m: number
  fg3a: number
  fg3m: number
  fta: number
  ftm: number
  tov: number
  oreb: number
  dreb: number
}
const stats = [
  "poss",
  "pts",
  "fg2a",
  "fg2m",
  "fg3a",
  "fg3m",
  "fta",
  "ftm",
  "tov",
  "oreb",
  "dreb",
] as const

// his team (`us`) and its opponents (`them`) over the same possessions
export interface Split {
  us: Side
  them: Side
}

export interface OnOff {
  season: number
  teamId: string
  // the team's games counted while he was on it, and the ones he played
  games: number
  onGames: number
  onMin: number
  on: Split
  off: Split
}

// The seasons `onoff` has
export async function onoffSeasons() {
  const m = (await metadata("yarapm")).onoff as DatasetInfo | undefined
  if (!m) throw new Error("yarapm has no onoff")
  return { first: m.first_season, last: m.last_season }
}

const prefixes = ["on_", "on_opp_", "off_", "off_opp_"]
const cols = [
  "player_id",
  "team_id",
  "game_type",
  "games",
  "on_games",
  "on_min",
  ...prefixes.flatMap(p => stats.map(s => p + s)),
]

const side = (r: Record<string, any>, p: string) =>
  Object.fromEntries(
    stats.map(s => [s, Number(r[p + s]) || 0]),
  ) as unknown as Side

// His regular-season on/off in the seasons given, oldest first. Each
// season's file is one small row group (about 100KB), read whole; a read
// that fails twice fails them all, rather than leaving a season out
export async function onoffCareer(
  id: string,
  seasons: number[],
): Promise<OnOff[]> {
  const per = await Promise.all(
    seasons.map(s =>
      retry(() =>
        readWhere("yarapm", "onoff", s, cols, { player_id: { $eq: id } }),
      ),
    ),
  )
  return per.flatMap((rows, i) =>
    rows
      .filter(r => r.game_type === "regular_season")
      .map(r => ({
        season: seasons[i],
        teamId: r.team_id as string,
        games: Number(r.games) || 0,
        onGames: Number(r.on_games) || 0,
        onMin: Number(r.on_min) || 0,
        on: { us: side(r, "on_"), them: side(r, "on_opp_") },
        off: { us: side(r, "off_"), them: side(r, "off_opp_") },
      })),
  )
}

// --- the numbers drawn from it

const div = (a: number, b: number) => (b ? a / b : NaN)

// points per 100 possessions
export const rating = (s: Side) => div(100 * s.pts, s.poss)
export const net = (x: Split) => rating(x.us) - rating(x.them)

export interface Swings {
  on: number
  off: number
  // net on − net off, and its two halves: offense on − off, and defense
  // signed so positive is good, points allowed off − on
  swing: number
  offense: number
  defense: number
}

export function swings(r: OnOff): Swings {
  const offense = rating(r.on.us) - rating(r.off.us)
  const defense = rating(r.off.them) - rating(r.on.them)
  return {
    on: net(r.on),
    off: net(r.off),
    swing: net(r.on) - net(r.off),
    offense,
    defense,
  }
}

export type FactorKey =
  | "rating"
  | "efg"
  | "fg3"
  | "fg2"
  | "tov"
  | "oreb"
  | "ftr"

export const factorKeys: {
  key: FactorKey
  label: string
  title: string
  // a higher value is better for the offense
  higher: boolean
  // a percentage, printed ×100
  pct?: boolean
  // a rate printed .198, as the matchup's four factors do
  rate?: boolean
}[] = [
  {
    key: "rating",
    label: "Rating",
    title: "Points per 100 possessions",
    higher: true,
  },
  {
    key: "efg",
    label: "eFG%",
    title: "Effective field goal percentage: threes count 1.5 field goals",
    higher: true,
    pct: true,
  },
  {
    key: "fg3",
    label: "3P%",
    title:
      "Three-point percentage. A player has little say over his opponents', so a big gap here is often luck",
    higher: true,
    pct: true,
  },
  {
    key: "fg2",
    label: "2P%",
    title: "Two-point percentage",
    higher: true,
    pct: true,
  },
  {
    key: "tov",
    label: "Turnovers",
    title: "Turnovers per 100 possessions",
    higher: false,
  },
  {
    key: "oreb",
    label: "Off. reb.",
    title: "Offensive rebound percentage: the share of its misses it gets back",
    higher: true,
    pct: true,
  },
  {
    key: "ftr",
    label: "FT rate",
    title: "Free throws made per field goal attempt",
    higher: true,
    rate: true,
  },
]

export function factors(s: Side): Record<FactorKey, number> {
  const fga = s.fg2a + s.fg3a
  return {
    rating: rating(s),
    efg: div(s.fg2m + 1.5 * s.fg3m, fga),
    fg3: div(s.fg3m, s.fg3a),
    fg2: div(s.fg2m, s.fg2a),
    tov: div(100 * s.tov, s.poss),
    oreb: div(s.oreb, s.oreb + s.dreb),
    ftr: div(s.ftm, fga),
  }
}

// What his opponents' three-point shooting is worth to his defensive
// swing: the gap in their 3P% with him off and on, at the rate they shot
// threes with him on, in points per 100 possessions. Positive helps him
export function threeLuck(r: OnOff) {
  const on = div(r.on.them.fg3m, r.on.them.fg3a)
  const off = div(r.off.them.fg3m, r.off.them.fg3a)
  const per100 = div(100 * r.on.them.fg3a, r.on.them.poss)
  return { on, off, per100, worth: (off - on) * per100 * 3 }
}

// the luck is worth saying when it's on the swing's side and at least a
// third of it
export function luckMatters(r: OnOff) {
  const d = swings(r).defense
  const { worth } = threeLuck(r)
  return (
    Number.isFinite(worth) &&
    Number.isFinite(d) &&
    Math.sign(worth) === Math.sign(d) &&
    Math.abs(worth) >= Math.abs(d) / 3 &&
    Math.abs(worth) >= 1
  )
}

// on/off under this many possessions on is drawn faintly: about ±10 per
// 100 either way
export const THIN_POSS = 500

// Rows added up: a traded player's teams in a season (as Basketball-
// Reference's TOT row does), or a career. "Off" is then each team's
// possessions without him, together
export function pool(rows: OnOff[]): OnOff | undefined {
  if (!rows.length) return undefined
  const sum = (f: (r: OnOff) => Side) =>
    Object.fromEntries(
      stats.map(s => [s, rows.reduce((t, r) => t + f(r)[s], 0)]),
    ) as unknown as Side
  return {
    season: rows[0].season,
    teamId: rows.length > 1 ? "" : rows[0].teamId,
    games: rows.reduce((t, r) => t + r.games, 0),
    onGames: rows.reduce((t, r) => t + r.onGames, 0),
    onMin: rows.reduce((t, r) => t + r.onMin, 0),
    on: { us: sum(r => r.on.us), them: sum(r => r.on.them) },
    off: { us: sum(r => r.off.us), them: sum(r => r.off.them) },
  }
}
