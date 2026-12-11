# Step Back Club v2: visual design

The look of the site and of every exported chart. Written 2026-10-25 from a
design conversation; it replaces the "Visual design" section of
`2026-10-10-site-v2-design.md`. Update it when a decision changes.

## Direction

HTML brutalism by way of an early-90s newspaper: a sports page you read,
built from plain HTML and a little CSS, in a medium that scrolls and
reflows. We tried five looks side by side (`?theme=` on a scratch build);
this is the condensed type of the "boxscore" look plus the team-color
header of the "poster" look.

## Principles

- **Rules, not boxes.** Structure comes from horizontal and vertical lines
  (`border`), never cards, rounded corners, shadows or background fills.
  If two things need separating, put a rule between them.
- **HTML's defaults are the style.** Underlined links, native `<select>`
  and `<button>` with square corners, real `<h1>`, `<p>`, `<table>`. The
  CSS is type, spacing and rules; aim for about 150 lines.
- **One measure, one grid.** A centered column about 1080px wide, divided
  with CSS grid only where a page has columns.
- **Newspaper, not costume.** No "Vol. XII" or "Late City Edition". Each
  newspaper device has to carry information.

## Type: three voices

| Voice    | Face                                 | Used for                                           |
| -------- | ------------------------------------ | -------------------------------------------------- |
| Headline | Barlow Condensed 700, caps, tight    | page and chart titles, the wordmark, tool names    |
| Agate    | JetBrains Mono, caps, small, tracked | datelines, nav, labels, controls, legends, sources |
| Reading  | Source Serif 4                       | ledes, chart decks, Notes, tool blurbs             |

Barlow Condensed 500/600 also sets data text inside charts (names, ticks),
where condensed width buys plot area. Caveat stays for annotations.
Inter is dropped.

Bundle the Latin Extended subsets (or whole fonts) of every face: player
names need them (Şengün, Jokić, Valančiūnas), and a fallback glyph in an
exported PNG depends on what's installed on the exporting machine.

## Color

- Newsprint `#f2efe6`, ink `#141414`.
- Color has three jobs only:
  - _identity_: team colors, in the chart's header band, and on marks in
    charts that use no value colors (the shooting scatter's dots: primary
    fill, secondary outline). Never in a plot that also uses blue/red for
    value. A team's logo beside a name in a table is identity too, and
    can sit beside blue/red numbers: it labels the row, it isn't a mark
    on a scale
  - _value_: blue/red for positive/negative, the ends of ColorBrewer's
    colorblind-safe RdBu scale (`#2166ac`, `#b2182b`). Not green/red,
    which red-green colorblind readers (about 1 in 12 men) see as one
    olive. Not Okabe-Ito's blue/vermilion: the vermilion is too close to
    the voice color
  - _voice_: one red-orange, used only by annotations
- **Data layer is crisp; annotation layer is a sketch.** They never mix, so
  the take is always distinguishable from the data.
- Zero is the strongest line on any signed axis. Gridlines are faint.

## Tables

A newspaper's table, not an infographic's: rules between rows, an ink
rule above and below, agate caps headers, tabular figures. Written
2026-12-10 with the split note's tables (`table.ranked` in `global.css`);
the players page's total bar came first, and both draw their bars with
the shared `.track` and `.fill`. A team's name and nickname for reading
are `teamName` and `nickname` in `kit/teams.ts`.

- **A row is a name, not codes.** In a table set beside prose (a note),
  a team is its logo, 20px, before the player's name, and a game is a
  small muted serif line under it: "vs. Thunder · Oct 20", "at Hawks ·
  Dec 8". All-caps abbreviations read as shouting there. A dense
  reference table (players, scores) can keep abbreviations, where width
  is the constraint.
- **Dates as words**: "Oct 20", not "2026-10-20".
- **Value numbers are signed**, with a real minus sign, so the sign reads
  without color. In a short table they're blue and red too. In a dense,
  sorted one (players) they're ink and the color goes in the bars: every
  number colored makes the top of the list a sea of blue that says
  nothing the order doesn't.
- **The number the table is about gets a bar.** In-cell bars from one
  zero rule, at one scale across every table on the page, so lengths
  compare between rows and tables. The bar's side of zero gives its sign.
  Two related values (offense and defense) are a pair of thin bars, one
  over the other, in a fixed order the header names. A bar is for
  magnitudes the digits hide: −6.8 and +6.6 look alike; their bars don't.
- **Weight ranks the columns.** The column the table is ordered by is
  bold; context (a rank, "Since ’19") is muted or agate.
- **A row from outside the list** (the note's subject, 73rd of the
  season) comes last, set off by an ink rule, its name bold.
- **Not**: zebra stripes, filled or heatmapped cells, colored headers,
  bars without a zero rule. Color is for value, as everywhere.
- **On a phone a wide table scrolls sideways** rather than squeezing.

## The masthead

On every page:

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━  6px rule
STEP BACK CLUB                                  NOW  TOOLS  NOTES
────────────────────────────────────────────────────────────  1px rule
SAT · OCT 25, 2026          2026–27 SEASON          UPDATED OCT 24
════════════════════════════════════════════════════════════  3px rule
```

- Wordmark in headline type; nav in agate on the same baseline.
- The dateline carries real information: today, the current season, and
  when the data last changed: the newest `updated` in `nba/metadata.json`
  (see `2026-10-24-nba-data-metadata-json.md`), read at run time. If the
  file can't be read, that part is left blank.
- Mobile: nav drops under the wordmark, the dateline wraps, rules stay.
- Footer: one agate line, `DATA: NBA.COM · ESPN ANALYTICS · BILLMILL.ORG/NBA`.

## The chart frame

The exported PNG is the product, so this is the part that matters most.

```
┌────────────────────────────────────────────────────┬─────────┐
│ BOSTON CELTICS                                     │         │  band
│ Net points per game in the 2025–26 playoffs,       │  LOGO   │
│ through June 13                                    │         │
├────────────────────────────────────────────────────┴─────────┤
│ ● ONE GAME   ▎AVERAGE                     7 GAMES · 9 PLAYERS │  legend strip
├──────────────────────────────────────────────────────────────┤  1px ink
│ [img] Jayson Tatum        ●●         │  ● ▎ ●        ●●       │
│       +3.3 AVG · 6 G                 │                        │
│                     −8   −4    0   +4   +8                    │
│                 ← WORSE · NET POINTS IN ONE GAME · BETTER →   │
├──────────────────────────────────────────────────────────────┤  1px ink
│ DATA: ESPN ANALYTICS                   billmill.org/nba/playoffs │
└──────────────────────────────────────────────────────────────┘
```

- **Band.** The team's primary color when the view is about one team;
  ink otherwise. Text is white or ink, whichever passes WCAG contrast
  (4.5:1), computed, not guessed. A view of one game (rotations) gets a
  band per team instead, away on the left, with an ink "at" box between
  them, as on the matchup page; its headline and deck go under them on
  newsprint (2026-11-11).
- **Headline** in condensed caps; editable on the chart as now.
- **Deck**: the context line, in serif, written as a phrase rather than
  `·`-separated fragments.
- **Logo box**: a newsprint square at the band's right end behind a
  vertical rule, so every logo reads whatever the band color (Raptors red
  on red, Spurs black on black). Ink bands put the wordmark there.
- **Legend strip**: agate, under the band, never on it, so value colors
  never sit on a team color. Counts ("7 games · 9 players") go on its
  right.
- **Plot**: names and ticks in Barlow Condensed; axis titles in agate.
- **Footer**: source and the tool's URL in mono, without the query
  string, so it can be typed from a picture.
- No outer border, no rounded corners: the PNG's edge is the frame's edge.

`Description` changes to match: `context` becomes the deck, and a new
`counts` holds the right side of the legend strip.

## Tool pages

```
PLAYOFF NET POINTS
Each dot is one player's net points in one playoff game.    (serif)
───────────────────────────────────────────────────────────────
┌──────────── chart frame, 720px ───────────┐ │ SEASON
│                                           │ │ [2025–26   ▾]
│                                           │ │ ─────────────
│                                           │ │ TEAM
│                                           │ │ [Celtics   ▾]
│                                           │ │ ═════════════
│                                           │ │ SIZE · ANNOTATE
│                                           │ │ [FIT][SQ][4:5]
│                                           │ │ [✎ NOTE][↗ ARROW]
│                                           │ │ ═════════════
│                                           │ │ [  EXPORT PNG  ]
└───────────────────────────────────────────┘ │ how-to (serif, small)
```

- **Desktop: a rail** right of the chart, behind a vertical rule, stacked
  like a box score: agate label, native control, rule. Question controls
  sit above a heavy rule; framing and export below it.
- **Mobile: stacked**, in reading order: question controls, chart, then
  framing and export. CSS grid areas reflow the same markup.
- Controls: native elements, 1px ink border, square. `accent-color:
  var(--ink)` on sliders. Buttons in agate caps, inverted when active;
  Export is always inverted.

## Other pages

- **Now** is a front page on one three-column grid, so every rule lines
  up. The lead chart (a live tool at its defaults) spans two columns; a
  side caption fills the first, opening "RIGHT:" ("ABOVE:" on phones) and
  stating what the chart shows today, generated from the data. The chart
  carries its own headline, so the page doesn't add a second. Below it,
  one item per column split by vertical rules. Every item is a linked
  headline, not a card.
- **Tools** is a table of contents: a `<ul>` with a rule between rows;
  name in condensed caps, serif blurb, the controls it takes in agate
  (`SEASON · TEAM · MPG`).
- **Notes**: the list is date (agate), headline, one-line serif deck. A
  note is a serif column with headline, deck and agate dateline, as wide
  as its charts (720px). It was a narrower column of about 65 characters
  with the charts breaking out, like photos, but at 612px against 720px
  the gap looked like a mistake; changed 2026-12-10.

## Building it

- `kit/theme.ts`: the values above become the defaults; the `looks` /
  `?theme=` exploration and most of `frameStyle` go away.
  `public/fonts/explore/` folds into `public/fonts/`.
- `kit/frame.ts`: always a band; contrast-picked text; logo box; legend
  strip.
- `kit/tool.ts` and both tools: deck and `counts`.
- `styles/global.css`: rewritten from scratch.
- `layouts/Base.astro`: the masthead.
- Keep the two export fixes found while exploring: a trailing slash on
  `BASE_URL` (fonts were never embedded in exports), and a short wait
  after `img.decode()` (text in a still-loading face drew as nothing).

## Testing

- A check over all 30 teams' primary colors: band text passes 4.5:1.
- Exports for hard teams in every size: BOS, NYK (blue), ATL and TOR
  (red), BKN and SAS (black/silver), and an ink-band view.
- Page screenshots at 1100px and 390px to check the rail folds.
- One export converted to grayscale: value still reads by sign and
  position, never by color alone.
