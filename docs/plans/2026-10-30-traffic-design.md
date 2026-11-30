# Traffic: who reads /nba, and from where

Written 2026-10-30 from a design conversation. Update it when a decision
changes.

## What

A private-ish report of visitors to `billmill.org/nba`: a chart of
visitors and page views per day, the most-visited paths, and which
referrers sent people to which paths. It's a static page on the server,
`billmill.org/static/nba-traffic.html`, next to goaccess's
`access.html`, rebuilt hourly by cron. The code is `ops/traffic/` in this
repo; it isn't part of the Astro site.

## Decisions

- **Visitors, not hits.** Crawlers make hits nearly meaningless. A
  visitor is a distinct IP + user agent, goaccess's definition; in a
  window (7d, 30d) someone who comes back on three days counts once.
- **Known bots get their own section** (Nov 2026). A scraper loading
  every page in headless Chrome through a proxy pool, one request per IP,
  sent 60k page views a day, and Meta's crawler 20k, against about 100
  people. `bot()` names a request's bot or returns None, and every other
  section leaves bots out. It names three kinds: a user agent that
  doesn't start with `Mozilla/` (curl, Bridgy Fed), one that declares
  itself (`bot`, `crawler`, `spider`, `externalagent`...; named by its
  `compatible;` token), and fingerprints of scrapers posing as browsers.
  It runs when the report is written, not at ingest, so a new rule
  covers the whole history. `Sec-Fetch-Site` (since Nov 20 2026) and
  `Sec-CH-UA-Platform` (since Nov 30) are stored for fingerprints; older
  rows have ''. A second scraper from Nov 27, Mac Chrome/145 at 19k page
  views a day, sends the platform as `Mac OS X` unquoted, which no real
  browser does. Caddy blocks both scrapers and Meta's crawler
  (`~/code/Newsite/ops/Caddyfile`), and blocked requests aren't stored.
- **Keep our own history.** Every site on the server shares
  `/var/log/caddy/access.log` (10MB × 10 rolls), which holds about four
  days. So an hourly script appends /nba page requests to SQLite
  (`/var/lib/nba-traffic/traffic.db`), and the report reads only that.
  A unique key on (ts, ip, path) makes rereading every log file each hour
  harmless: no state, no gaps when a log rolls.
- **No separate Caddy log.** Filtering the shared log is one `if`;
  splitting it would mean a Caddyfile change, and the repo copy of the
  Caddyfile (`~/code/Newsite/ops/Caddyfile`) has already drifted from the
  server's.
- **Pages only**: host `billmill.org`, path under `/nba`, status 200 or
  304, GET, no file extension, not `_astro/` or `fonts/`. The query string
  is stored but not reported.
- **Referrers** are reported by domain, expandable to full URLs.
  `billmill.org` is "internal", none is "direct"; both are summed into
  one line under the table rather than listed.
- **Days are US Eastern.** Python 3.8 on the server has no `zoneinfo`, so
  the script sets `TZ` and calls `time.tzset()`, and stores each
  request's day at ingest.
- **Standard library only**, one file, Python 3.8: nothing to install.
  The page is plain HTML with an inline SVG chart and no JS, in the
  site's spirit (rules, not boxes) without its fonts.

## Not doing

Sessions, query-string (team/season) breakdowns, a page
in the Astro site. Revisit if the numbers get noisy.
