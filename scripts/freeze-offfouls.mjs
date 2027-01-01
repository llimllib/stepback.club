// Freeze the data for the note on offensive fouls drawn and committed
// (src/notes/2027-01-01-offensive-fouls.md): every team's offensive fouls
// (`Offensive` and `Offensive Charge` fouls in the play-by-play) in this
// season's regular season, committed per 100 of its possessions and drawn,
// its opponents' committed, per 100 of theirs. Writes
// src/notes/2027-01-01-offensive-fouls.json
//
//   NODE_USE_ENV_PROXY=1 node scripts/freeze-offfouls.mjs   # in the sandbox
//
// Who drew a foul isn't in the play-by-play, so this is teams only
import fs from "node:fs"
import { asyncBufferFromUrl, cachedAsyncBuffer, parquetRead } from "hyparquet"
import { compressors } from "hyparquet-compressors"

const OUT = "src/notes/2027-01-01-offensive-fouls.json"
const SEASON = 2027

const url = (source, dataset, season) =>
  `https://basketball-data.billmill.org/nba/${source}/${dataset}/season=${season}/data.parquet`

async function read(source, dataset, season, columns) {
  const file = cachedAsyncBuffer(
    await asyncBufferFromUrl({ url: url(source, dataset, season) }),
  )
  return new Promise((resolve, reject) =>
    parquetRead({
      file,
      columns,
      compressors,
      rowFormat: "object",
      onComplete: resolve,
    }).catch(reject),
  )
}

const round = (v, d = 2) => +v.toFixed(d)

const [events, logs, games, teamRows] = await Promise.all([
  read("stats", "game_events", SEASON, [
    "game_id",
    "team_id",
    "action_type",
    "sub_type",
  ]),
  read("stats", "team_game_logs", SEASON, [
    "game_id",
    "team_id",
    "opp_team_id",
    "game_date",
    "poss",
  ]),
  read("stats", "games", SEASON, ["game_id", "game_type"]),
  read("stats", "team_seasons", SEASON, ["team_id", "nba_abbrev", "full_name"]),
])

const regular = new Set(
  games.filter(g => g.game_type === "regular_season").map(g => g.game_id),
)
const fouls = events.filter(
  e =>
    regular.has(e.game_id) &&
    e.action_type === "Foul" &&
    (e.sub_type === "Offensive" || e.sub_type === "Offensive Charge"),
)
// [game, team] → [offensive fouls, of them charges]
const byGameTeam = new Map()
for (const f of fouls) {
  const k = `${f.game_id}:${f.team_id}`
  const c = byGameTeam.get(k) ?? [0, 0]
  c[0]++
  if (f.sub_type === "Offensive Charge") c[1]++
  byGameTeam.set(k, c)
}

const names = new Map(teamRows.map(t => [t.team_id, t]))
const games2 = logs.filter(g => regular.has(g.game_id))
const latest = games2
  .map(g => g.game_date.toISOString().slice(0, 10))
  .sort()
  .at(-1)
const teams = new Map()
for (const g of games2) {
  const t = teams.get(g.team_id) ?? {
    games: 0,
    poss: 0,
    oppPoss: 0,
    committed: 0,
    charges: 0,
    drawn: 0,
    drawnCharges: 0,
  }
  const opp = games2.find(
    o => o.game_id === g.game_id && o.team_id === g.opp_team_id,
  )
  const [c, cc] = byGameTeam.get(`${g.game_id}:${g.team_id}`) ?? [0, 0]
  const [d, dc] = byGameTeam.get(`${g.game_id}:${g.opp_team_id}`) ?? [0, 0]
  t.games++
  t.poss += g.poss
  t.oppPoss += opp?.poss ?? g.poss
  t.committed += c
  t.charges += cc
  t.drawn += d
  t.drawnCharges += dc
  teams.set(g.team_id, t)
}

const rows = [...teams].map(([id, t]) => ({
  abbrev: names.get(id).nba_abbrev,
  name: names.get(id).full_name,
  games: t.games,
  committed: t.committed,
  charges: t.charges,
  drawn: t.drawn,
  drawnCharges: t.drawnCharges,
  committed100: round((100 * t.committed) / t.poss),
  drawn100: round((100 * t.drawn) / t.oppPoss),
}))
const all = [...teams.values()]
const tot = k => all.reduce((s, t) => s + t[k], 0)
const league = round((100 * tot("committed")) / tot("poss"))

const data = {
  frozen: new Date().toLocaleDateString("en-CA", {
    timeZone: "America/New_York",
  }),
  through: latest,
  season: SEASON,
  league,
  teams: rows.sort((a, b) => b.drawn100 - a.drawn100),
}
fs.writeFileSync(OUT, JSON.stringify(data) + "\n")
console.error(`${rows.length} teams, ${fouls.length} fouls, through ${latest}`)
for (const r of data.teams)
  console.error(
    `${r.abbrev} drawn ${r.drawn100} (${r.drawn}, ${r.drawnCharges} charges)  committed ${r.committed100} (${r.committed}, ${r.charges})  ${r.games}g`,
  )
console.error(`league ${league} per 100`)
