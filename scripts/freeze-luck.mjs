// Freeze the data for the note on records ahead of their ratings
// (src/notes/2026-12-10-luck.md), written when the 76ers were 18-6 with a
// +1.6 net rating. Reads every regular-season team game since 1996-97 once
// and writes src/notes/2026-12-10-luck.json, then prints the numbers the
// note's prose uses. See docs/plans/2026-12-10-luck-note-design.md
//
//   NODE_USE_ENV_PROXY=1 node scripts/freeze-luck.mjs   # in the sandbox
//   node scripts/freeze-luck.mjs
//   node scripts/freeze-luck.mjs --stats   # the numbers, from the JSON
//
// Net rating is 100 × point differential ÷ possessions over the games.
// Expected win% is a + k × net rating, fitted on full seasons; extra wins
// are wins minus games × expected win%
import fs from "node:fs"
import { asyncBufferFromUrl, cachedAsyncBuffer, parquetRead } from "hyparquet"
import { compressors } from "hyparquet-compressors"

const OUT = "src/notes/2026-12-10-luck.json"
const NOW = 2027
const STAR = "PHI"
const FIRST = 1997
// games into the season, and the extra wins that make a team like this
const N = 24
const CUTOFF = 3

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

// wins, losses and net rating over some games
function sum(games) {
  const w = games.filter(g => g.win).length
  const pm = games.reduce((s, g) => s + g.plus_minus, 0)
  const poss = games.reduce((s, g) => s + g.poss, 0)
  return { w, l: games.length - w, net: (100 * pm) / poss }
}

// least squares: y on the columns of X, each row [1, x1, x2, ...]
function ols(X, y) {
  const p = X[0].length
  const idx = [...Array(p).keys()]
  const A = idx.map(i => idx.map(j => X.reduce((s, r) => s + r[i] * r[j], 0)))
  const b = idx.map(i => X.reduce((s, r, n) => s + r[i] * y[n], 0))
  // Gaussian elimination, the matrix is small
  for (let i = 0; i < p; i++) {
    for (let j = i + 1; j < p; j++) {
      const f = A[j][i] / A[i][i]
      for (let k = i; k < p; k++) A[j][k] -= f * A[i][k]
      b[j] -= f * b[i]
    }
  }
  const c = Array(p).fill(0)
  for (let i = p - 1; i >= 0; i--)
    c[i] =
      (b[i] - A[i].slice(i + 1).reduce((s, v, k) => s + v * c[i + 1 + k], 0)) /
      A[i][i]
  return c
}

// Pearson correlation
const corr = (xs, ys) => {
  const mx = xs.reduce((t, v) => t + v, 0) / xs.length
  const my = ys.reduce((t, v) => t + v, 0) / ys.length
  const cov = xs.reduce((t, v, i) => t + (v - mx) * (ys[i] - my), 0)
  const vx = xs.reduce((t, v) => t + (v - mx) ** 2, 0)
  const vy = ys.reduce((t, v) => t + (v - my) ** 2, 0)
  return cov / Math.sqrt(vx * vy)
}

async function freeze() {
  const seasons = []
  // the last game played in the data
  let latest = ""
  for (let season = FIRST; season <= NOW; season++) {
    console.error(`season ${season}`)
    const [logs, games, teamRows] = await Promise.all([
      read("stats", "team_game_logs", season, [
        "team_id",
        "game_id",
        "game_date",
        "win",
        "plus_minus",
        "poss",
      ]),
      read("stats", "games", season, ["game_id", "game_type"]),
      read("stats", "team_seasons", season, [
        "team_id",
        "nba_abbrev",
        "full_name",
      ]),
    ])
    const regular = new Set(
      games.filter(g => g.game_type === "regular_season").map(g => g.game_id),
    )
    const names = new Map(teamRows.map(t => [t.team_id, t]))
    const byTeam = Map.groupBy(
      logs.filter(g => regular.has(g.game_id)),
      g => g.team_id,
    )
    for (const [id, gs] of byTeam) {
      gs.sort((a, b) => a.game_date - b.game_date)
      const last = gs.at(-1).game_date.toISOString().slice(0, 10)
      if (last > latest) latest = last
      if (gs.length < N) continue
      const t = names.get(id)
      seasons.push({
        season,
        team: t.nba_abbrev,
        name: t.full_name,
        early: sum(gs.slice(0, N)),
        rest: gs.length > N ? sum(gs.slice(N)) : null,
        all: sum(gs),
      })
    }
  }

  const past = seasons.filter(s => s.season < NOW)
  // expected win% from net rating, over full seasons
  const [a, k] = ols(
    past.map(s => [1, s.all.net]),
    past.map(s => s.all.w / (s.all.w + s.all.l)),
  )
  const extra = r => r.w - (r.w + r.l) * (a + k * r.net)
  const star = seasons.find(s => s.season === NOW && s.team === STAR)
  if (!star) throw new Error(`${STAR} hasn't played ${N} games in ${NOW}`)

  const row = s => ({
    season: s.season,
    team: s.team,
    name: s.name,
    early: { w: s.early.w, l: s.early.l, net: round(s.early.net) },
    extra: round(extra(s.early)),
    ...(s.season < NOW && {
      rest: { w: s.rest.w, l: s.rest.l, net: round(s.rest.net) },
      final: { w: s.all.w, l: s.all.l },
    }),
  })
  const like = past
    .filter(s => extra(s.early) >= CUTOFF)
    .sort((x, y) => extra(y.early) - extra(x.early))

  // what games 1-N say about the rest: win% and net rating after, on net
  // rating and extra wins before, over every past team
  const X = past.map(s => [1, s.early.net, extra(s.early)])
  const restExtra = past.map(s => extra(s.rest) / (s.rest.w + s.rest.l))
  const model = {
    // [intercept, per point of net rating, per extra win]
    restWinPct: ols(
      X,
      past.map(s => s.rest.w / (s.rest.w + s.rest.l)),
    ).map(v => round(v, 4)),
    restNet: ols(
      X,
      past.map(s => s.rest.net),
    ).map(v => round(v, 3)),
    // extra wins before and extra wins per game after
    extraCorr: round(
      corr(
        past.map(s => extra(s.early)),
        restExtra,
      ),
      3,
    ),
  }

  const data = {
    // the day it was frozen, in Eastern time like game dates
    frozen: new Date().toLocaleDateString("en-CA", {
      timeZone: "America/New_York",
    }),
    through: latest,
    seasons: [FIRST, NOW - 1],
    games: N,
    cutoff: CUTOFF,
    fit: { a: round(a, 4), k: round(k, 5) },
    model,
    // every past team after N games: [season, team, wins, net rating]
    teams: past.map(s => [s.season, s.team, s.early.w, round(s.early.net)]),
    star: row(star),
    like: like.map(row),
  }
  fs.writeFileSync(OUT, JSON.stringify(data) + "\n")
  console.error(
    `${past.length} past team-seasons: ${OUT}, ${fs.statSync(OUT).size} bytes`,
  )
}

if (!process.argv.includes("--stats")) await freeze()
const data = JSON.parse(fs.readFileSync(OUT, "utf8"))

// The numbers the prose uses. Only from the JSON, so they match the charts
const { a, k } = data.fit
const games = data.games
const pct = v => v.toFixed(3).replace(/^0/, "")
const expectedWins = net => games * (a + k * net)
const extras = data.teams.map(([, , w, net]) => w - expectedWins(net))
const mean = xs => xs.reduce((s, v) => s + v, 0) / xs.length
const sd = xs => Math.sqrt(mean(xs.map(v => (v - mean(xs)) ** 2)))
const s = data.star
const ahead = data.teams.filter((t, i) => extras[i] >= s.extra)
const like = data.like
const wp = r => r.w / (r.w + r.l)
const lines = [
  `fit: win% = ${a} + ${k} × net, full seasons ${data.seasons.join("–")}`,
  `${data.teams.length} past team-seasons after ${games} games; extra wins sd ${sd(extras).toFixed(2)}`,
  `${s.team} ${s.early.w}-${s.early.l}, net ${s.early.net}: expected ${expectedWins(s.early.net).toFixed(1)} wins, ${s.extra} extra (${(s.extra / sd(extras)).toFixed(1)} sd)`,
  `past teams with as many extra wins: ${ahead.length} (${ahead.map(t => `${t[0]} ${t[1]}`).join(", ")})`,
  `best record among teams ${CUTOFF}+ extra wins: ${like
    .toSorted((x, y) => y.early.w - x.early.w)
    .slice(0, 3)
    .map(t => `${t.season} ${t.team} ${t.early.w}-${t.early.l} (${t.extra})`)
    .join(", ")}`,
  `${like.length} teams with ${data.cutoff}+ extra wins`,
  `  win% games 1-${games}: ${pct(mean(like.map(t => wp(t.early))))}, after: ${pct(mean(like.map(t => wp(t.rest))))}`,
  `  won a lower share after: ${like.filter(t => wp(t.rest) < wp(t.early)).length} of ${like.length}`,
  `  net rating games 1-${games}: ${mean(like.map(t => t.early.net)).toFixed(1)}, after: ${mean(like.map(t => t.rest.net)).toFixed(1)}`,
  `  rating rose: ${like.filter(t => t.rest.net > t.early.net).length} of ${like.length}`,
  `  win% after, expected from their early rating: ${pct(mean(like.map(t => a + k * t.early.net)))}; from their rating after: ${pct(mean(like.map(t => a + k * t.rest.net)))}`,
  `  extra wins after, per ${82 - games} games: ${mean(like.map(t => ((t.rest.w - (t.rest.w + t.rest.l) * (a + k * t.rest.net)) / (t.rest.w + t.rest.l)) * (82 - games))).toFixed(1)}`,
]
const [c0, cNet, cExtra] = data.model.restWinPct
const restWp = c0 + cNet * s.early.net + cExtra * s.extra
const left = 82 - s.early.w - s.early.l
lines.push(
  `every team, win% after game ${games} = ${c0} + ${cNet} × early net + ${cExtra} × early extra wins`,
  `every team, net after game ${games} = ${data.model.restNet.join(", ")} (same terms)`,
  `extra wins before vs after, correlation: ${data.model.extraCorr}`,
  `${s.team}: rest of season ${pct(restWp)}, ${(restWp * left).toFixed(1)}-${((1 - restWp) * left).toFixed(1)}, final ${(s.early.w + restWp * left).toFixed(1)} wins`,
  `${s.team}: by its rating alone ${(s.early.w + (a + k * s.early.net) * left).toFixed(1)} wins; at its pace ${((82 * s.early.w) / games).toFixed(1)}`,
)
console.log(lines.join("\n"))
