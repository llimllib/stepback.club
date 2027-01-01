// Checks a player's page in a browser: at desktop and phone widths, each of
// the table's views, a comparable from the URL and one added from the
// chips, a career before yarapm (2013–14), a career that started before
// it, an unknown id and the index, on/off (Zach Edey's, and a traded
// player's), teammates (a starter, a bench player, a traded player), and
// yarapm, ESPN, on/off and segments missing. Needs the
// dev server; an agent runs it as
//
//   node scripts/with-dev.mjs node scripts/player-check.mjs [id]
//
// The player defaults to Jayson Tatum. Saves shots/player-<width>.png and
// shots/player-vs.png and shots/player-onoff.png, and exits 1 if a check fails
import { chromium } from "playwright"
import fs from "node:fs"

const server = process.env.SHOT_SERVER ?? "http://localhost:4321/nba/"
const id = process.argv[2] ?? "1628369"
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
  // a load that fails is tried once more: in a sandbox, the proxy drops a
  // connection now and then, which fails a page that reads 120 files
  for (let tries = 0; tries < 2; tries++) {
    await page.goto(`${server}player${query}`)
    await page.waitForSelector(
      "#player:not([data-state=loading])[data-state]",
      { state: "attached", timeout: 60_000 },
    )
    await page.waitForLoadState("networkidle")
    const st = await page.locator("#player").getAttribute("data-state")
    if (st !== "failed") break
    console.log(`     ${query}: ${await page.locator("#status").textContent()}`)
  }
  return page
}

// the teammates load as their section nears the screen: scroll to it and
// wait for its table or its note
async function mates(page) {
  await page.locator("#teammates").scrollIntoViewIfNeeded()
  await page.waitForSelector("#teammates + div :is(table.mates, .note)", {
    timeout: 60_000,
  })
}

const state = page => page.locator("#player").getAttribute("data-state")
const count = (page, sel) => page.locator(sel).count()
// what the page downloaded, in MB
const downloaded = page =>
  page.evaluate(
    () =>
      performance
        .getEntriesByType("resource")
        .reduce((t, r) => t + (r.transferSize || r.encodedBodySize || 0), 0) /
      1e6,
  )

for (const width of [1100, 390]) {
  const page = await open(`?id=${id}`, { width })
  check((await state(page)) === "done", `${width}px: loads`)
  check((await count(page, ".career tbody tr")) > 0, `${width}px: seasons`)
  check(
    (await count(page, ".player-chart svg.frame")) === 1,
    `${width}px: the chart`,
  )
  check(
    (await count(page, ".comps .chip")) >= 4,
    `${width}px: comparables (${await count(page, ".comps .chip")})`,
  )
  check((await count(page, ".player-games tbody tr")) > 0, `${width}px: games`)
  check(
    (await count(page, ".onoff-factors table")) === 2,
    `${width}px: four factors on and off`,
  )
  await mates(page)
  check(
    (await count(page, ".mates tbody tr")) >= 10,
    `${width}px: every teammate (${await count(page, ".mates tbody tr")})`,
  )
  // not only the regulars: Tatum's include Baylor Scheierman
  if (id === "1628369")
    check(
      (await page.locator(".mates").textContent()).includes("Scheierman"),
      `${width}px: Tatum's teammates include Scheierman`,
    )
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  check(!overflow, `${width}px: no sideways scroll`)
  if (width === 1100)
    console.log(`     downloaded ${(await downloaded(page)).toFixed(1)}MB`)
  await page
    .locator(".player-page")
    .screenshot({ path: `shots/player-${width}.png` })
  await page.close()
}

// each view, and the career row in all but Ratings
{
  const page = await open(`?id=${id}`)
  for (const v of ["Per game", "Advanced", "Per 100", "On/off", "Ratings"]) {
    await page.locator(".view-tabs a", { hasText: v }).click()
    const foot = await count(page, ".career tfoot tr")
    check(
      (await count(page, ".career tbody tr")) > 0 &&
        (v === "Ratings" ? foot === 0 : foot === 1),
      `view ${v}`,
    )
  }
  check(page.url().includes("view=") === false, "Ratings is the default view")
  // adding the first suggestion puts a second line on the chart and in
  // the URL
  const name = await page.locator(".comps .chip").first().textContent()
  await page.locator(".comps .chip").first().click()
  await page.waitForFunction(() =>
    document
      .querySelector(".player-chart .frame-legend, .player-chart svg")
      ?.textContent?.includes("2 players"),
  )
  check(page.url().includes("vs="), `adding ${name?.trim()}: in the URL`)
  // a season's link picks the season, and goes to the season part
  const pick = await page
    .locator(".career tbody tr:last-child .season a")
    .textContent()
  await page.locator(".career tbody tr:last-child .season a").click()
  check(
    page.url().includes("season=") && page.url().endsWith("#season"),
    "a season's link: in the URL",
  )
  const shown = await page.locator("#season select").inputValue()
  const top = await page
    .locator("#season")
    .evaluate(e => e.getBoundingClientRect().top)
  check(
    pick.endsWith(shown.slice(2)) && Math.abs(top) < 5,
    `a season's link: picks ${pick} and goes to it`,
  )
  await page.close()
}

// on/off: Zach Edey's 2026–27, whose defensive swing was mostly his
// opponents' threes (the luck line says so, while it lasts); the career
// table's On/off view, and the season's selector
{
  const page = await open("?id=1641744&season=2027&view=on-off")
  check(
    (await count(page, ".career tbody td.bar")) >= 6,
    "on/off view: a swing bar and a pair a season",
  )
  check(
    (await count(page, ".onoff-luck")) === 1,
    "on/off: the line on opponents' threes",
  )
  // the career table and the season's on/off, to the games' head
  const [top, bottom] = await page.evaluate(() =>
    ["career", "games"].map(
      h => document.getElementById(h).getBoundingClientRect().top + scrollY,
    ),
  )
  await page.screenshot({
    path: "shots/player-onoff.png",
    fullPage: true,
    clip: { x: 0, y: top - 10, width: 1100, height: bottom - top },
  })
  // his teammates, counted as the segments count them: Cedric Coward
  // first, on 660 of his 1,005 possessions as of Dec 21, 2026 (more since)
  await mates(page)
  const first = await page.locator(".mates tbody tr").first().textContent()
  check(
    first.includes("Cedric Coward"),
    `teammates: Coward first (${first.slice(0, 40)})`,
  )
  await page.locator("#season select").selectOption("2026")
  await page.waitForLoadState("networkidle")
  check(page.url().includes("season=2026"), "the season's selector: in the URL")
  await page.close()
}

// a player traded in a season (James Harden, 2025–26): one row for the
// season in the On/off view, his teams together, and a pair of four
// factors tables for each team
{
  const page = await open("?id=201935&season=2026&view=on-off")
  const rows = await page
    .locator(".career tbody .season")
    .filter({ hasText: "2025–26" })
    .count()
  const poss = await page
    .locator(".career tbody tr.current td.num")
    .nth(3)
    .textContent()
  check(
    rows === 1 && Number(poss.replace(/,/g, "")) > 4000,
    `a traded player: one row for his season, both teams (${rows}, ${poss})`,
  )
  check(
    (await count(page, ".onoff-factors table")) === 4,
    "a traded player: four factors for each team",
  )
  await mates(page)
  const heads = await page.locator(".mates .who").allTextContents()
  check(
    heads.join() === "James Harden with LAC,James Harden with CLE",
    `a traded player: teammates for each team (${heads})`,
  )
  await page.close()
}

// a bench player (Payton Pritchard, 2025–26): his teammates, most
// together first, none on the floor for more of his possessions than he was
{
  const page = await open("?id=1630202&season=2026")
  await mates(page)
  const shares = (
    await page.locator(".mates tbody tr td:nth-of-type(2)").allTextContents()
  ).map(t => parseInt(t))
  check(
    shares.length >= 10 &&
      shares.every((x, i) => x >= 0 && x <= 100 && (!i || x <= shares[i - 1])),
    `a bench player: ${shares.length} teammates, most first`,
  )
  await page.close()
}

// comparables from the URL
{
  const page = await open(`?id=${id}&vs=1629029,203999`)
  const text = await page.locator(".player-chart svg").textContent()
  check(text.includes("3 players"), "vs: three lines")
  await page
    .locator(".player-chart")
    .screenshot({ path: "shots/player-vs.png" })
  await page.close()
}

// a comparable's season failing to load: once, it's fetched again and his
// whole career is drawn; every time, he's left off and named, never drawn
// with a hole in his career (Dirk Nowitzki's 2015–16, beside Wembanyama,
// whose seasons are all later)
for (const times of [1, Infinity]) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } })
  let failures = 0
  await page.route("**/yarapm/ratings_daily/season=2016/**", r =>
    failures++ < times ? r.abort() : r.continue(),
  )
  await page.goto(`${server}player?id=1641705&vs=1717`)
  await page.waitForSelector("#player:not([data-state=loading])[data-state]", {
    state: "attached",
    timeout: 60_000,
  })
  const svg = await page.locator(".player-chart svg").textContent()
  const chips = await page.locator(".player-page").textContent()
  if (times === 1)
    check(
      svg.includes("Dirk Nowitzki") && svg.includes("2 players"),
      "a season failing once: retried, both careers drawn",
    )
  else
    check(
      !svg.includes("Dirk Nowitzki") &&
        chips.includes("Couldn't load Dirk Nowitzki's ratings") &&
        !page.url().includes("vs="),
      "a season failing every time: left off, and says so",
    )
  await page.close()
}

// LeBron, who started before yarapm; Jeff Nordgaard, who finished before
// it (1997–98; yarapm rates from 1998–99)
{
  const page = await open("?id=2544&view=on-off")
  check((await state(page)) === "done", "a career from 2004: loads")
  check(
    (await count(page, ".career tbody td.bar")) >= 30,
    "a career from 2004: on/off a season",
  )
  check(
    (await count(page, ".player-chart svg.frame")) === 1,
    "a career from 2004: the chart from 2014",
  )
  await page.close()
}
{
  const page = await open("?id=999")
  check((await state(page)) === "done", "a career before yarapm: loads")
  check(
    (await page.locator(".player-chart").textContent()).includes(
      "yarapm rates seasons from",
    ),
    "a career before yarapm: says yarapm doesn't rate it",
  )
  await page.close()
}

// a rookie who hasn't played (Jayden Quaintance, hurt, in November 2026;
// once he plays, pick another)
{
  const page = await open("?id=1643519")
  check((await state(page)) === "done", "a rookie without games: loads")
  check(
    (await page.locator(".player-page").textContent()).includes("No games yet"),
    "a rookie without games: says so",
  )
  await page.close()
}

// the optional sources missing
for (const [what, block] of [
  ["yarapm", "**/yarapm/**"],
  ["ESPN", "**/nba/espn/**"],
  ["on/off", "**/yarapm/onoff/**"],
  ["segments", "**/yarapm/segments/**"],
]) {
  const page = await open(`?id=${id}`, { block })
  check((await state(page)) === "done", `without ${what}: loads`)
  check((await count(page, ".career tbody tr")) > 0, `without ${what}: seasons`)
  check(
    (await count(page, ".player-games tbody tr")) > 0,
    `without ${what}: games`,
  )
  if (what === "segments") {
    await mates(page)
    check(
      (await page.locator("#teammates + div").textContent()).includes(
        "Couldn't load his teammates",
      ),
      "without segments: the teammates say so",
    )
  } else if (what !== "ESPN")
    check(
      (await page.locator("#player").textContent()).includes(
        "Couldn't load his on/off",
      ),
      `without ${what}: on/off says so`,
    )
  await page.close()
}

// an unknown id, and none: the search
{
  const page = await open("?id=0")
  check((await state(page)) === "empty", "unknown id: says so")
  await page.locator(".player-search input").fill("tatum")
  check((await count(page, ".player-index li")) >= 1, "unknown id: a search")
  await page.close()
}
{
  const page = await open("")
  await page.locator(".player-search input").fill("jokic")
  check(
    (await page.locator(".player-index li").first().textContent()).includes(
      "Jokić",
    ),
    "no id: the search finds Jokić",
  )
  await page.close()
}

await browser.close()
if (failed) {
  console.log(`${failed} failed`)
  process.exit(1)
}
