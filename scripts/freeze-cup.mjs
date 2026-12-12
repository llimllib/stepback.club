// Freeze the data for the note on the 2026 NBA Cup's all-tournament team
// (src/notes/2026-12-12-cup.md), after the final on 2026-12-11. Reads ESPN's
// player_box for the Cup's 67 games (60 group games, 6 knockout games and
// the final) once and writes src/notes/2026-12-12-cup.json, then prints the
// note's table as HTML to paste into it.
//
//   NODE_USE_ENV_PROXY=1 node scripts/freeze-cup.mjs   # in the sandbox
//   node scripts/freeze-cup.mjs
//   node scripts/freeze-cup.mjs --table   # the table from the JSON
//
// The Cup's games are the schedule's with subtype `in-season` (group) or
// `in-season-knockout`. Per 100 is ESPN's: offense per 100 of the team's
// offensive possessions on the court, plus defense per 100 defensive ones
import fs from "node:fs"
import { asyncBufferFromUrl, cachedAsyncBuffer, parquetRead } from "hyparquet"
import { compressors } from "hyparquet-compressors"
import { logoUrl, teamName } from "../src/kit/teams.ts"

const OUT = "src/notes/2026-12-12-cup.json"
const SEASON = 2027
// the players kept: enough minutes for the totals chart, and everyone with
// votes
const MIN_MINUTES = 60
// rows in the table, before the vote-getters outside them
const TOP = 35

// The NBA's all-tournament voting, 2026-12-12: the first six made the team
const VOTES = [
  ["Cooper Flagg", 20],
  ["Jayson Tatum", 20],
  ["Victor Wembanyama", 20],
  ["Giannis Antetokounmpo", 8],
  ["Deni Avdija", 6],
  ["Stephon Castle", 6],
  ["Luka Dončić", 5],
  ["Jalen Johnson", 5],
  ["Scottie Barnes", 3],
  ["Paul George", 3],
  ["Cam Spencer", 2],
  ["Shai Gilgeous-Alexander", 1],
  ["Derrick White", 1],
]
const TEAM_SIZE = 6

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

const r1 = v => +v.toFixed(1)
const r2 = v => +v.toFixed(2)

async function freeze() {
  const [sched, box, people, teamRows] = await Promise.all([
    read("stats", "schedule", SEASON, [
      "game_id",
      "game_date",
      "subtype",
      "sub_label",
      "home_team_id",
      "away_team_id",
    ]),
    read("espn", "player_box", SEASON, [
      "game_id",
      "player_id",
      "team_id",
      "played",
      "seconds_played",
      "o_net_pts",
      "d_net_pts",
      "o_team_poss",
      "d_team_poss",
    ]),
    read("stats", "player_seasons", SEASON, ["player_id", "name"]),
    read("stats", "team_seasons", SEASON, ["team_id", "nba_abbrev"]),
  ])
  const cup = new Map(
    sched
      .filter(g => g.subtype?.startsWith("in-season"))
      .map(g => [g.game_id, g]),
  )
  const names = new Map(people.map(p => [p.player_id, p.name]))
  const abbrevs = new Map(teamRows.map(t => [t.team_id, t.nba_abbrev]))
  const votes = new Map(VOTES)

  const byPlayer = new Map()
  const seen = new Set()
  for (const b of box) {
    if (!cup.has(b.game_id)) continue
    seen.add(b.game_id)
    if (!b.played || b.o_net_pts == null || b.d_net_pts == null) continue
    let p = byPlayer.get(b.player_id)
    if (!p) {
      const name = names.get(b.player_id) ?? b.player_id
      p = {
        id: b.player_id,
        name,
        team: "",
        votes: votes.get(name) ?? 0,
        g: 0,
        sec: 0,
        o: 0,
        d: 0,
        oPoss: 0,
        dPoss: 0,
        last: "",
      }
      byPlayer.set(b.player_id, p)
    }
    // the team he played his last Cup game for
    const date = cup.get(b.game_id).game_date.toISOString().slice(0, 10)
    if (date >= p.last) {
      p.last = date
      p.team = abbrevs.get(b.team_id) ?? ""
    }
    p.g += 1
    p.sec += b.seconds_played ?? 0
    p.o += b.o_net_pts
    p.d += b.d_net_pts
    p.oPoss += b.o_team_poss ?? 0
    p.dPoss += b.d_team_poss ?? 0
  }
  if (seen.size !== cup.size)
    throw new Error(`${cup.size} Cup games, ${seen.size} in player_box`)
  for (const name of votes.keys())
    if (![...byPlayer.values()].some(p => p.name === name))
      throw new Error(`no Cup games for ${name}`)

  const all = [...byPlayer.values()].map(p => ({
    id: p.id,
    name: p.name,
    team: p.team,
    votes: p.votes,
    g: p.g,
    min: r1(p.sec / 60),
    o: r2(p.o),
    d: r2(p.d),
    t: r2(p.o + p.d),
    o100: r2((p.o / p.oPoss) * 100),
    d100: r2((p.d / p.dPoss) * 100),
  }))
  // ranks among every player who played in the Cup
  all.sort((a, b) => b.t - a.t)
  all.forEach((p, i) => (p.rank = i + 1))

  // each team's Cup record
  const teamGames = new Map()
  for (const g of cup.values())
    for (const id of [g.home_team_id, g.away_team_id]) {
      const t = abbrevs.get(id)
      teamGames.set(t, (teamGames.get(t) ?? 0) + 1)
    }

  const data = {
    frozen: new Date().toISOString().slice(0, 10),
    games: cup.size,
    players: all.length,
    minMinutes: MIN_MINUTES,
    teamSize: TEAM_SIZE,
    // the teams that played more than the four group games
    knockout: Object.fromEntries(
      [...teamGames].filter(([, n]) => n > 4).sort((a, b) => b[1] - a[1]),
    ),
    rows: all.filter(p => p.min >= MIN_MINUTES || p.votes > 0),
  }
  fs.writeFileSync(OUT, JSON.stringify(data) + "\n")
  console.error(
    `${data.games} games, ${data.players} players, ${data.rows.length} kept: ${OUT}, ${fs.statSync(OUT).size} bytes`,
  )
}

if (!process.argv.includes("--table")) await freeze()
const data = JSON.parse(fs.readFileSync(OUT, "utf8"))

// The note's table, as HTML: Markdown can't draw the bars. Each row's
// offense and defense are two thin bars from one zero at one scale, as in
// the split note's tables. The styles are table.ranked and .track in
// global.css
const rows = data.rows.slice(0, TOP)
for (const p of data.rows.slice(TOP)) if (p.votes) rows.push(p)
const lo = Math.min(0, ...rows.flatMap(p => [p.o, p.d]))
const hi = Math.max(0, ...rows.flatMap(p => [p.o, p.d]))
const pct = v => +(((v - lo) / (hi - lo)) * 100).toFixed(2)

const sign = v => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1)
const tone = v => (v > 0 ? "pos" : v < 0 ? "neg" : "")
const esc = s =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
const fill = v => {
  const [a, b] = [pct(Math.min(0, v)), pct(Math.max(0, v))]
  return `<span class="fill ${tone(v)}" style="left:${a}%;width:${+(b - a).toFixed(2)}%"></span>`
}
const onTeam = p => VOTES.findIndex(([n]) => n === p.name) < data.teamSize

const head =
  '<thead><tr><th></th><th>Player</th><th>Votes</th><th>Off</th><th>Def</th><th class="bars" aria-hidden="true"><span>Off</span><span>Def</span></th><th>Total</th><th>Per 100</th></tr></thead>'
const body = rows.map((p, i) => {
  const team = teamName(p.team)
  // the first vote-getter from outside the top rows gets a rule over it
  const below = i === TOP
  const cls = [onTeam(p) && p.votes ? "made" : "", below ? "below" : ""]
    .filter(Boolean)
    .join(" ")
  return [
    `<tr${cls ? ` class="${cls}"` : ""}>`,
    `<td class="rank">${p.rank}</td>`,
    `<td class="who"><img src="${logoUrl(p.team)}" alt="${esc(team)}" width="20" height="20" loading="lazy"><span>${esc(p.name)}<small>${p.g} games · ${Math.round(p.min)} min</small></span></td>`,
    `<td>${p.votes || ""}</td>`,
    `<td class="${tone(p.o)}">${sign(p.o)}</td>`,
    `<td class="${tone(p.d)}">${sign(p.d)}</td>`,
    `<td class="bars" aria-hidden="true"><span class="track pair" style="--zero:${pct(0)}%">${fill(p.o)}${fill(p.d)}</span></td>`,
    `<td class="sorted">${sign(p.t)}</td>`,
    `<td class="context">${sign(p.o100 + p.d100)}</td>`,
    "</tr>",
  ].join("")
})
console.log(
  `<table class="ranked">${head}<tbody>\n${body.join("\n")}\n</tbody></table>`,
)
