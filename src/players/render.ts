// The players page as plain DOM: the question controls (season, day,
// team, a name search) and the table, sortable by any number. Data:
// load.ts. Design: docs/plans/2026-11-18-players-design.md
import { hasAll, squash, terms } from "../kit/match"
import { logoUrl, teamName } from "../kit/teams"
import { el, signed } from "../team/render"
import { QUALIFY, type Player, type Season, type Since } from "./load"

export interface State {
  season: number
  // YYYY-MM-DD, one of the season's days
  date: string
  // what the change column measures from
  since: Since
  // a team's abbreviation, or "" for every team
  team: string
  sort: SortKey
  // "desc", best first, or "asc", a second click on the column's head
  order: "desc" | "asc"
  q: string
}

const dash = "—"
const fixed = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : dash)
const sign = (v: number) =>
  !Number.isFinite(v) || Math.abs(v) < 0.05 ? "" : v > 0 ? "pos" : "neg"
export const fmtSeason = (s: number) => `${s - 1}–${String(s).slice(2)}`
export const fmtDay = (d: string, year = false, weekday = !year) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: weekday ? "short" : undefined,
    month: "short",
    day: "numeric",
    year: year ? "numeric" : undefined,
  })

type Group = "role" | "rating" | "source"
interface Col {
  key: SortKey
  label: string
  title: string
  group: Group
  value: (p: Player) => number
  text: (p: Player) => string
  // a signed value, colored by its sign (which it also prints)
  signed?: boolean
  // a box-score rate: sorted by it, the players who qualify come first
  rate?: boolean
}

export type SortKey =
  | "gp"
  | "mpg"
  | "ppg"
  | "usg"
  | "ts"
  | "off"
  | "def"
  | "net"
  | "delta"
  | "prior"
  | "beyond"

export const cols: Col[] = [
  {
    key: "off",
    label: "Off",
    title: "Offense: points per 100 possessions better than average",
    group: "rating",
    value: p => p.off,
    text: p => signed(p.off),
    signed: true,
  },
  {
    key: "def",
    label: "Def",
    title:
      "Defense: points per 100 possessions better than average, positive is good",
    group: "rating",
    value: p => p.def,
    text: p => signed(p.def),
    signed: true,
  },
  {
    key: "net",
    label: "Total",
    title:
      "Offense plus defense: points per 100 possessions better than average",
    group: "rating",
    value: p => p.net,
    text: p => signed(p.net),
    signed: true,
  },
  {
    key: "delta",
    // its head names the day it's measured from; see table
    label: "Change",
    title: "How much his total has moved since the day in its head",
    group: "rating",
    value: p => p.delta,
    text: p => signed(p.delta),
    signed: true,
  },
  {
    key: "prior",
    label: "Box score",
    title:
      "What his box score alone says, offense plus defense: the prior yarapm pulls his ratings toward",
    group: "source",
    value: p => p.prior,
    text: p => signed(p.prior),
    signed: true,
  },
  {
    key: "beyond",
    label: "Beyond box",
    title:
      "What the lineup data adds to his box score: his total minus his box score. High for players whose impact the box score misses",
    group: "source",
    value: p => p.net - p.prior,
    text: p => signed(p.net - p.prior),
    signed: true,
  },
  {
    key: "gp",
    label: "GP",
    title: "Games played this regular season, before the day",
    group: "role",
    value: p => p.gp,
    text: p => (p.gp ? String(p.gp) : dash),
  },
  {
    key: "mpg",
    rate: true,
    label: "Min",
    title: "Minutes a game",
    group: "role",
    value: p => p.mpg,
    text: p => fixed(p.mpg),
  },
  {
    key: "ppg",
    rate: true,
    label: "Pts",
    title: "Points a game",
    group: "role",
    value: p => p.ppg,
    text: p => fixed(p.ppg),
  },
  {
    key: "usg",
    rate: true,
    label: "Usg%",
    title:
      "Usage: the share of his team's plays he finishes with a shot, free throws or a turnover while he's on the floor",
    group: "role",
    value: p => p.usg,
    text: p => fixed(p.usg),
  },
  {
    key: "ts",
    rate: true,
    label: "TS%",
    title:
      "True shooting: points per shot, counting free throws, as a percentage",
    group: "role",
    value: p => p.ts,
    text: p => fixed(p.ts),
  },
]
const groups: { key: Group; label: string }[] = [
  { key: "rating", label: "yarapm" },
  { key: "source", label: "Components" },
  { key: "role", label: "Role" },
]
export const sortKeys = new Set<string>(cols.map(c => c.key))
// the first column of each group, which opens with a rule
const opens = (c: Col) => cols.find(x => x.group === c.group) === c

// the rows the view shows: its team's, matching its search, by its column
// in its order, with no value last either way. Sorted by a box-score rate,
// the players who qualify come first, in either order; `unqualified` is
// where the rest start, or -1
export function rows(all: Player[], s: State) {
  const col = cols.find(c => c.key === s.sort)!
  const ts = terms(s.q)
  const dir = s.order === "asc" ? -1 : 1
  const shown = all
    .filter(p => !s.team || p.team === s.team)
    .filter(p => !ts.length || hasAll(squash(p.name), ts))
    .sort((a, b) => {
      if (col.rate && a.qualified !== b.qualified)
        return +b.qualified - +a.qualified
      const [va, vb] = [col.value(a), col.value(b)]
      const [fa, fb] = [Number.isFinite(va), Number.isFinite(vb)]
      if (fa !== fb) return +fb - +fa
      return (fa ? dir * (vb - va) : 0) || b.net - a.net
    })
  return {
    shown,
    unqualified: col.rate ? shown.findIndex(p => !p.qualified) : -1,
  }
}

// --- the controls: season, day, change since, team, search

const sinceNames: Record<Since, string> = {
  week: "A week ago",
  month: "A month ago",
  start: "Opening night",
}

export interface Controls {
  node: HTMLElement
  // set the controls to a season's choices and the state's values
  update(season: Season, seasons: number[], s: State): void
}

// a control under its agate label
const field = (label: string, ...input: Node[]) =>
  el("label", { className: "field" }, el("span", {}, label), ...input)

export function controls(on: (change: Partial<State>) => void): Controls {
  const season: HTMLSelectElement = document.createElement("select")
  season.name = "season"
  season.addEventListener("change", () =>
    on({ season: +season.value, date: "" }),
  )

  // a day of the season: one it doesn't rate (the All-Star break) shows
  // the last one before it
  const day: HTMLInputElement = document.createElement("input")
  Object.assign(day, { type: "date", name: "date", required: true })
  day.addEventListener("change", () => {
    if (day.value) on({ date: day.value })
  })

  const since: HTMLSelectElement = document.createElement("select")
  since.name = "since"
  since.append(
    ...Object.entries(sinceNames).map(([value, label]) =>
      el("option", { value }, label),
    ),
  )
  since.addEventListener("change", () => on({ since: since.value as Since }))

  const team: HTMLSelectElement = document.createElement("select")
  team.name = "team"
  team.addEventListener("change", () => on({ team: team.value }))

  const q: HTMLInputElement = document.createElement("input")
  Object.assign(q, {
    type: "search",
    name: "q",
    placeholder: "Name",
    autocomplete: "off",
  })
  q.addEventListener("input", () => on({ q: q.value }))

  const node: HTMLFormElement = el(
    "form",
    { className: "player-controls" },
    field("Season", season),
    field("Day", day),
    field("Change since", since),
    field("Team", team),
    field("Search", q),
  )
  node.addEventListener("submit", e => e.preventDefault())

  return {
    node,
    update(data, seasons, s) {
      season.replaceChildren(
        ...seasons.map(n =>
          el(
            "option",
            { value: String(n), selected: n === s.season },
            fmtSeason(n),
          ),
        ),
      )
      day.min = data.days[0]
      day.max = data.days.at(-1)!
      day.value = s.date
      since.value = s.since
      team.replaceChildren(
        el("option", { value: "", selected: !s.team }, "Every team"),
        ...data.teams.map(t =>
          el(
            "option",
            { value: t.abbrev, selected: t.abbrev === s.team },
            t.name,
          ),
        ),
      )
      if (q.value !== s.q) q.value = s.q
    },
  }
}

// --- the table

const base = import.meta.env.BASE_URL.replace(/\/?$/, "/")

// his team's logo, linking to its page: the team without a column of caps
// abbreviations, and on a phone it stays with the name as the numbers
// scroll. data-team is for scripts/players-check.mjs
function teamLogo(team: string) {
  if (!team) return ""
  const name = teamName(team)
  const img = el("img", {
    src: logoUrl(team),
    alt: name,
    width: 16,
    height: 16,
    loading: "lazy",
  })
  img.dataset.team = team
  return el(
    "a",
    { href: `${base}team?team=${team}`, className: "logo", title: name },
    img,
  )
}

function playerCell(p: Player, season: number) {
  const meta = [p.position, Number.isFinite(p.age) ? String(p.age) : ""]
    .filter(Boolean)
    .join(" · ")
  return el(
    "th",
    { scope: "row", className: "name" },
    teamLogo(p.team),
    el(
      "a",
      {
        href: `${base}player?id=${p.player_id}&season=${season}`,
        className: "player",
        title: `${p.name}'s page: his career, his yarapm by age, his games`,
      },
      p.name,
    ),
    meta ? el("small", {}, ` ${meta}`) : "",
  )
}

// The sorted column's bar, from zero: the number the table is about gets
// one. The track runs from the day's lowest value to its highest, among
// every player rated that day whatever the filter, so a team's players
// read against the league; zero sits where that range puts it. A box-score
// rate's range is the qualified players', and the rest are clipped to it
type Range = { lo: number; hi: number }
const pct = (v: number, r: Range) =>
  Math.min(100, Math.max(0, (100 * (v - r.lo)) / (r.hi - r.lo)))
function rangeOf(all: Player[], c: Col): Range {
  const vs = all
    .filter(p => !c.rate || p.qualified)
    // the total's bars are offense and defense
    .flatMap(p => (c.key === "net" ? [p.off, p.def] : [c.value(p)]))
    .filter(Number.isFinite)
  const floor = c.signed ? 1 : 0
  const lo = Math.min(-floor, ...vs)
  const hi = Math.max(floor, ...vs)
  return { lo, hi: hi > lo ? hi : lo + 1 }
}
// The bars carry the table's color: a signed value's is blue or red, a
// count's gray. The numbers are ink, with their signs: colored too, the top
// of a list sorted best first was a sea of blue that said nothing the
// order and the bars didn't. Sorted by the total, the bar is a pair,
// offense over defense, so +4.5 from defense reads apart from +4.5 from
// offense
function fill(v: number, r: Range, signedValue: boolean) {
  const f = el("span", {
    className: `fill ${signedValue ? sign(v) : "count"}`,
  })
  const [a, b] = [pct(0, r), pct(Number.isFinite(v) ? v : 0, r)]
  f.style.left = `${Math.min(a, b)}%`
  f.style.width = `${Math.abs(b - a)}%`
  return f
}
function bar(fills: HTMLElement[], r: Range) {
  const track = el(
    "span",
    { className: fills.length > 1 ? "track pair" : "track" },
    ...fills,
  )
  track.style.setProperty("--zero", `${pct(0, r)}%`)
  return el("td", { className: "bar", ariaHidden: "true" }, track)
}

// how often the column heads repeat on a narrow screen
const REPEAT = 50

// `from` is the day the change column measures from, if there is one
export function table(
  all: Player[],
  s: State,
  from: string | undefined,
  onSort: (k: SortKey) => void,
) {
  const { shown, unqualified } = rows(all, s)
  const sorted = cols.find(c => c.key === s.sort)!
  const range = rangeOf(all, sorted)
  const paired = sorted.key === "net"
  const head = (c: Col) => {
    const on = c.key === s.sort
    const asc = on && s.order === "asc"
    const b = el(
      "button",
      {
        type: "button",
        title: on
          ? `${c.title}. Click to sort ${asc ? "highest" : "lowest"} first`
          : `${c.title}. Click to sort by it`,
      },
      c.key === "delta" && from
        ? `Since ${fmtDay(from, false, false)}`
        : c.label,
      on ? (asc ? " ▲" : " ▼") : "",
    )
    b.addEventListener("click", () => onSort(c.key))
    const th = el(
      "th",
      {
        scope: "col",
        className: [
          opens(c) ? "opens" : "",
          on ? "sorted" : "",
          on && !paired ? "with-bar" : "",
        ]
          .filter(Boolean)
          .join(" "),
        ...(on ? { ariaSort: asc ? "ascending" : "descending" } : {}),
        // the sorted column's head spans its number and its bar, so they
        // read as one column; a pair's head is its own, naming its order
        colSpan: on && !paired ? 2 : 1,
      },
      b,
    )
    return on && paired
      ? [
          th,
          el(
            "th",
            { scope: "col", className: "pair-head", ariaHidden: "true" },
            el("span", {}, "Off"),
            el("span", {}, "Def"),
          ),
        ]
      : [th]
  }
  const playerRows = shown.map(p =>
    el(
      "tr",
      {},
      el("td", { className: "rank" }, String(p.rank)),
      playerCell(p, s.season),
      ...cols.flatMap(c => {
        const cls = [
          "num",
          `k-${c.key}`,
          `g-${c.group}`,
          opens(c) ? "opens" : "",
          c.key === s.sort ? "sorted" : "",
        ]
        const td = el(
          "td",
          { className: cls.filter(Boolean).join(" ") },
          c.text(p),
        )
        if (c !== sorted) return [td]
        const fills = paired
          ? [fill(p.off, range, true), fill(p.def, range, true)]
          : [fill(c.value(p), range, Boolean(c.signed))]
        return [td, bar(fills, range)]
      }),
    ),
  )
  const colsRow = el(
    "tr",
    { className: "cols" },
    el(
      "th",
      {
        scope: "col",
        className: "rank",
        title: "Rank by total among every player rated that day",
      },
      "#",
    ),
    el("th", { scope: "col", className: "name" }, "Player"),
    ...cols.flatMap(head),
  )
  // the column heads again, every REPEAT players, for a screen too narrow
  // for the head to stick (see global.css): labels, not sort buttons, and
  // hidden from screen readers, which have the real head
  const repeat = () => {
    const tr = colsRow.cloneNode(true) as HTMLTableRowElement
    tr.className = "cols repeat"
    tr.ariaHidden = "true"
    for (const b of tr.querySelectorAll("button"))
      b.replaceWith(b.textContent ?? "")
    for (const th of tr.querySelectorAll("th"))
      for (const a of ["scope", "aria-sort", "title"]) th.removeAttribute(a)
    return tr
  }
  const body: HTMLTableRowElement[] = []
  for (const [i, tr] of playerRows.entries()) {
    if (i > 0 && i % REPEAT === 0) body.push(repeat())
    // the rule above the players who don't qualify, saying why they're there
    if (i === unqualified)
      body.push(
        el(
          "tr",
          { className: "unqualified" },
          el(
            "td",
            { colSpan: cols.length + 3 },
            `Not qualified: under ${QUALIFY.mpg} minutes a game, or under a quarter of the season's games`,
          ),
        ),
      )
    body.push(tr)
  }
  if (!shown.length)
    body.push(
      el(
        "tr",
        {},
        el(
          "td",
          { colSpan: cols.length + 3, className: "none" },
          "No players match.",
        ),
      ),
    )

  return el(
    "div",
    { className: "scroll" },
    el(
      "table",
      { className: "players" },
      el(
        "thead",
        {},
        el(
          "tr",
          { className: "groups" },
          el("td", { colSpan: 2 }),
          ...groups.map(g =>
            el(
              "th",
              {
                scope: "colgroup",
                // and the bar, in the group of the sorted column
                colSpan:
                  cols.filter(c => c.group === g.key).length +
                  (g.key === sorted.group ? 1 : 0),
              },
              g.label,
            ),
          ),
        ),
        colsRow,
      ),
      el("tbody", {}, ...body),
    ),
  )
}
