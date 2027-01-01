// Freeze the data for the note on the Celtics' opponents' three-point
// shooting (src/notes/2027-01-01-opp3.md). Reads every regular-season
// player game since 2014-15 once and writes src/notes/2027-01-01-opp3.json,
// then prints the numbers the note's prose uses. See
// docs/plans/2027-01-01-opp3-note-design.md
//
//   NODE_USE_ENV_PROXY=1 node scripts/freeze-opp3.mjs   # in the sandbox
//   node scripts/freeze-opp3.mjs --stats   # the numbers, from the JSON
//   node scripts/freeze-opp3.mjs --table   # the note's table, from the JSON
//
// A team's opponent 3P% is its opponents' threes made ÷ attempted. What
// they'd have made is, for every shooter, his attempts against the team
// times his 3P% that season in his other games, shrunk toward the league
// with SHRINK attempts at its rate. The gap between made and expected is
// the part the shooters don't explain. Both parts are centered each
// season, so the league's are zero and they add up to the gap
import fs from "node:fs"
import { asyncBufferFromUrl, cachedAsyncBuffer, parquetRead } from "hyparquet"
import { compressors } from "hyparquet-compressors"
import { logoUrl, teamName } from "../src/kit/teams.ts"

const OUT = "src/notes/2027-01-01-opp3.json"
const FIRST = 2015
const NOW = 2027
const STAR = "BOS"
const SHRINK = 150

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

async function freeze() {
  const rows = []
  let latest = ""
  for (let season = FIRST; season <= NOW; season++) {
    console.error(`season ${season}`)
    const [players, logs, games, teamRows] = await Promise.all([
      read("stats", "player_game_logs", season, [
        "game_id",
        "player_id",
        "opp_team_id",
        "fg3m",
        "fg3a",
      ]),
      read("stats", "team_game_logs", season, [
        "game_id",
        "opp_team_id",
        "game_date",
        "fga",
        "fg3a",
        "fg3m",
      ]),
      read("stats", "games", season, ["game_id", "game_type"]),
      read("stats", "team_seasons", season, ["team_id", "nba_abbrev"]),
    ])
    const regular = new Set(
      games.filter(g => g.game_type === "regular_season").map(g => g.game_id),
    )
    const abbrev = new Map(teamRows.map(t => [t.team_id, t.nba_abbrev]))

    // opponents' totals, from the opponents' own team rows
    const opp = new Map()
    let played = 0
    for (const g of logs) {
      if (!regular.has(g.game_id)) continue
      const d = g.game_date.toISOString().slice(0, 10)
      if (d > latest) latest = d
      const t = opp.get(g.opp_team_id) ?? { g: 0, m: 0, a: 0, fga: 0 }
      t.g++
      t.m += g.fg3m
      t.a += g.fg3a
      t.fga += g.fga
      opp.set(g.opp_team_id, t)
      played++
    }

    // each shooter's season, and his attempts against each defense
    const shooter = new Map()
    const vs = new Map()
    let lm = 0
    let la = 0
    for (const p of players) {
      if (!regular.has(p.game_id) || !p.fg3a) continue
      const s = shooter.get(p.player_id) ?? { m: 0, a: 0 }
      s.m += p.fg3m
      s.a += p.fg3a
      shooter.set(p.player_id, s)
      const k = `${p.player_id}:${p.opp_team_id}`
      const v = vs.get(k) ?? { id: p.player_id, d: p.opp_team_id, m: 0, a: 0 }
      v.m += p.fg3m
      v.a += p.fg3a
      vs.set(k, v)
      lm += p.fg3m
      la += p.fg3a
    }
    const lg = lm / la
    const expected = new Map()
    for (const v of vs.values()) {
      const s = shooter.get(v.id)
      const rate = (s.m - v.m + SHRINK * lg) / (s.a - v.a + SHRINK)
      expected.set(v.d, (expected.get(v.d) ?? 0) + v.a * rate)
    }

    const inSeason = [...opp].map(([id, t]) => ({
      season,
      team: abbrev.get(id),
      games: t.g,
      m: t.m,
      a: t.a,
      fga: t.fga,
      exp: expected.get(id),
    }))
    // center the unexplained gap, so the league's is zero
    const sm = inSeason.reduce((s, t) => s + t.m, 0)
    const se = inSeason.reduce((s, t) => s + t.exp, 0)
    const sa = inSeason.reduce((s, t) => s + t.a, 0)
    const sf = inSeason.reduce((s, t) => s + t.fga, 0)
    const league = sm / sa
    const shift = (sm - se) / sa
    const rank = key => {
      const order = inSeason.toSorted((x, y) => key(x) - key(y))
      return t => order.findIndex(o => key(o) === key(t)) + 1
    }
    const pctRank = rank(t => t.m / t.a)
    const rateRank = rank(t => t.a / t.fga)
    for (const t of inSeason)
      rows.push({
        season,
        team: t.team,
        games: t.games,
        a: t.a,
        // opponents' 3P% and its gap from the league, in points
        pct: round((100 * t.m) / t.a),
        diff: round(100 * (t.m / t.a - league)),
        rank: pctRank(t),
        // what the shooters say, as a gap from the league's shooters:
        // centered like the rest, so the two add up to the gap
        shooters: round(100 * (t.exp / t.a - se / sa)),
        // the rest, centered
        resid: round(100 * ((t.m - t.exp) / t.a - shift)),
        // threes as a share of opponents' shots, and its rank (1 = fewest)
        rate: round((100 * t.a) / t.fga, 1),
        rateRank: rateRank(t),
      })
    rows.push({
      season,
      team: "league",
      games: played / inSeason.length,
      pct: round(100 * league),
      rate: round((100 * sa) / sf, 1),
    })
  }

  const data = {
    frozen: new Date().toLocaleDateString("en-CA", {
      timeZone: "America/New_York",
    }),
    through: latest,
    seasons: [FIRST, NOW],
    star: STAR,
    shrink: SHRINK,
    league: rows.filter(r => r.team === "league"),
    teams: rows.filter(r => r.team !== "league"),
  }
  fs.writeFileSync(OUT, JSON.stringify(data) + "\n")
  console.error(
    `${data.teams.length} team-seasons: ${OUT}, ${fs.statSync(OUT).size} bytes`,
  )
}

const args = process.argv.slice(2)
if (!args.includes("--stats") && !args.includes("--table")) await freeze()
const data = JSON.parse(fs.readFileSync(OUT, "utf8"))
const lgBy = new Map(data.league.map(l => [l.season, l]))
// 2015 → "2014–15"
const seasonName = s => `${s - 1}–${String(s).slice(2)}`
const sign = (v, d = 1) => {
  const t = Math.abs(v).toFixed(d)
  return (Number(t) === 0 ? "" : v > 0 ? "+" : "−") + t
}

// lower is better for a defense: a negative gap is blue
const tone = v => (v < 0 ? "pos" : v > 0 ? "neg" : "")

if (args.includes("--table")) {
  // Boston's seasons, as HTML: the gap as an in-cell bar from one zero at
  // one scale, split into the shooters' part and the rest. Styles are
  // table.ranked and .track in global.css
  const rows = data.teams.filter(t => t.team === STAR)
  const lo = Math.min(0, ...rows.flatMap(r => [r.diff, r.shooters, r.resid]))
  const hi = Math.max(0, ...rows.flatMap(r => [r.diff, r.shooters, r.resid]))
  const at = v => +(((v - lo) / (hi - lo)) * 100).toFixed(2)
  const fill = v => {
    const [a, b] = [at(Math.min(0, v)), at(Math.max(0, v))]
    return `<span class="fill ${tone(v)}" style="left:${a}%;width:${+(b - a).toFixed(2)}%"></span>`
  }
  const head =
    '<thead><tr><th></th><th>Season</th><th>Opp 3P%</th><th>League</th><th>Gap</th><th class="bars" aria-hidden="true"></th><th>Shooters</th><th>The rest</th><th>3PA share</th></tr></thead>'
  const body = rows.map(r => {
    const l = lgBy.get(r.season)
    const part = r.season === NOW ? ` <small>${r.games} games</small>` : ""
    return [
      r.season === NOW ? '<tr class="star">' : "<tr>",
      `<td class="rank">${r.rank}</td>`,
      `<td class="who"><img src="${logoUrl(STAR, r.season)}" alt="${teamName(STAR)}" width="20" height="20" loading="lazy"><span>${seasonName(r.season)}${part}</span></td>`,
      `<td>${r.pct.toFixed(1)}</td>`,
      `<td>${l.pct.toFixed(1)}</td>`,
      `<td class="sorted ${tone(r.diff)}">${sign(r.diff)}</td>`,
      `<td class="bars" aria-hidden="true"><span class="track" style="--zero:${at(0)}%">${fill(r.diff)}</span></td>`,
      `<td class="${tone(r.shooters)}">${sign(r.shooters)}</td>`,
      `<td class="${tone(r.resid)}">${sign(r.resid)}</td>`,
      `<td class="context">${r.rate.toFixed(1)} <small>${r.rateRank}</small></td>`,
      "</tr>",
    ].join("")
  })
  console.log(
    `<table class="ranked">${head}<tbody>\n${body.join("\n")}\n</tbody></table>`,
  )
  process.exit(0)
}

// The numbers the prose uses. Only from the JSON, so they match the charts
const mean = xs => xs.reduce((s, v) => s + v, 0) / xs.length
const corr = (xs, ys) => {
  const mx = mean(xs)
  const my = mean(ys)
  const cov = xs.reduce((t, v, i) => t + (v - mx) * (ys[i] - my), 0)
  const vx = xs.reduce((t, v) => t + (v - mx) ** 2, 0)
  const vy = ys.reduce((t, v) => t + (v - my) ** 2, 0)
  return cov / Math.sqrt(vx * vy)
}
const full = data.teams.filter(t => t.season < NOW)
const byTeam = Map.groupBy(data.teams, t => t.team)
const lines = []

// luck alone: the binomial sd of a team's 3P% over its attempts
const noise = mean(
  full.map(t => {
    const p = lgBy.get(t.season).pct / 100
    return 100 * Math.sqrt((p * (1 - p)) / t.a)
  }),
)
const sd = xs => Math.sqrt(mean(xs.map(v => (v - mean(xs)) ** 2)))
const spread = sd(full.map(t => t.resid))
lines.push(
  `full seasons ${seasonName(FIRST)}–${seasonName(NOW - 1)}: ${full.length} team-seasons`,
  `spread of the unexplained gap ${spread.toFixed(2)} pts; luck alone ${noise.toFixed(2)}; real share of variance ${(1 - noise ** 2 / spread ** 2).toFixed(2)}`,
)
const next = full.flatMap(t => {
  const n = data.teams.find(u => u.team === t.team && u.season === t.season + 1)
  return n && n.season < NOW ? [[t, n]] : []
})
lines.push(
  `year to year r: gap ${corr(
    next.map(([a]) => a.diff),
    next.map(([, b]) => b.diff),
  ).toFixed(2)}, unexplained ${corr(
    next.map(([a]) => a.resid),
    next.map(([, b]) => b.resid),
  ).toFixed(2)}, shooters ${corr(
    next.map(([a]) => a.shooters),
    next.map(([, b]) => b.shooters),
  ).toFixed(2)} (${next.length} pairs)`,
)

// every team over the window: average gap, seasons below, top 5, and the
// unexplained gap's z against luck
const summary = (from, to) =>
  [...byTeam]
    .map(([team, ss]) => {
      const s = ss.filter(t => t.season >= from && t.season <= to)
      const a = s.reduce((t, r) => t + r.a, 0)
      const v = s.reduce((t, r) => {
        const p = lgBy.get(r.season).pct / 100
        return t + r.a * p * (1 - p)
      }, 0)
      const res = s.reduce((t, r) => t + (r.resid / 100) * r.a, 0)
      return {
        team,
        n: s.length,
        avg: mean(s.map(r => r.diff)),
        below: s.filter(r => r.diff < 0).length,
        top5: s.filter(r => r.rank <= 5).length,
        top10: s.filter(r => r.rank <= 10).length,
        resid: (100 * res) / a,
        z: res / Math.sqrt(v),
        ranks: s.map(r => r.rank).join(" "),
      }
    })
    .sort((x, y) => x.avg - y.avg)
for (const [from, to] of [
  [FIRST, NOW],
  [FIRST, NOW - 1],
  [2020, NOW],
]) {
  lines.push(`${seasonName(from)} to ${seasonName(to)}:`)
  const all = summary(from, to)
  lines.push(`  sd of z over teams: ${sd(all.map(t => t.z)).toFixed(2)}`)
  for (const t of all.slice(0, 6))
    lines.push(
      `  ${t.team} avg ${sign(t.avg, 2)}, below ${t.below}/${t.n}, top5 ${t.top5}, top10 ${t.top10}, unexplained ${sign(t.resid, 2)} z ${t.z.toFixed(2)}; ranks ${t.ranks}`,
    )
}

// how likely Boston's run is if every season were a coin flip on rank
const choose = (n, k) => {
  let c = 1
  for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1)
  return c
}
const atLeast = (n, k, p) => {
  let s = 0
  for (let i = k; i <= n; i++) s += choose(n, i) * p ** i * (1 - p) ** (n - i)
  return s
}
const star = summary(FIRST, NOW).find(t => t.team === STAR)
const pTop5 = atLeast(star.n, star.top5, 5 / 30)
const pBelow = atLeast(star.n, star.below, 0.5)
lines.push(
  `${STAR}: top 5 in ${star.top5} of ${star.n}: p ${pTop5.toExponential(2)} for one team, ${(1 - (1 - pTop5) ** 30).toExponential(2)} for any of 30`,
  `${STAR}: below average in ${star.below} of ${star.n}: p ${pBelow.toExponential(2)} for one team, ${(1 - (1 - pBelow) ** 30).toFixed(3)} for any of 30`,
)
for (const t of byTeam.get(STAR))
  lines.push(
    `  ${seasonName(t.season)} ${t.pct} (${sign(t.diff)}, #${t.rank}), shooters ${sign(t.shooters)}, rest ${sign(t.resid)}, 3PA share ${t.rate} #${t.rateRank}`,
  )
console.log(lines.join("\n"))
