// A one-off for the note on offensive fouls
// (src/notes/2027-01-01-offensive-fouls.md): every team's offensive fouls
// drawn, its opponents' per 100 of their possessions, against committed,
// per 100 of its own, with the diagonals its margin. Who drew a foul isn't
// in the play-by-play, so it's teams only. Frozen by
// scripts/freeze-offfouls.mjs
import { placeLogos } from "../kit/labels"
import { scatterPlot, sign } from "../kit/scatter"
import { logoUrl, teams } from "../kit/teams"
import { color } from "../kit/theme"
import type { Body, Mark, Tool } from "../kit/tool"
import frozen from "../notes/2027-01-01-offensive-fouls.json"

const defaults = {}
type P = typeof defaults
type D = typeof frozen

// 2027 → "2026–27"
const seasonName = (s: number) => `${s - 1}–${String(s).slice(2)}`
// "2026-12-21" → "December 21"
const day = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
  })
const fmt = (v: number) => v.toFixed(1)

export const offfouls: Tool<P, D> = {
  id: "notes/2027-01-01-offensive-fouls",
  name: "Offensive fouls",
  defaults,

  async load() {
    return frozen
  },

  controls() {
    return []
  },

  describe(d) {
    return {
      title: "Offensive fouls",
      context: `Offensive fouls and charges per 100 possessions in the ${seasonName(d.season)} regular season, through ${day(d.through)}`,
      legend: [
        {
          symbol: "dash",
          color: color.muted,
          text: `league average: ${fmt(d.league)}`,
        },
        {
          symbol: "line",
          color: color.faint,
          text: "diagonals: drawn − committed",
        },
      ],
      counts: `${Math.max(...d.teams.map(t => t.games))} games`,
      source: "Data: NBA.com",
    }
  },

  render(node, d, _p, size): Body {
    const logo = Math.round(Math.max(22, Math.min(32, size.width / 26)))
    const r = 3.5
    const { plot, x, y, plotW, plotH, left, top, body } = scatterPlot(node, {
      size,
      x: { title: "Offensive fouls drawn per 100 opponent possessions" },
      y: {
        title: "Offensive fouls committed per 100 possessions",
        reverse: true,
      },
      xs: d.teams.map(t => t.drawn100),
      ys: d.teams.map(t => t.committed100),
      league: { x: d.league, y: d.league },
      guide: { kind: "diff", name: c => `${sign(c)}${Math.abs(c)}` },
      corners: ["Commits few", "Both", "Neither", "Draws many"],
      inset: logo / 2,
    })

    const dots = d.teams.map(t => ({
      key: t.abbrev,
      x: x(t.drawn100),
      y: y(t.committed100),
      r,
    }))
    const at = placeLogos(dots, { width: plotW, height: plotH }, logo)

    // leaders from a moved logo back to its dot, ending at the logo's edge
    const leaders = plot
      .append("g")
      .attr("stroke", color.muted)
      .attr("stroke-width", 1)
    const logos = plot.append("g")
    const marks: Mark[] = []
    for (const [i, t] of d.teams.entries()) {
      const dot = dots[i]
      const [cx, cy] = at.get(t.abbrev)!
      const [dx, dy] = [dot.x - cx, dot.y - cy]
      if (Math.hypot(dx, dy) > logo / 2) {
        const k = Math.min(
          1,
          ((logo / 2) * 0.8) / Math.abs(dx || 1e-9),
          ((logo / 2) * 0.8) / Math.abs(dy || 1e-9),
        )
        leaders
          .append("line")
          .attr("x1", dot.x)
          .attr("y1", dot.y)
          .attr("x2", cx + dx * k)
          .attr("y2", cy + dy * k)
        const [fill, stroke] = teams.get(t.abbrev)?.colors ?? []
        plot
          .insert("circle", () => logos.node())
          .attr("cx", dot.x)
          .attr("cy", dot.y)
          .attr("r", r)
          .attr("fill", fill ?? color.ink)
          .attr("stroke", stroke ?? color.bg)
          .attr("stroke-width", 1)
      }
      logos
        .append("image")
        .attr("href", logoUrl(t.abbrev, d.season))
        .attr("x", cx - logo / 2)
        .attr("y", cy - logo / 2)
        .attr("width", logo)
        .attr("height", logo)
        .append("title")
        .text(
          `${t.name}\n${fmt(t.drawn100)} drawn (${t.drawn}, ${t.drawnCharges} charges) · ${fmt(t.committed100)} committed (${t.committed}, ${t.charges} charges) · ${t.games} games`,
        )
      marks.push({
        key: t.abbrev,
        x: cx + left,
        y: cy + top,
        r: logo / 2,
        label: t.abbrev,
        labelSize: 12.5,
      })
    }
    return body(marks)
  },
}
