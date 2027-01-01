// A one-off for the note on the Celtics' opponents' three-point shooting
// (src/notes/2027-01-01-opp3.md): a row per team, each of its seasons since
// 2014–15 a dot at its opponents' 3P% less the league's, sorted by the
// average. Luck scatters a row's dots across zero; Boston's sit left of
// it. Frozen by scripts/freeze-opp3.mjs; see
// docs/plans/2027-01-01-opp3-note-design.md
import { scaleLinear, select } from "d3";
import { agate } from "../kit/frame";
import { sign } from "../kit/scatter";
import { logoUrl, nickname, teamName, teams } from "../kit/teams";
import { color, font, type } from "../kit/theme";
import type { Body, Mark, Tool } from "../kit/tool";
import frozen from "../notes/2027-01-01-opp3.json";

const defaults = {};
type P = typeof defaults;
type D = typeof frozen;

const [FIRST, NOW] = frozen.seasons;
const STAR = frozen.star;
const starColor = teams.get(STAR)!.colors[0];

// 2015 → "2014–15"
const seasonName = (s: number) => `${s - 1}–${String(s).slice(2)}`;
const signed = (v: number, d = 1) => {
  const t = Math.abs(v).toFixed(d);
  return Number(t) === 0 ? t : `${sign(v)}${t}`;
};
// "2026-12-31" → "December 31"
const day = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
  });

interface Row {
  team: string;
  seasons: D["teams"];
  avg: number;
  below: number;
}

function rowsOf(d: D): Row[] {
  const by = Map.groupBy(d.teams, (t) => t.team);
  return [...by]
    .map(([team, seasons]) => ({
      team,
      seasons,
      avg: seasons.reduce((s, t) => s + t.diff, 0) / seasons.length,
      below: seasons.filter((t) => t.diff < 0).length,
    }))
    .sort((a, b) => a.avg - b.avg);
}

export const opp3: Tool<P, D> = {
  id: "notes/2027-01-01-opp3",
  name: "Opponents' 3P%",
  defaults,

  async load() {
    return frozen;
  },

  controls() {
    return [];
  },

  describe(d) {
    return {
      title: "Isn't three-point percentage luck?",
      context: `Opponents' 3P% difference from average, from ${seasonName(FIRST)} to ${seasonName(NOW)}, through ${day(d.through)}`,
      team: STAR,
      legend: [
        { symbol: "dot", color: color.faint, text: "a season" },
        {
          symbol: "dot",
          color: color.faint,
          hollow: true,
          text: `${seasonName(NOW)} so far`,
        },
        { symbol: "tick", color: color.ink, text: "the team's average" },
      ],
      counts: `${d.teams.length} team-seasons`,
      source: "Data: NBA.com",
    };
  },

  render(node, d, _p, size): Body {
    const g = select(node);
    const W = size.width;
    const rows = rowsOf(d);

    // columns: logo and team, the strip, average, seasons below average
    const narrow = W < 560;
    const teamW = narrow ? 92 : 132;
    const avgW = 50;
    const belowW = narrow ? 50 : 100;
    const gap = 14;
    const stripX = teamW + gap;
    const stripW = W - stripX - gap - avgW - belowW;

    const head = 50;
    const rowH = size.height
      ? Math.max(12, (size.height - head - 8) / rows.length)
      : 21;
    const rowY = (i: number) => head + rowH * i + rowH / 2;
    const height = size.height ?? head + rowH * rows.length + 8;
    const bottom = rowY(rows.length - 1) + rowH / 2;

    const ext = Math.max(...d.teams.map((t) => Math.abs(t.diff)));
    const x = scaleLinear()
      .domain([-ext, ext])
      .nice()
      .range([stripX + 6, stripX + stripW - 6]);

    const heading = (hx: number, text: string, anchor = "start") =>
      g
        .append("text")
        .attr("x", hx)
        .attr("y", 14)
        .attr("text-anchor", anchor)
        .call(agate)
        .attr("fill", color.ink)
        .attr("font-weight", 700)
        .text(text);
    heading(stripX + avgW + gap + stripW, "Avg", "end");
    heading(W, narrow ? "Below" : "Below average", "end");
    // which side is which, over the strip's ends
    heading(x.range()[0], "← opponents shot worse");
    heading(x.range()[1], "better →", "end");

    // the grid, zero strongest
    const grid = g.append("g");
    for (const v of x.ticks(6)) {
      const zero = Math.abs(v) < 1e-9;
      grid
        .append("line")
        .attr("x1", x(v))
        .attr("x2", x(v))
        .attr("y1", head - 6)
        .attr("y2", bottom)
        .attr("stroke", zero ? color.zero : color.grid)
        .attr("stroke-width", zero ? 1.5 : 1);
      g.append("text")
        .attr("x", x(v))
        .attr("y", head - 12)
        .attr("text-anchor", "middle")
        .attr("font-size", type.tick.size - 2)
        .attr("fill", color.muted)
        .text(signed(v, 0));
    }

    const marks: Mark[] = [];
    const logo = Math.min(18, rowH - 4);
    const r = Math.min(4.5, rowH / 4.5);
    rows.forEach((row, i) => {
      const cy = rowY(i);
      const isStar = row.team === STAR;
      const ink = isStar ? starColor : color.faint;
      const gRow = g.append("g");
      gRow
        .append("line")
        .attr("x1", 0)
        .attr("x2", W)
        .attr("y1", cy + rowH / 2)
        .attr("y2", cy + rowH / 2)
        .attr("stroke", color.grid);
      gRow
        .append("image")
        .attr("href", logoUrl(row.team))
        .attr("y", cy - logo / 2)
        .attr("width", logo)
        .attr("height", logo);
      const text = (tx: number, t: string, anchor = "start") =>
        gRow
          .append("text")
          .attr("x", tx)
          .attr("y", cy + 5)
          .attr("text-anchor", anchor)
          .attr("font-family", font.head)
          .attr("font-size", Math.min(type.sub.size + 3, rowH - 4))
          .attr("font-weight", isStar ? 700 : 500)
          .attr("fill", color.ink)
          .text(t);
      const name = nickname(teamName(row.team));
      text(logo + 6, narrow ? row.team : name);
      text(stripX + stripW + gap + avgW, signed(row.avg), "end");
      text(W, `${row.below} of ${row.seasons.length}`, "end");

      // the seasons, the current one hollow
      for (const t of row.seasons) {
        const now = t.season === NOW;
        gRow
          .append("circle")
          .attr("cx", x(t.diff))
          .attr("cy", cy)
          .attr("r", r)
          .attr("fill", now ? color.bg : ink)
          .attr("fill-opacity", now || isStar ? 1 : 0.6)
          .attr("stroke", now ? ink : "none")
          .attr("stroke-width", 1.5)
          .append("title")
          .text(
            `${seasonName(t.season)} ${name}: opponents ${t.pct.toFixed(1)}%, ${signed(t.diff)} (#${t.rank})`,
          );
        marks.push({
          key: `${row.team}:${t.season}`,
          x: x(t.diff),
          y: cy,
          r,
          label: `${seasonName(t.season)} ${signed(t.diff)}`,
        });
      }
      // the average, a tick across the row
      gRow
        .append("line")
        .attr("x1", x(row.avg))
        .attr("x2", x(row.avg))
        .attr("y1", cy - rowH * 0.4)
        .attr("y2", cy + rowH * 0.4)
        .attr("stroke", color.ink)
        .attr("stroke-width", 2.5);
    });

    return {
      height,
      marks,
      invert(px, py) {
        if (px < 0 || px > W || py < 0 || py > height) return undefined;
        return { fx: +(px / W).toFixed(4), fy: +(py / height).toFixed(4) };
      },
      project(pos) {
        const { fx, fy } = pos as { fx: number; fy: number };
        return [fx * W, fy * height];
      },
    };
  },
};
