// Checks the players page in a browser: at desktop and phone widths,
// sorting, the team filter, the search, the day slider, a past season, a
// day it doesn't rate and yarapm missing. Needs the dev server; an agent
// runs it as
//
//   node scripts/with-dev.mjs node scripts/players-check.mjs
//
// Saves the first screen of each width to shots/players-<width>.png and
// one team's table to shots/players-team.png, and exits 1 if a check fails
import { chromium } from "playwright"
import fs from "node:fs"

const server = process.env.SHOT_SERVER ?? "http://localhost:4321/nba/"
fs.mkdirSync("shots", { recursive: true })

// Chromium ignores proxy env vars on macOS and drops credentials in a proxy
// URL, so pass them apart
const proxy = process.env.HTTPS_PROXY && new URL(process.env.HTTPS_PROXY)
const browser = await chromium.launch(
  proxy
    ? {
        proxy: {
          server: `${proxy.protocol}//${proxy.host}`,
          username: decodeURIComponent(proxy.username),
          password: decodeURIComponent(proxy.password),
        },
      }
    : {},
)

let failed = 0
function check(ok, what) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`)
  if (!ok) failed++
}

async function open(query, { width = 1100, block } = {}) {
  const page = await browser.newPage({
    deviceScaleFactor: 2,
    viewport: { width, height: 900 },
  })
  page.on("pageerror", e => console.error(`[page error] ${e.message}`))
  if (block) await page.route(block, r => r.abort())
  await page.goto(`${server}players${query}`)
  await page.waitForSelector("#players:not([data-state=loading])[data-state]", {
    state: "attached",
    timeout: 30_000,
  })
  return page
}

const state = page => page.locator("#players").getAttribute("data-state")
// a player's row, not the column heads repeated every 50 rows
const ROW = ".players tbody tr:not(.repeat)"
const rowCount = page => page.locator(ROW).count()
const firstName = page =>
  page.locator(ROW).first().locator(".name a.player").innerText()
const query = page => new URL(page.url()).search
// set a filter's slider as a drag would, and wait for the redraw
async function slide(page, name, value) {
  await page.$eval(
    `#filters input[name=${name}]`,
    (i, v) => {
      i.value = String(v)
      i.dispatchEvent(new Event("input", { bubbles: true }))
    },
    value,
  )
  await page.waitForTimeout(100)
}
// a column's values, top to bottom, as numbers: "rank" or a column's key
const column = (page, key) =>
  page.$$eval(
    `.players tbody tr td.${key === "rank" ? "rank" : `k-${key}`}`,
    tds => tds.map(td => +td.textContent.replace("−", "-").replace(/,/g, "")),
  )

for (const width of [1100, 390]) {
  const page = await open("", { width })
  check((await state(page)) === "done", `${width}px: loads`)
  const n = await rowCount(page)
  check(n > 300, `${width}px: every player (${n})`)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  check(!overflow, `${width}px: no sideways scroll`)
  // the first screenful: the table is hundreds of rows
  await page.screenshot({ path: `shots/players-${width}.png` })
  await page.close()
}

{
  const page = await open("")
  // best first by total: ranks run 1, 2, 3
  const ranks = await column(page, "rank")
  check(
    ranks[0] === 1 && ranks[1] === 2 && ranks[2] === 3,
    "sorted by total, ranked",
  )

  // sorting by a head: the URL says so, and the column runs down
  await page.locator(".players thead .cols button", { hasText: "Usg%" }).click()
  check(query(page).includes("sort=usg"), "sorting puts it in the URL")
  // the qualified players first, highest first, then a rule, then the rest
  const all = await page.$$eval(ROW, trs =>
    trs.map(tr =>
      tr.classList.contains("unqualified")
        ? "rule"
        : ["usg", "mpg", "gp"].map(
            k => +tr.querySelector(`.k-${k}`).textContent.replace("—", "NaN"),
          ),
    ),
  )
  const cut = all.indexOf("rule")
  check(cut > 50, `a qualifying rule, below ${cut} players`)
  const top = all.slice(0, cut)
  check(
    top.every(([u], i) => !i || u <= top[i - 1][0]),
    "the qualified sorted by usage, highest first",
  )
  check(
    top.every(([, mpg]) => mpg >= 15),
    "every qualified player plays 15 minutes a game",
  )
  check(
    all.slice(cut + 1).every(r => r !== "rule"),
    "one qualifying rule",
  )

  // a second click reverses it: the qualified still first, lowest first
  await page.locator(".players thead .cols button", { hasText: "Usg%" }).click()
  check(query(page).includes("order=asc"), "a second click: order=asc")
  check(
    (await page.locator(".players thead .cols th.sorted").innerText()).includes(
      "▲",
    ),
    "a second click: the head says ▲",
  )
  const low = (await column(page, "usg")).filter(Number.isFinite)
  const rule = await page.$$eval(ROW, trs =>
    trs.findIndex(tr => tr.classList.contains("unqualified")),
  )
  const above = low.slice(0, rule)
  check(
    rule > 50 && above.every((v, i) => !i || v >= above[i - 1]),
    "reversed: the qualified lowest first, above the rule",
  )
  // a third, back to highest first
  await page.locator(".players thead .cols button", { hasText: "Usg%" }).click()
  check(!query(page).includes("order="), "a third click: highest first again")

  // the team filter
  await page.selectOption("select[name=team]", "BOS")
  const teams = await page.$$eval(".players tbody .name img", imgs =>
    imgs.map(img => img.dataset.team),
  )
  check(
    teams.length >= 10 && teams.length <= 25 && teams.every(t => t === "BOS"),
    `the team filter (${teams.length} Celtics)`,
  )
  check(query(page).includes("team=BOS"), "the team in the URL")

  // a search without accents finds a name with them
  await page.selectOption("select[name=team]", "")
  await page.fill("input[name=q]", "jokic")
  check(
    (await rowCount(page)) === 1 && (await firstName(page)) === "Nikola Jokić",
    "searching jokic finds Nikola Jokić",
  )
  // punctuation and word order don't count
  for (const [typed, name] of [
    ["dayr", "Day'Ron Sharpe"],
    ["sharpe day", "Day'Ron Sharpe"],
    ["karl anthony", "Karl-Anthony Towns"],
  ]) {
    await page.fill("input[name=q]", typed)
    const names = await page.$$eval(".players tbody .name a.player", as =>
      as.map(a => a.textContent),
    )
    check(names.includes(name), `searching ${typed} finds ${name}`)
  }
  await page.fill("input[name=q]", "zzzz")
  check(
    (await page.locator(".players td.none").count()) === 1,
    "no match says so",
  )
  await page.close()
}

// the day: its first, before any games, and nothing to measure from.
// One before the season shows its first
{
  const page = await open("")
  const first = await page.locator("input[name=date]").getAttribute("min")
  await page.fill("input[name=date]", "2000-01-01")
  check(
    query(page).includes(`date=${first}`),
    `a day before the season: its first (${query(page)})`,
  )
  const gp = await column(page, "gp")
  check(
    gp.every(v => !Number.isFinite(v)),
    "the season's first day: no games yet",
  )
  const head = page.locator(".players thead .cols th", { hasText: "Change" })
  check((await head.count()) === 1, "opening night: the change has no day")
  await page.close()
}

// change since: a week, a month, opening night, each named in its head
{
  const page = await open("?season=2026&date=2026-03-15")
  const head = () =>
    page
      .locator(".players thead .cols th button", { hasText: /^(Since|Change)/ })
      .innerText()
  check(
    /since mar (7|8)/i.test(await head()),
    `a week before (${await head()})`,
  )
  await page.selectOption("select[name=since]", "month")
  check(
    /since feb 1[0-5]/i.test(await head()),
    `a month before (${await head()})`,
  )
  check(query(page).includes("since=month"), "since in the URL")
  await page.selectOption("select[name=since]", "start")
  check(
    /since oct 2[0-2]/i.test(await head()),
    `opening night (${await head()})`,
  )
  const delta = (await column(page, "delta")).filter(Number.isFinite)
  check(
    delta.length > 300 && Math.max(...delta.map(Math.abs)) > 2,
    "since opening night: big moves",
  )
  await page.close()

  // a month back from early in a season: opening night
  const early = await open("?season=2026&date=2025-11-01&since=month")
  const h = await early
    .locator(".players thead .cols th button", { hasText: /^Since/ })
    .innerText()
  check(
    /since oct 2[0-2]/i.test(h),
    `a month before the season: its first day (${h})`,
  )
  await early.close()
}

// a past season, its final day, and a day in it it doesn't rate
{
  const page = await open("?season=2026")
  check((await state(page)) === "done", "a past season loads")
  const text = await page.locator(".players-status").innerText()
  check(/final ratings/i.test(text), `its final ratings (${text})`)
  await page.close()

  const day = await open("?season=2026&date=2026-02-15")
  const t2 = await day.locator(".players-status").innerText()
  check(
    /feb 1[0-5], 2026/i.test(t2),
    `the All-Star break: the last day before it (${t2})`,
  )
  const delta = (await column(day, "delta")).filter(Number.isFinite)
  check(delta.length > 300, "midseason: a week's change for most")
  await day.close()
}

// the link at the top goes down to the key
{
  const page = await open("")
  await page.click(".players-status a[href='#key']")
  check(
    await page.locator("#key").evaluate(h => {
      const r = h.getBoundingClientRect()
      return r.top >= 0 && r.top < window.innerHeight
    }),
    "the key link scrolls to the key",
  )
  await page.close()
}

// box score + beyond box = total
{
  const page = await open("?sort=beyond")
  check(query(page).includes("sort=beyond"), "sorts by beyond box")
  check(
    (await page.locator(".players tr.unqualified").count()) === 0,
    "a rating's sort has no qualifying rule",
  )
  const [net, box, beyond] = await Promise.all(
    ["net", "prior", "beyond"].map(k => column(page, k)),
  )
  check(
    net.every((v, i) => Math.abs(box[i] + beyond[i] - v) <= 0.11),
    "box score + beyond box = total, within rounding",
  )
  check(
    beyond.every((v, i) => !i || v <= beyond[i - 1]),
    "sorted by beyond box, highest first",
  )
  await page.close()
}

// one team's players, with totals either side of zero
{
  const page = await open("?season=2026&team=WAS")
  const nets = await column(page, "net")
  check(
    nets.some(v => v > 0) && nets.some(v => v < 0),
    "a team's totals either side of zero",
  )
  await page
    .locator(".players-table")
    .screenshot({ path: "shots/players-team.png" })
  await page.close()
}

// the filters (#43): the panel opens from the status line, filters live,
// keeps its state in the URL, and the status line says what's on
{
  const page = await open("")
  const panel = page.locator("#filters")
  check(!(await panel.isVisible()), "filters: closed at first")
  const total = await rowCount(page)
  await page.click(".players-status .open-filters")
  await page.waitForTimeout(300)
  check(await panel.isVisible(), "filters: open from the status line")
  // the names stay in sight: the panel covers the right of the table
  const [name, box] = await Promise.all([
    page.locator(`${ROW} .name a.player`).first().boundingBox(),
    panel.boundingBox(),
  ])
  check(name.x + name.width < box.x, "filters: the names stay in sight")
  // and at 1100px, Beyond box: the panel covers the Role group
  const head = await page
    .locator(".players thead .cols th", { hasText: "Beyond box" })
    .boundingBox()
  check(
    head.x + head.width <= box.x + 1,
    `filters: Beyond box stays in sight (${Math.round(head.x + head.width)} ≤ ${Math.round(box.x)})`,
  )

  // the sliders: Min from 15, Beyond box from +1
  await slide(page, "mpg-min", 15)
  await slide(page, "beyond-min", 1)
  const n = await rowCount(page)
  check(n > 10 && n < total, `filters: live (${n} of ${total})`)
  const [mpg, beyond] = await Promise.all([
    column(page, "mpg"),
    column(page, "beyond"),
  ])
  check(
    mpg.every(v => v >= 15) && beyond.every(v => v >= 0.95),
    "filters: every row passes",
  )
  check(
    query(page).includes("mpg=15") && query(page).includes("beyond=1"),
    `filters: in the URL (${query(page)})`,
  )
  check(
    (
      await page
        .locator("#filters .slider", { hasText: "Beyond box" })
        .innerText()
    ).includes("≥ +1.0"),
    "filters: the slider says what it picks",
  )
  // a thumb back at its end is no limit
  await slide(page, "beyond-min", -100)
  check(
    !query(page).includes("beyond="),
    `filters: a thumb at its end is no limit (${query(page)})`,
  )
  await slide(page, "beyond-min", 1)
  // the track's ends are the day's league: Total's reach Wembanyama's
  const max = +(await page.getAttribute("#filters input[name=net-max]", "max"))
  check(max > 5 && max < 20, `filters: Total's track ends at ${max}`)
  const usgMax = +(await page.getAttribute(
    "#filters input[name=usg-max]",
    "max",
  ))
  check(
    usgMax < 45,
    `filters: Usg%'s track runs over the qualified (${usgMax})`,
  )
  // a real drag: Total's top thumb, from its end leftward
  const track = await page
    .locator("#filters .slider", { hasText: "Total" })
    .locator(".dual")
    .boundingBox()
  const y = track.y + track.height / 2
  await page.mouse.move(track.x + track.width - 7, y)
  await page.mouse.down()
  await page.mouse.move(track.x + track.width * 0.6, y, { steps: 5 })
  await page.mouse.up()
  await page.waitForTimeout(100)
  check(
    /net=,\d/.test(query(page)),
    `filters: dragging a thumb sets a maximum (${query(page)})`,
  )
  await slide(page, "net-max", 100)
  const said = await page.locator(".players-status").innerText()
  check(
    /of \d+ players/i.test(said) &&
      /min ≥ 15/i.test(said) &&
      /\(2\)/.test(said),
    `filters: the status line says so (${said.replace(/\n/g, " / ")})`,
  )
  await page.screenshot({ path: "shots/players-filters.png" })

  await page.keyboard.press("Escape")
  await page.waitForTimeout(300)
  check(!(await panel.isVisible()), "filters: Escape closes")

  // a maximum, and a signed one
  const url = await open("?def=,-1&usg=25")
  const [def, usg] = await Promise.all([column(url, "def"), column(url, "usg")])
  check(
    def.length > 0 && def.every(v => v <= -1) && usg.every(v => v >= 25),
    `filters: from the URL (${def.length} players)`,
  )
  // Clear, in the status line
  await url.click(".players-status .filtered .clear")
  check(
    !query(url).includes("def=") && (await rowCount(url)) === total,
    "filters: Clear clears them",
  )
  await url.close()

  // playing time both ways: a ceiling finds the injured
  const few = await open("?gp=,5")
  const gp = await column(few, "gp")
  check(
    gp.length > 0 && gp.every(v => !Number.isFinite(v) || v <= 5),
    `filters: GP at most 5 (${gp.length} players)`,
  )
  check(
    (await few.$eval("#filters input[name=gp-max]", i => i.value)) === "5",
    "filters: GP's top thumb from the URL",
  )
  await few.close()

  // experience, from nba_data's first_season: rookies, not players back
  // from years away
  const rookies = await open("?exp=1&sort=beyond")
  const names = await rookies.$$eval(`${ROW} .name a.player`, as =>
    as.map(a => a.textContent),
  )
  check(
    names.includes("Zuby Ejiofor") &&
      names.includes("Tre Donaldson") &&
      !names.includes("Tacko Fall") &&
      !names.includes("LeBron James"),
    `filters: rookies (${names.length}, Ejiofor ${names.indexOf("Zuby Ejiofor") + 1} by beyond box)`,
  )
  await rookies.close()

  // position: only where the season has rosters
  const pos = await open("?pos=C")
  const ps = await pos.$$eval(`${ROW} .name small`, s =>
    s.map(x => x.textContent),
  )
  check(
    ps.length > 20 && ps.every(t => /\bC\b|-C|C-/.test(t)),
    `filters: centers (${ps.length})`,
  )
  await pos.close()
  const old = await open("?season=2026&pos=C")
  await old.click(".players-status .open-filters")
  check(
    !(await old.locator("#filters [aria-label=Position]").isVisible()) &&
      (await old.locator("#filters input[name=age-min]").first().isVisible()),
    "filters: no position in a season without rosters",
  )
  check(
    !/\bC\b/.test(await old.locator(".players-status").innerText()),
    "filters: a position filter it can't answer isn't applied",
  )
  await old.close()
  await page.close()

  // a phone: the whole width, and a button back to the table
  const phone = await open("?mpg=20", { width: 390 })
  await phone.click(".players-status .open-filters")
  await phone.waitForTimeout(300)
  const pb = await phone.locator("#filters").boundingBox()
  check(pb.width >= 389, "filters on a phone: the whole width")
  await phone.screenshot({ path: "shots/players-filters-390.png" })
  await phone.click("#filters .done")
  await phone.waitForTimeout(300)
  check(
    !(await phone.locator("#filters").isVisible()),
    "filters on a phone: Show players closes",
  )
  await phone.close()
}

// an unknown season: the latest
{
  const page = await open("?season=1990")
  check((await state(page)) === "done", "an unknown season: the latest")
  await page.close()
}

// yarapm missing: says so
{
  const page = await open("", { block: "**/yarapm/**" })
  check((await state(page)) === "failed", "without yarapm: says it couldn't")
  await page.close()
}

await browser.close()
if (failed) {
  console.log(`${failed} failed`)
  process.exit(1)
}
console.log("all ok")
