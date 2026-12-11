// Two one-offs for the note on records ahead of their ratings
// (src/notes/2026-12-10-luck.md), written when the 76ers were 18–6 with a
// +1.6 net rating. `luckscatter` is every team after 24 games, net rating
// against win%, with the record a net rating usually gets; `luckrows` is
// the teams furthest ahead of it, a row each, their win% and net rating in
// games 1–24 and after. See docs/plans/2026-12-10-luck-note-design.md
import { scaleLinear, select } from "d3"
import { agate } from "../kit/frame"
import { placeLabels } from "../kit/labels"
import { scatterPlot, sign } from "../kit/scatter"
import { logoUrl, nickname, teams } from "../kit/teams"
import { color, font, type } from "../kit/theme"
import type { Body, LegendItem, Mark, Tool } from "../kit/tool"
import frozen from "../notes/2026-12-10-luck.json"

const defaults = {}
type P = typeof defaults

type Row = (typeof frozen.like)[0]
type D = typeof frozen

const ID = "notes/2026-12-10-luck"
const N = frozen.games
const { a, k } = frozen.fit
const expected = (net: number) => a + k * net
const star = frozen.star
const starColor = teams.get(star.team)!.colors[0]

const signed = (v: number, d = 1) => {
  const t = Math.abs(v).toFixed(d)
  return Number(t) === 0 ? t : `${sign(v)}${t}`
}
const wl = (r: { w: number; l: number }) => `${r.w}–${r.l}`
const wpct = (r: { w: number; l: number }) => r.w / (r.w + r.l)
const fmtPct = (v: number) => v.toFixed(3).replace(/^0/, "")
// 1998 → "1997–98"
const seasonName = (s: number) => `${s - 1}–${String(s).slice(2)}`
const who = (r: Row) => `${seasonName(r.season)} ${nickname(r.name)}`
const key = (r: { season: number; team: string }) => `${r.season}:${r.team}`
// a team's logo: ESPN's for the teams it still has one for, and ours,
// served from public/logos/, for the SuperSonics, which it doesn't
const base = import.meta.env.BASE_URL.replace(/\/?$/, "/")
const ownLogos: Record<string, string> = { SEA: `${base}logos/sea.png` }
const logoFor = (team: string) => {
  if (ownLogos[team]) return ownLogos[team]
  const t = teams.get(team)
  return t && t.years?.length !== 2 ? logoUrl(team) : undefined
}

// marks placed by fractions of the body, for charts without data axes
// throughout
function fractionBody(W: number, height: number, marks: Mark[]): Body {
  return {
    height,
    marks,
    invert(px, py) {
      if (px < 0 || px > W || py < 0 || py > height) return undefined
      return { fx: +(px / W).toFixed(4), fy: +(py / height).toFixed(4) }
    },
    project(pos) {
      const { fx, fy } = pos as { fx: number; fy: number }
      return [fx * W, fy * height]
    },
  }
}

// --- every team after 24 games

export const luckscatter: Tool<P, D> = {
  id: ID,
  name: "Records ahead of their ratings",
  defaults,

  async load() {
    return frozen
  },

  controls() {
    return []
  },

  describe(d) {
    return {
      title: `${wl(star.early)} on a ${signed(star.early.net)}`,
      context: `Win percentage and net rating after ${N} games, since ${seasonName(d.seasons[0])}`,
      team: star.team,
      legend: [
        {
          symbol: "dot",
          color: color.faint,
          text: `${seasonName(d.seasons[0])} to ${seasonName(d.seasons[1])}`,
        },
        {
          symbol: "dot",
          color: color.ink,
          hollow: true,
          text: `${d.cutoff}+ wins ahead of their rating`,
        },
        { symbol: "dot", color: starColor, text: "2026–27 76ers" },
        {
          symbol: "rule",
          color: color.muted,
          text: "the record a net rating usually gets",
        },
      ],
      counts: `${d.teams.length} team-seasons`,
      source: "Data: NBA.com",
    }
  },

  render(node, d, _p, size): Body {
    const r = 3
    const R = 6.5
    const pts = d.teams.map(([season, team, w, net]) => ({
      season: season as number,
      team: team as string,
      wp: (w as number) / N,
      net: net as number,
    }))
    const { plot, x, y, plotW, plotH, left, top, avoid, body } = scatterPlot(
      node,
      {
        size,
        x: { title: `Net rating`, signed: true },
        y: { title: `Win%`, pct: true },
        xs: [...pts.map(p => p.net), star.early.net],
        ys: pts.map(p => p.wp),
        league: { x: 0, y: 0.5 },
        guide: { kind: "average" },
        corners: ["record ahead of rating", "", "", "record behind rating"],
        inset: R + 2,
      },
    )

    // the record a net rating usually gets, inside the plot
    const [x0, x1] = x.domain()
    const ends = [Math.max(x0, -a / k), Math.min(x1, (1 - a) / k)].map(v => [
      v,
      expected(v),
    ])
    plot
      .append("line")
      .attr("x1", x(ends[0][0]))
      .attr("y1", y(ends[0][1]))
      .attr("x2", x(ends[1][0]))
      .attr("y2", y(ends[1][1]))
      .attr("stroke", color.muted)
      .attr("stroke-width", 1.5)

    const dots = plot.append("g")
    for (const p of pts)
      dots
        .append("circle")
        .attr("cx", x(p.net))
        .attr("cy", y(p.wp))
        .attr("r", r)
        .attr("fill", color.faint)
        .attr("fill-opacity", 0.45)
        .append("title")
        .text(
          `${seasonName(p.season)} ${p.team}: ${Math.round(p.wp * N)}–${N - Math.round(p.wp * N)}, ${signed(p.net)}`,
        )

    // the teams in the rows below, ringed
    for (const t of d.like)
      dots
        .append("circle")
        .attr("cx", x(t.early.net))
        .attr("cy", y(wpct(t.early)))
        .attr("r", r + 1.5)
        .attr("fill", color.bg)
        .attr("stroke", color.ink)
        .attr("stroke-width", 1.5)
        .append("title")
        .text(
          `${who(t)}: ${wl(t.early)}, ${signed(t.early.net)}, ${signed(t.extra)} wins ahead`,
        )

    // the 76ers, and the gap from the record their rating usually gets
    const sx = x(star.early.net)
    plot
      .append("line")
      .attr("x1", sx)
      .attr("x2", sx)
      .attr("y1", y(expected(star.early.net)))
      .attr("y2", y(wpct(star.early)) + R)
      .attr("stroke", color.ink)
      .attr("stroke-width", 1.5)
      .attr("stroke-dasharray", "2 2")
    plot
      .append("circle")
      .attr("cx", sx)
      .attr("cy", y(wpct(star.early)))
      .attr("r", R)
      .attr("fill", starColor)
      .attr("stroke", color.ink)
      .attr("stroke-width", 2)
      .append("title")
      .text(`2026–27 76ers: ${wl(star.early)}, ${signed(star.early.net)}`)

    // the 76ers, and the two teams further ahead
    const named = [
      {
        k: key(star),
        net: star.early.net,
        wp: wpct(star.early),
        r: R,
        text: `76ers ${wl(star.early)}, ${signed(star.extra)} wins ahead`,
        priority: 1e9,
      },
      ...d.like
        .filter(t => t.extra >= star.extra)
        .map(t => ({
          k: key(t),
          net: t.early.net,
          wp: wpct(t.early),
          r: r + 1.5,
          text: `${who(t)} ${wl(t.early)}`,
          priority: t.extra,
        })),
    ]
    const labeled = placeLabels(
      plot.append("g").attr("font-weight", type.label.weight).node()!,
      named.map(n => ({
        x: x(n.net),
        y: y(n.wp),
        r: n.r,
        text: n.text,
        priority: n.priority,
        always: true,
        key: n.k,
      })),
      { width: plotW, height: plotH },
      { size: type.label.size, avoid },
    )
    const marks: Mark[] = [
      ...named.map(n => ({
        key: n.k,
        x: x(n.net) + left,
        y: y(n.wp) + top,
        r: n.r,
        label: n.text,
        labeled: labeled.has(n.k),
        labelSize: type.label.size,
      })),
      ...d.like
        .filter(t => !named.some(n => n.k === key(t)))
        .map(t => ({
          key: key(t),
          x: x(t.early.net) + left,
          y: y(wpct(t.early)) + top,
          r: r + 1.5,
          label: `${who(t)} ${wl(t.early)}`,
        })),
    ]
    return body(marks)
  },
}

// --- what happened to the teams furthest ahead

export const luckrows: Tool<P, D> = {
  id: ID,
  name: "What happened next",
  defaults,

  async load() {
    return frozen
  },

  controls() {
    return []
  },

  describe(d) {
    const legend: LegendItem[] = [
      {
        symbol: "dot",
        color: color.ink,
        hollow: true,
        text: `games 1–${N}`,
      },
      { symbol: "dot", color: color.ink, text: `games ${N + 1}–82` },
    ]
    return {
      title: "What happened next",
      context: `How the rest of the season went for every team ${d.cutoff}+ wins ahead of its net rating after ${N} games`,
      legend,
      counts: `${d.like.length} teams`,
      source: "Data: NBA.com",
    }
  },

  render(node, d, _p, size): Body {
    const g = select(node)
    const W = size.width
    const rows = [star as Row, ...d.like]

    // columns: team, wins ahead, win%, net rating, final record
    const teamW = 168
    const aheadW = 46
    const finalW = 52
    const gap = 16
    // the two strips are two small charts side by side: a wider gap between
    // them, where the rows' rules break
    const between = 40
    const stripW = (W - teamW - aheadW - finalW - gap * 2 - between) / 2
    const winX = teamW + aheadW + gap
    const netX = winX + stripW + between
    const finalX = W

    const head = 50
    const rowH = 26
    // a rule under the 76ers, whose season isn't over
    const split = 10
    const rowY = (i: number) => head + rowH * i + rowH / 2 + (i > 0 ? split : 0)
    const height = size.height ?? head + rowH * rows.length + split + 8

    const all = rows.flatMap(r => (r.rest ? [r.early, r.rest] : [r.early]))
    const wx = scaleLinear()
      .domain([
        Math.min(0.5, ...all.map(wpct)),
        Math.max(0.5, ...all.map(wpct)),
      ])
      .nice()
      .range([winX + 6, winX + stripW - 6])
    const nets = all.map(r => r.net)
    const nx = scaleLinear()
      .domain([Math.min(0, ...nets), Math.max(0, ...nets)])
      .nice()
      .range([netX + 6, netX + stripW - 6])

    // the headings, and each strip's ticks under them
    const heading = (x: number, text: string, anchor = "start") =>
      g
        .append("text")
        .attr("x", x)
        .attr("y", 14)
        .attr("text-anchor", anchor)
        .call(agate)
        .attr("fill", color.ink)
        .attr("font-weight", 700)
        .text(text)
    heading(teamW + aheadW, "Ahead", "end")
    heading(finalX, "Final", "end")
    // each strip's name centered over it, on a rule as wide as the strip,
    // as a table heads a group of columns
    const stripHeading = (x: number, text: string) => {
      heading(x + stripW / 2, text, "middle")
      g.append("line")
        .attr("x1", x)
        .attr("x2", x + stripW)
        .attr("y1", 22)
        .attr("y2", 22)
        .attr("stroke", color.ink)
    }
    stripHeading(winX, "Win%")
    stripHeading(netX, "Net rating")

    const bottom = rowY(rows.length - 1) + rowH / 2
    const grid = g.append("g")
    // each strip's grid, its strong line (.500, zero) heavier
    const ticks = (
      sc: typeof wx,
      vs: number[],
      fmt: (v: number) => string,
      strong: number,
    ) => {
      for (const v of vs) {
        const isStrong = Math.abs(v - strong) < 1e-9
        grid
          .append("line")
          .attr("x1", sc(v))
          .attr("x2", sc(v))
          .attr("y1", head - 6)
          .attr("y2", bottom)
          .attr("stroke", isStrong ? color.zero : color.grid)
          .attr("stroke-width", isStrong ? 1.5 : 1)
        g.append("text")
          .attr("x", sc(v))
          .attr("y", head - 12)
          .attr("text-anchor", "middle")
          .attr("font-size", type.tick.size - 2)
          .attr("fill", color.muted)
          .text(fmt(v))
      }
    }
    // win% ticks a .200 apart from .500, inside the domain
    const [w0, w1] = wx.domain()
    const winTicks = [-0.4, -0.2, 0, 0.2, 0.4]
      .map(v => 0.5 + v)
      .filter(v => v >= w0 - 1e-9 && v <= w1 + 1e-9)
    ticks(wx, winTicks, fmtPct, 0.5)
    ticks(nx, nx.ticks(4), v => signed(v, 0), 0)

    const marks: Mark[] = []
    const logo = 18
    rows.forEach((r, i) => {
      const cy = rowY(i)
      const isStar = r === star
      const row = g.append("g")
      // rules between rows, broken between the two strips
      for (const [x1, x2] of [
        [0, winX + stripW],
        [netX, W],
      ])
        row
          .append("line")
          .attr("x1", x1)
          .attr("x2", x2)
          .attr("y1", cy + rowH / 2)
          .attr("y2", cy + rowH / 2)
          .attr("stroke", isStar ? color.ink : color.grid)
      const href = logoFor(r.team)
      if (href)
        row
          .append("image")
          .attr("href", href)
          .attr("y", cy - logo / 2)
          .attr("width", logo)
          .attr("height", logo)
      const text = (x: number, t: string, anchor = "start") =>
        row
          .append("text")
          .attr("x", x)
          .attr("y", cy + 5)
          .attr("text-anchor", anchor)
          .attr("font-family", font.head)
          .attr("font-size", type.sub.size + 3)
          .attr("font-weight", isStar ? 700 : 500)
          .attr("fill", color.ink)
          .text(t)
      text(logo + 6, who(r))
      text(teamW + aheadW, `+${r.extra.toFixed(1)}`, "end")
      text(finalX, r.final ? wl(r.final) : "?", "end")

      const ink = isStar ? starColor : color.ink
      // games 1–24 hollow, after filled, joined
      const strip = (
        sc: typeof wx,
        v: (s: { w: number; l: number; net: number }) => number,
        fmt: (v: number) => string,
        what: string,
      ) => {
        const e = sc(v(r.early))
        if (r.rest) {
          const after = sc(v(r.rest))
          row
            .append("line")
            .attr("x1", e)
            .attr("x2", after)
            .attr("y1", cy)
            .attr("y2", cy)
            .attr("stroke", ink)
            .attr("stroke-width", 2)
          row
            .append("circle")
            .attr("cx", after)
            .attr("cy", cy)
            .attr("r", 4.5)
            .attr("fill", ink)
            .append("title")
            .text(`${who(r)}, games ${N + 1}–82: ${fmt(v(r.rest))} ${what}`)
          marks.push({
            key: `${key(r)}:${what}:rest`,
            x: after,
            y: cy,
            r: 4.5,
            label: `${fmt(v(r.rest))} after`,
          })
        }
        row
          .append("circle")
          .attr("cx", e)
          .attr("cy", cy)
          .attr("r", 4.5)
          .attr("fill", color.bg)
          .attr("stroke", ink)
          .attr("stroke-width", 2)
          .append("title")
          .text(`${who(r)}, games 1–${N}: ${fmt(v(r.early))} ${what}`)
        marks.push({
          key: `${key(r)}:${what}:early`,
          x: e,
          y: cy,
          r: 4.5,
          label: `${fmt(v(r.early))} first ${N}`,
        })
      }
      strip(wx, wpct, fmtPct, "win%")
      strip(
        nx,
        s => s.net,
        v => signed(v),
        "net rating",
      )
    })

    return fractionBody(W, height, marks)
  },
}
