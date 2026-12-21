// The players page's filters (#43): experience, position, age, playing
// time and a range on any column, in a panel that slides in from the
// right, over the Role columns, so the names and ratings stay in sight as
// the table filters live. Opened from the status line, which says what's
// on. Design: docs/plans/2026-12-21-players-filters-design.md
import { el, signed } from "../team/render"
import type { Player } from "./load"

// a range's ends; null is no limit
type Bounds = [number | null, number | null]

export interface Filters {
  // experience buckets: 1 a rookie, 2 his 2nd or 3rd year, 4 4+ years
  exp: number[]
  // G, F, C: a player matches if any part of his position ("F-C") is in it
  pos: string[]
  ranges: Partial<Record<RangeKey, Bounds>>
}

export const noFilters = (): Filters => ({ exp: [], pos: [], ranges: {} })

interface Range {
  // its URL key, the table's column key where it has one
  key: string
  label: string
  value: (p: Player) => number
  // a rating, printed with its sign
  signed?: boolean
  step: number
}

export const ranges = [
  { key: "age", label: "Age", value: p => p.age, step: 1 },
  { key: "gp", label: "GP", value: p => p.gp, step: 1 },
  { key: "mpg", label: "Min", value: p => p.mpg, step: 1 },
  { key: "off", label: "Off", value: p => p.off, signed: true, step: 0.5 },
  { key: "def", label: "Def", value: p => p.def, signed: true, step: 0.5 },
  { key: "net", label: "Total", value: p => p.net, signed: true, step: 0.5 },
  {
    key: "delta",
    label: "Change",
    value: p => p.delta,
    signed: true,
    step: 0.1,
  },
  {
    key: "prior",
    label: "Box score",
    value: p => p.prior,
    signed: true,
    step: 0.5,
  },
  {
    key: "beyond",
    label: "Beyond box",
    value: p => p.net - p.prior,
    signed: true,
    step: 0.5,
  },
  { key: "ppg", label: "Pts", value: p => p.ppg, step: 1 },
  { key: "usg", label: "Usg%", value: p => p.usg, step: 1 },
  { key: "ts", label: "TS%", value: p => p.ts, step: 1 },
] as const satisfies Range[]
export type RangeKey = (typeof ranges)[number]["key"]

const sections: { label: string; keys: RangeKey[] }[] = [
  // and experience and position, as rows of checkboxes
  { label: "Player", keys: ["age"] },
  { label: "Playing time", keys: ["gp", "mpg"] },
  { label: "yarapm", keys: ["off", "def", "net", "delta"] },
  { label: "Components", keys: ["prior", "beyond"] },
  { label: "Role", keys: ["ppg", "usg", "ts"] },
]

const expNames: Record<number, string> = {
  1: "Rookies",
  2: "2nd–3rd year",
  4: "4+ years",
}
// the panel's, short enough to share a row
const expShort: Record<number, string> = { 1: "Rookie", 2: "2–3", 4: "4+" }
const expKeys = [1, 2, 4]
const positions = ["G", "F", "C"]

const bucket = (years: number) => (years >= 4 ? 4 : years >= 2 ? 2 : 1)

// what the season's data can filter by: experience needs nba_data's
// first_season (nba_data#125), position its daily rosters (2027 on)
export interface Has {
  experience: boolean
  position: boolean
}

// the filters that apply to a season: one its data can't answer is left
// out, not matched against nothing
export function active(f: Filters, has: Has): Filters {
  return {
    exp: has.experience ? f.exp : [],
    pos: has.position ? f.pos : [],
    ranges: f.ranges,
  }
}

export function count(f: Filters) {
  return (
    (f.exp.length ? 1 : 0) +
    (f.pos.length ? 1 : 0) +
    Object.keys(f.ranges).length
  )
}

// whether a player passes: a range on a column he has no value for (true
// shooting without a shot) leaves him out
export function matches(p: Player, f: Filters) {
  if (
    f.exp.length &&
    !(Number.isFinite(p.years) && f.exp.includes(bucket(p.years)))
  )
    return false
  if (f.pos.length && !p.position.split("-").some(x => f.pos.includes(x)))
    return false
  for (const r of ranges) {
    const b = f.ranges[r.key]
    if (!b) continue
    const v = r.value(p)
    if (!Number.isFinite(v)) return false
    if (b[0] !== null && v < b[0]) return false
    if (b[1] !== null && v > b[1]) return false
  }
  return true
}

// --- the URL: exp=1,2  pos=G,C  age=,25 (no minimum)  mpg=15 (a minimum)

const num = (s: string) => {
  const t = s.trim().replace("−", "-")
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

export function parse(q: URLSearchParams): Filters {
  const list = (k: string) => (q.get(k) ?? "").split(",").filter(Boolean)
  const f = noFilters()
  f.exp = list("exp")
    .map(Number)
    .filter(n => expKeys.includes(n))
  f.pos = list("pos")
    .map(s => s.toUpperCase())
    .filter(s => positions.includes(s))
  for (const r of ranges) {
    const v = q.get(r.key)
    if (v === null) continue
    const [lo, hi] = v.split(",")
    const b: Bounds = [num(lo ?? ""), num(hi ?? "")]
    if (b[0] !== null || b[1] !== null) f.ranges[r.key] = b
  }
  return f
}

export function write(f: Filters, out: URLSearchParams) {
  if (f.exp.length) out.set("exp", f.exp.join(","))
  if (f.pos.length) out.set("pos", f.pos.join(","))
  for (const r of ranges) {
    const b = f.ranges[r.key]
    if (!b) continue
    out.set(r.key, b[1] === null ? String(b[0]) : `${b[0] ?? ""},${b[1]}`)
  }
}

// --- in words, for the status line: "Rookies · Beyond box ≥ +1.0"

const show = (r: Range, v: number) =>
  r.signed ? signed(v) : String(v).replace("-", "−")

export function describe(f: Filters): string[] {
  const out: string[] = []
  if (f.exp.length) out.push(f.exp.map(e => expNames[e]).join(" or "))
  if (f.pos.length) out.push(f.pos.join(" or "))
  for (const r of ranges as readonly Range[]) {
    const b = f.ranges[r.key as RangeKey]
    if (!b) continue
    const [lo, hi] = b
    out.push(
      lo !== null && hi !== null
        ? `${r.label} ${show(r, lo)} to ${show(r, hi)}`
        : lo !== null
          ? `${r.label} ≥ ${show(r, lo)}`
          : `${r.label} ≤ ${show(r, hi!)}`,
    )
  }
  return out
}

// --- the panel

export interface Panel {
  node: HTMLElement
  open(): void
  close(): void
  readonly isOpen: boolean
  // set the inputs to the state, show what the season can filter by, and
  // the count
  update(
    f: Filters,
    has: Has,
    shown: number,
    total: number,
    all: Player[],
  ): void
}

// a row of checkboxes after its name
const checkRow = (label: string, boxes: HTMLLabelElement[]) => {
  const row = document.createElement("div")
  row.className = "checks"
  row.role = "group"
  row.ariaLabel = label
  row.append(el("span", { className: "label" }, label), ...boxes)
  return row
}

// The box-score rates' tracks run over the players who qualify for them
// (see QUALIFY in load.ts): 4 points in 3 minutes is a usage of 60, and
// would squeeze everyone else into a corner of the track
const qualifiedOnly = new Set<RangeKey>(["ppg", "usg", "ts"])

const decimals = (step: number) => (String(step).split(".")[1] ?? "").length

interface Slider {
  row: HTMLElement
  read(): Bounds
  // set the thumbs to a filter, over the day's league
  update(b: Bounds | undefined, all: Player[]): void
}

function slider(r: Range, changed: () => void): Slider {
  const out = el("output", { className: "value" })
  const track = el("div", { className: "dual" })
  const ends = ["at least", "at most"].map((what, n) => {
    const i = document.createElement("input")
    Object.assign(i, {
      type: "range",
      name: `${r.key}-${n ? "max" : "min"}`,
      step: String(r.step),
    })
    i.ariaLabel = `${r.label}, ${what}`
    i.addEventListener("input", () => {
      paint()
      changed()
    })
    track.append(i)
    return i
  })
  const row = el(
    "div",
    { className: "slider" },
    el("span", { className: "label" }, r.label),
    out,
    track,
  )

  // the track's ends: the day's lowest and highest, to the step
  let lo = 0
  let hi = 0
  const round = (v: number) => Number(v.toFixed(decimals(r.step)))
  const pct = (v: number) => (hi > lo ? (100 * (v - lo)) / (hi - lo) : 0)
  const thumbs = () => ends.map(i => Number(i.value)).sort((a, b) => a - b)
  // the ink between the thumbs, and each thumb's value in words
  function paint() {
    const [a, b] = thumbs()
    track.style.setProperty("--lo", `${pct(a)}%`)
    track.style.setProperty("--hi", `${pct(b)}%`)
    for (const i of ends) {
      const v = Number(i.value)
      i.ariaValueText = v === lo || v === hi ? "no limit" : show(r, v)
    }
  }

  return {
    row,
    read() {
      const [a, b] = thumbs()
      return [a > lo ? round(a) : null, b < hi ? round(b) : null]
    },
    update(b, all) {
      const pool = qualifiedOnly.has(r.key as RangeKey)
        ? all.filter(p => p.qualified)
        : all
      const vs = (pool.length ? pool : all).map(r.value).filter(Number.isFinite)
      lo = vs.length ? round(Math.floor(Math.min(...vs) / r.step) * r.step) : 0
      hi = vs.length ? round(Math.ceil(Math.max(...vs) / r.step) * r.step) : 0
      const clamp = (v: number) => Math.min(hi, Math.max(lo, v))
      for (const i of ends)
        Object.assign(i, {
          min: String(lo),
          max: String(hi),
          disabled: hi <= lo,
        })
      // the thumbs already say it: leave them be, or a thumb dragged past
      // the other would jump back under the pointer
      const [x0, y0] = this.read()
      if (x0 !== (b?.[0] ?? null) || y0 !== (b?.[1] ?? null))
        ends.forEach((i, n) => {
          // a limit the day's league doesn't reach sits at the end, and
          // still holds
          i.value = String(clamp(b?.[n] ?? (n ? hi : lo)))
        })
      const [x, y] = b ?? [null, null]
      out.value =
        x !== null && y !== null
          ? `${show(r, x)} to ${show(r, y)}`
          : x !== null
            ? `≥ ${show(r, x)}`
            : y !== null
              ? `≤ ${show(r, y)}`
              : "Any"
      row.classList.toggle("on", !!b)
      paint()
    },
  }
}

export function panel(
  on: (f: Filters) => void,
  opener: () => HTMLElement,
): Panel {
  const checks = (
    name: string,
    keys: (string | number)[],
    label: (k: any) => string,
  ): HTMLLabelElement[] =>
    keys.map(k => {
      const box = document.createElement("input")
      Object.assign(box, { type: "checkbox", name, value: String(k) })
      box.addEventListener("change", changed)
      const l: HTMLLabelElement = el("label", { className: "check" })
      l.append(box, ` ${label(k)}`)
      return l
    })

  const exp = checkRow(
    "Experience",
    checks("exp", expKeys, k => expShort[k]),
  )
  const pos = checkRow(
    "Position",
    checks("pos", positions, k => k),
  )

  // a range's slider: two thumbs
  // over the day's league from its lowest to its highest. A thumb at its
  // end is no limit
  const sliders = new Map<RangeKey, Slider>()
  const groups = sections.map(sec =>
    el(
      "fieldset",
      { className: "group" },
      el("legend", {}, sec.label),
      ...(sec.label === "Player" ? [exp, pos] : []),
      ...sec.keys.map(k => {
        const sl = slider(ranges.find(x => x.key === k)! as Range, changed)
        sliders.set(k, sl)
        return sl.row
      }),
    ),
  )

  const counted = el("p", { className: "count" })
  const shownBtn = el("button", { type: "button", className: "done" })
  shownBtn.addEventListener("click", () => p.close())
  const clear = el(
    "button",
    { type: "button", className: "clear" },
    "Clear all",
  )
  clear.addEventListener("click", () => on(noFilters()))
  const x = el(
    "button",
    { type: "button", className: "x", title: "Close" },
    "×",
  )
  x.ariaLabel = "Close the filters"
  x.addEventListener("click", () => p.close())

  const node = el(
    "aside",
    { className: "filters", id: "filters", inert: true },
    el("div", { className: "filters-head" }, el("h2", {}, "Filters"), x),
    counted,
    ...groups,
    el("div", { className: "filters-foot" }, clear, shownBtn),
  )
  node.role = "dialog"
  node.ariaLabel = "Filters"

  const ticked = (name: string) =>
    [
      ...node.querySelectorAll<HTMLInputElement>(`input[name=${name}]:checked`),
    ].map(i => i.value)
  // the inputs as filters
  function read(): Filters {
    const f = noFilters()
    f.exp = ticked("exp").map(Number)
    f.pos = ticked("pos")
    for (const [k, sl] of sliders) {
      const b = sl.read()
      if (b[0] !== null || b[1] !== null) f.ranges[k] = b
    }
    return f
  }
  // a dragged thumb fires input events faster than the table redraws:
  // once a frame
  let pending = 0
  function changed() {
    if (!pending)
      pending = requestAnimationFrame(() => {
        pending = 0
        on(read())
      })
  }

  const outside = (e: PointerEvent) => {
    const t = e.target as Node
    if (!node.contains(t) && !opener().contains(t)) p.close()
  }
  const esc = (e: KeyboardEvent) => {
    if (e.key === "Escape") p.close()
  }

  const p: Panel = {
    node,
    get isOpen() {
      return node.classList.contains("open")
    },
    open() {
      node.inert = false
      node.classList.add("open")
      opener().ariaExpanded = "true"
      document.addEventListener("pointerdown", outside)
      document.addEventListener("keydown", esc)
      // the close button, not an input: on a phone that opens the keyboard
      x.focus({ preventScroll: true })
    },
    close() {
      if (!p.isOpen) return
      node.classList.remove("open")
      node.inert = true
      opener().ariaExpanded = "false"
      document.removeEventListener("pointerdown", outside)
      document.removeEventListener("keydown", esc)
      if (node.contains(document.activeElement))
        opener().focus({ preventScroll: true })
    },
    update(f, has, shown, total, all) {
      exp.hidden = !has.experience
      pos.hidden = !has.position
      for (const b of node.querySelectorAll<HTMLInputElement>(
        "input[type=checkbox]",
      ))
        b.checked = (b.name === "exp" ? f.exp.map(String) : f.pos).includes(
          b.value,
        )
      for (const [k, sl] of sliders) sl.update(f.ranges[k], all)
      counted.textContent =
        shown === total ? `${total} players` : `${shown} of ${total} players`
      shownBtn.textContent = `Show ${shown} players`
    },
  }
  return p
}
