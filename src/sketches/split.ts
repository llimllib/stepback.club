// A one-off: this season's games most split between offense and defense,
// in ESPN's net points, against every game of the seasons before. Offense
// on x, defense on y; past seasons are a gray density of bins, and this
// season's ten widest splits each way are dots. The diagonal lines are
// constant o − d, so a game's spread is how far it sits from the middle one.
// The note src/notes/2026-12-09-split.md embeds it
import { max } from "d3"
import { placeLabels } from "../kit/labels"
import { scatterPlot, sign } from "../kit/scatter"
import { teams } from "../kit/teams"
import { color, type } from "../kit/theme"
import type { Body, Mark, Tool } from "../kit/tool"
import frozen from "../notes/2026-12-09-split.json"

const defaults = {}
type P = typeof defaults

type Game = (typeof frozen.defense.top)[0]

interface D {
  past: number
  through: Date
  bin: number
  cloud: number[][]
  // this season's widest each way, the star's game wherever it falls
  games: Game[]
  star: Game | null
}

const signed = (v: number) => `${sign(v)}${Math.abs(v).toFixed(1)}`
const fmtDate = (d: string | Date) =>
  new Date(d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
const short = (name: string) => name.split(" ").slice(1).join(" ") || name
const tip = (g: Game) =>
  `${g.name}, ${g.team} ${g.home ? "vs" : "@"} ${g.opp}, ${fmtDate(g.date)}: ${g.pts} pts\nO ${signed(g.o)} · D ${signed(g.d)} · spread ${g.spread.toFixed(1)}, #${g.rank} this season, #${g.allRank} since 2018–19`
const key = (g: Game) => `${g.player_id}:${g.game_id}`

// The data is frozen for the note (scripts/freeze-split.mjs), so the chart
// shows what the note's tables describe, whatever ESPN revises later
export const split: Tool<P, D> = {
  id: "notes/2026-12-09-split",
  name: "Split games",
  defaults,

  async load() {
    const n = frozen.dots
    const star = frozen.defense.star ?? frozen.offense.star
    const games = [
      ...frozen.defense.top.slice(0, n),
      ...frozen.offense.top.slice(0, n),
    ].filter(g => !star || key(g) !== key(star))
    return {
      past: frozen.past,
      through: new Date(frozen.through),
      bin: frozen.bin,
      cloud: frozen.cloud,
      games,
      star,
    }
  },

  controls() {
    return []
  },

  describe(d) {
    return {
      title: "Bad O, Good D",
      context: `Selected games from this season by ESPN net points with large O/D differences`,
      legend: [
        {
          symbol: "bar",
          color: color.faint,
          text: "2018–19 to 2025–26, darker where more",
        },
        { symbol: "dot", color: color.ink, text: "2026–27" },
        ...(d.star
          ? [
              {
                symbol: "dot" as const,
                color: teams.get("BOS")!.colors[0],
                text: d.star.name,
              },
            ]
          : []),
      ],
      counts: `${d.past.toLocaleString("en-US")} past player-games`,
      source: "Data: ESPN Analytics",
    }
  },

  render(node, d, _p, size): Body {
    const r = 5
    const R = 7
    const b = d.bin
    const { plot, x, y, plotW, plotH, left, top, avoid, body } = scatterPlot(
      node,
      {
        size,
        x: { title: "Offensive net points", signed: true },
        y: { title: "Defensive net points", signed: true },
        xs: d.cloud.flatMap(([o]) => [o * b, (o + 1) * b]),
        ys: d.cloud.flatMap(([, dd]) => [dd * b, (dd + 1) * b]),
        league: { x: 0, y: 0 },
        // lines of constant o − d: a game's spread is the line it's on
        guide: { kind: "diff", name: c => (c ? `${Math.abs(c)}` : "") },
        corners: [
          "bad offense, good defense",
          "",
          "",
          "good offense, bad defense",
        ],
        inset: 4,
      },
    )

    // past seasons, shaded by the log of their count, so the lone games at
    // the edges show as well as the crowd at zero
    const most = Math.log(max(d.cloud, c => c[2]) ?? 1) + 1
    const bins = plot
      .append("g")
      .attr("fill", color.ink)
      .attr("shape-rendering", "crispEdges")
    for (const [o, dd, n] of d.cloud)
      bins
        .append("rect")
        .attr("x", x(o * b))
        .attr("y", y((dd + 1) * b))
        .attr("width", x((o + 1) * b) - x(o * b))
        .attr("height", y(dd * b) - y((dd + 1) * b))
        .attr("fill-opacity", 0.08 + (0.45 * (Math.log(n) + 1)) / most)

    for (const g of d.games)
      plot
        .append("circle")
        .attr("cx", x(g.o))
        .attr("cy", y(g.d))
        .attr("r", r)
        .attr("fill", color.ink)
        .attr("stroke", color.bg)
        .attr("stroke-width", 1.5)
        .append("title")
        .text(tip(g))
    if (d.star) {
      const celtics = teams.get("BOS")!.colors
      plot
        .append("circle")
        .attr("cx", x(d.star.o))
        .attr("cy", y(d.star.d))
        .attr("r", R)
        .attr("fill", celtics[0])
        .attr("stroke", color.ink)
        .attr("stroke-width", 2)
        .append("title")
        .text(tip(d.star))
    }

    const all = d.star ? [...d.games, d.star] : d.games
    const isStar = (g: Game) => g === d.star
    const label = (g: Game) =>
      isStar(g)
        ? `${short(g.name)} · ${signed(g.o)} off, ${signed(g.d)} def`
        : short(g.name)
    const labeled = placeLabels(
      plot.append("g").attr("font-weight", type.label.weight).node()!,
      all.map(g => ({
        x: x(g.o),
        y: y(g.d),
        r: isStar(g) ? R : r,
        text: label(g),
        priority: isStar(g) ? 1e9 : g.spread,
        always: isStar(g) || g.rank === 1,
        key: key(g),
      })),
      { width: plotW, height: plotH },
      { size: type.label.size, avoid },
    )

    const marks: Mark[] = all.map(g => ({
      key: key(g),
      x: x(g.o) + left,
      y: y(g.d) + top,
      r: isStar(g) ? R : r,
      label: label(g),
      labeled: labeled.has(key(g)),
      labelSize: type.label.size,
    }))
    return body(marks)
  },
}
