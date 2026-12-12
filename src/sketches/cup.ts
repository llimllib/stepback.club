// A one-off for the note on the 2026 NBA Cup's all-tournament team
// (src/notes/2026-12-12-cup.md): every player's ESPN net points in the Cup,
// offense against defense, with the voting marked by shape: the team filled,
// the rest of the vote-getters hollow, and ESPN's top ten who didn't make
// the team labeled. A checkbox switches totals to per 100 possessions
import { max } from "d3"
import { placeLabels } from "../kit/labels"
import { scatterPlot, sign } from "../kit/scatter"
import { color, type } from "../kit/theme"
import type { Body, Mark, Tool } from "../kit/tool"
import frozen from "../notes/2026-12-12-cup.json"

const defaults = { per100: false }
type P = typeof defaults
type D = typeof frozen
type Row = (typeof frozen.rows)[0]

const ID = "notes/2026-12-12-cup"
// per 100 needs more minutes than totals, or one good stretch tops it
const MIN_PER100 = 100
// how many of ESPN's best, by the view's measure, get named
const TOP = 10

const signed = (v: number) => {
  const t = Math.abs(v).toFixed(1)
  return Number(t) === 0 ? t : `${sign(v)}${t}`
}
// "Victor Wembanyama" → "Wembanyama"
const last = (name: string) => name.split(" ").slice(1).join(" ")

// the view's offense and defense
const view = (r: Row, per100: boolean) =>
  per100 ? { o: r.o100, d: r.d100 } : { o: r.o, d: r.d }

export const cup: Tool<P, D> = {
  id: ID,
  name: "The Cup's all-tournament team",
  defaults,

  async load() {
    return frozen
  },

  controls() {
    return [{ key: "per100", label: "Per 100 possessions", kind: "toggle" }]
  },

  describe(d, p) {
    const min = p.per100 ? MIN_PER100 : d.minMinutes
    const shown = d.rows.filter(r => r.min >= min)
    return {
      title: "NBA Cup Net Points",
      context: `ESPN net points ${p.per100 ? "per 100 possessions " : ""}in the 2026 NBA Cup. Players with ${min}+ minutes`,
      legend: [
        {
          symbol: "dot",
          color: color.ink,
          text: `all-tournament team`,
        },
        {
          symbol: "dot",
          color: color.ink,
          hollow: true,
          text: "received votes",
        },
        {
          symbol: "dot",
          color: color.muted,
          text: `no votes`,
        },
      ],
      counts: `${shown.length} players`,
      source: "Data: ESPN Analytics; votes: NBA",
    }
  },

  render(node, d, p, size): Body {
    const r = 3
    const R = 5.5
    const min = p.per100 ? MIN_PER100 : d.minMinutes
    const shown = d.rows
      .filter(row => row.min >= min)
      .map(row => ({ row, ...view(row, p.per100) }))
    const made = new Set(
      d.rows
        .filter(row => row.votes)
        .toSorted((a, b) => b.votes - a.votes)
        .slice(0, d.teamSize)
        .map(row => row.id),
    )
    // ESPN's best by this view's measure who didn't get a vote
    const snubs = new Set(
      shown
        .toSorted((a, b) => b.o + b.d - (a.o + a.d))
        .slice(0, TOP)
        .filter(s => !s.row.votes)
        .map(s => s.row.id),
    )

    const { plot, x, y, plotW, plotH, left, top, avoid, body } = scatterPlot(
      node,
      {
        size,
        x: { title: "Offense", signed: true },
        y: { title: "Defense", signed: true },
        // room on the right for the labels of the best offenses, which
        // can't go past the plot's edge
        xs: [...shown.map(s => s.o), (max(shown, s => s.o) ?? 0) * 1.12],
        ys: shown.map(s => s.d),
        league: { x: 0, y: 0 },
        guide: { kind: "sum" },
        inset: R + 2,
      },
    )

    const tip = (s: (typeof shown)[0]) =>
      `${s.row.name}, ${s.row.team}: ${signed(s.o)} offense, ${signed(s.d)} defense${s.row.votes ? `, ${s.row.votes} votes` : ""}`
    const dots = plot.append("g")
    // the rest first, so the named marks draw over them
    const rest = shown.filter(s => !s.row.votes && !snubs.has(s.row.id))
    for (const s of rest)
      dots
        .append("circle")
        .attr("cx", x(s.o))
        .attr("cy", y(s.d))
        .attr("r", r)
        .attr("fill", color.faint)
        .attr("fill-opacity", 0.45)
        .append("title")
        .text(tip(s))

    const named = shown.filter(s => s.row.votes || snubs.has(s.row.id))
    for (const s of named) {
      const c = dots
        .append("circle")
        .attr("cx", x(s.o))
        .attr("cy", y(s.d))
        .attr("r", R)
      if (made.has(s.row.id)) c.attr("fill", color.ink)
      else if (s.row.votes)
        c.attr("fill", color.bg)
          .attr("stroke", color.ink)
          .attr("stroke-width", 1.75)
      else c.attr("fill", color.muted)
      c.append("title").text(tip(s))
    }

    const text = (s: (typeof shown)[0]) =>
      s.row.votes ? `${last(s.row.name)} · ${s.row.votes}` : last(s.row.name)
    // Labeled in rounds: the team, then the snubs, the note's point, then
    // the rest of the votes. placeLabels gives every label a clear side
    // before it gives any a crowded one, whatever their priority, so in one
    // call a snub could take the side a team member needed. Each round
    // keeps off the labels and named dots of the rounds before it
    const labels = plot.append("g").attr("font-weight", type.label.weight)
    const labeled = new Set<string>()
    const taken = [...avoid]
    const rounds = [
      named.filter(s => made.has(s.row.id)),
      named.filter(s => snubs.has(s.row.id)),
      named.filter(s => !made.has(s.row.id) && !snubs.has(s.row.id)),
    ]
    for (const round of rounds) {
      const g = labels.append("g")
      for (const k of placeLabels(
        g.node()!,
        round.map(s => ({
          x: x(s.o),
          y: y(s.d),
          r: R,
          text: text(s),
          priority: s.row.votes * 1e3 + s.o + s.d,
          always: true,
          key: s.row.id,
        })),
        { width: plotW, height: plotH },
        {
          size: type.label.size,
          avoid: taken,
          dots: [
            ...rest.map(s => ({ x: x(s.o), y: y(s.d), r })),
            ...named
              .filter(s => !round.includes(s))
              .map(s => ({ x: x(s.o), y: y(s.d), r: R })),
          ],
        },
      ))
        labeled.add(k)
      // the round's labels, without their halos' spread
      for (const t of g.selectAll<SVGTextElement, unknown>("text").nodes()) {
        const b = t.getBBox()
        taken.push({ x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height })
      }
    }
    const marks: Mark[] = shown.map(s => ({
      key: s.row.id,
      x: x(s.o) + left,
      y: y(s.d) + top,
      r: named.includes(s) ? R : r,
      label: text(s),
      labeled: labeled.has(s.row.id),
      labelSize: type.label.size,
    }))
    return body(marks)
  },
}
