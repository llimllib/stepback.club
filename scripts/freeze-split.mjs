// Freeze the data for the note on games split between offense and defense
// (src/notes/2026-12-09-split.md), after Paul George's game at Atlanta on
// 2026-12-08: -6.5 net points on offense, +2.4 on defense. Reads every
// player-game in ESPN's player_box once and writes
// src/notes/2026-12-09-split.json, then prints the note's two tables, of
// this season's games, as HTML to paste into it.
//
//   NODE_USE_ENV_PROXY=1 node scripts/freeze-split.mjs   # in the sandbox
//   node scripts/freeze-split.mjs
//   node scripts/freeze-split.mjs --tables   # the tables from the JSON
//
// A game's spread is the distance between its two sides, d - o for a game
// that was bad on offense and good on defense, o - d for the opposite. Only
// games with the two sides of opposite signs count
import fs from "node:fs"
import { asyncBufferFromUrl, cachedAsyncBuffer, parquetRead } from "hyparquet"
import { compressors } from "hyparquet-compressors"
import { logoUrl, teams } from "../src/kit/teams.ts"

const OUT = "src/notes/2026-12-09-split.json"
const STAR = { game: "0022601229", player: "202331" }
const NOW = 2027
const seasons = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, NOW]
// rows in each of the note's tables, and dots on each side of the chart
const TOP = 15
const DOTS = 10
// the cloud's bins, in net points
const BIN = 0.5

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

const isStar = g => g.game_id === STAR.game && g.player_id === STAR.player

async function freeze() {
  const games = []
  for (const season of seasons) {
    console.error(`season ${season}`)
    const [box, people, teamRows, sched] = await Promise.all([
      read("espn", "player_box", season, [
        "game_id",
        "player_id",
        "team_id",
        "played",
        "seconds_played",
        "pts",
        "o_net_pts",
        "d_net_pts",
      ]),
      read("stats", "player_seasons", season, ["player_id", "name"]),
      read("stats", "team_seasons", season, ["team_id", "nba_abbrev"]),
      read("stats", "games", season, [
        "game_id",
        "game_date",
        "home_team_id",
        "away_team_id",
      ]),
    ])
    const names = new Map(people.map(p => [p.player_id, p.name]))
    const abbrevs = new Map(teamRows.map(t => [t.team_id, t.nba_abbrev]))
    const byGame = new Map(sched.map(g => [g.game_id, g]))
    for (const b of box) {
      if (!b.played || b.o_net_pts == null || b.d_net_pts == null) continue
      const g = byGame.get(b.game_id)
      const opp =
        b.team_id === g?.home_team_id ? g?.away_team_id : g?.home_team_id
      games.push({
        season,
        game_id: b.game_id,
        player_id: b.player_id,
        name: names.get(b.player_id) ?? b.player_id,
        date: g?.game_date.toISOString().slice(0, 10),
        team: abbrevs.get(b.team_id) ?? "",
        opp: abbrevs.get(opp) ?? "",
        home: b.team_id === g?.home_team_id,
        min: Math.round((b.seconds_played ?? 0) / 60),
        pts: b.pts,
        o: +b.o_net_pts.toFixed(2),
        d: +b.d_net_pts.toFixed(2),
      })
    }
  }

  // one side's games, offense and defense of opposite signs, widest first:
  // this season's, each with its rank this season and since 2018-19, the
  // star's among them wherever it falls
  function side(keep, spread) {
    const all = games
      .filter(keep)
      .map(g => ({ ...g, spread: +spread(g).toFixed(2) }))
      .sort((a, b) => b.spread - a.spread)
    const now = all.filter(g => g.season === NOW)
    const ranked = now.map((g, i) => ({
      rank: i + 1,
      // 1 + how many games since 2018-19 were wider
      allRank: 1 + all.filter(h => h.spread > g.spread).length,
      ...g,
    }))
    return {
      games: all.length,
      now: now.length,
      top: ranked.slice(0, Math.max(TOP, DOTS)),
      star: ranked.find(isStar) ?? null,
      // the widest game before this season
      record: all.find(g => g.season !== NOW),
    }
  }

  // past seasons' games, binned, for the chart's cloud
  const cloud = new Map()
  for (const g of games) {
    if (g.season === NOW) continue
    const k = `${Math.floor(g.o / BIN)},${Math.floor(g.d / BIN)}`
    cloud.set(k, (cloud.get(k) ?? 0) + 1)
  }

  const data = {
    frozen: new Date().toISOString().slice(0, 10),
    through: games
      .filter(g => g.season === NOW)
      .map(g => g.date)
      .filter(Boolean)
      .sort()
      .at(-1),
    seasons: [seasons[0], NOW],
    games: games.length,
    past: games.filter(g => g.season !== NOW).length,
    // bad on offense, good on defense
    defense: side(
      g => g.o < 0 && g.d > 0,
      g => g.d - g.o,
    ),
    // good on offense, bad on defense
    offense: side(
      g => g.o > 0 && g.d < 0,
      g => g.o - g.d,
    ),
    bin: BIN,
    dots: DOTS,
    // [o bin, d bin, count]: a bin covers o from o bin × BIN up one BIN
    cloud: [...cloud].map(([k, n]) => [...k.split(",").map(Number), n]),
  }
  fs.writeFileSync(OUT, JSON.stringify(data) + "\n")
  console.error(
    `${games.length} player-games, through ${data.through}: ${OUT}, ${fs.statSync(OUT).size} bytes`,
  )
}

if (!process.argv.includes("--tables")) await freeze()
const data = JSON.parse(fs.readFileSync(OUT, "utf8"))

// The note's tables, as HTML: Markdown can't draw the bars. Each row's
// offense and defense are two thin bars from one zero, at one scale across
// both tables, so a +6 defense is twice a +3 and the spread is the distance
// between the bars' ends. The styles are .note-body table.split in
// global.css
const rowsOf = t => {
  const rows = t.top.slice(0, TOP)
  if (t.star && t.star.rank > TOP) rows.push(t.star)
  return rows
}
const shown = [...rowsOf(data.defense), ...rowsOf(data.offense)]
const lo = Math.min(0, ...shown.flatMap(g => [g.o, g.d]))
const hi = Math.max(0, ...shown.flatMap(g => [g.o, g.d]))
const pct = v => +(((v - lo) / (hi - lo)) * 100).toFixed(2)

const sign = v => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1)
const tone = v => (v > 0 ? "pos" : v < 0 ? "neg" : "")
const esc = s =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
const fmtDate = d =>
  new Date(d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
// a team's name, as the team spells it (teams.ts has Trailblazers), and its
// nickname: Thunder, Trail Blazers
const fullName = abbrev =>
  (teams.get(abbrev)?.name ?? abbrev).replace("Trailblazers", "Trail Blazers")
const nick = abbrev =>
  abbrev === "POR" ? "Trail Blazers" : fullName(abbrev).split(" ").at(-1)
const bar = (kind, v) => {
  const [a, b] = [pct(Math.min(0, v)), pct(Math.max(0, v))]
  return `<span class="bar ${kind} ${tone(v)}" style="left:${a}%;width:${+(b - a).toFixed(2)}%"></span>`
}

function html(t) {
  const head =
    '<thead><tr><th></th><th>Player</th><th>Pts</th><th>Off</th><th>Def</th><th class="bars"><span>Off</span><span>Def</span></th><th>Spread</th><th>Since ’19</th></tr></thead>'
  const rows = rowsOf(t).map(g => {
    const team = fullName(g.team)
    const game = `${g.home ? "vs." : "at"} ${nick(g.opp)} · ${fmtDate(g.date)}`
    return [
      `<tr${isStar(g) ? ' class="star"' : ""}>`,
      `<td class="rank">${g.rank}</td>`,
      `<td class="who"><img src="${logoUrl(g.team)}" alt="${esc(team)}" width="20" height="20" loading="lazy"><span>${esc(g.name)}<small>${game}</small></span></td>`,
      `<td>${g.pts}</td>`,
      `<td class="${tone(g.o)}">${sign(g.o)}</td>`,
      `<td class="${tone(g.d)}">${sign(g.d)}</td>`,
      `<td class="bars"><span class="track" style="--zero:${pct(0)}%">${bar("o", g.o)}${bar("d", g.d)}</span></td>`,
      `<td class="spread">${g.spread.toFixed(1)}</td>`,
      `<td class="since">${g.allRank.toLocaleString("en-US")}</td>`,
      "</tr>",
    ].join("")
  })
  return `<table class="split">${head}<tbody>\n${rows.join("\n")}\n</tbody></table>`
}
console.log("### Bad offense, good defense\n")
console.log(html(data.defense))
console.log("\n### Good offense, bad defense\n")
console.log(html(data.offense))
