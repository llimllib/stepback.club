# Players: filters

Filters for the players page (#43), written 2026-12-21 from a design
conversation. The case that asked for them: Zuby Ejiofor, a rookie whose
box score says −1.2 and whose lineups say +1.4 more, is easy to see once
the table shows rookies sorted by Beyond box, and hard to find without.

## Fixed filters, not a language

Every filter is a named input in a panel, not a text box of expressions
(the v2 design's "filter language" for the scatter tool). Named inputs
are easy to discover, work on a phone, and run in the page's own JS. A
language for anything they can't say can come later, if it's missed.

- **Player**: experience (Rookie, 2–3, 4+ years), position (G, F, C: a
  player matches if any part of his position, as in "F-C", is ticked),
  age.
- **Playing time**: GP and Min, both ends: a floor hides the
  barely-played, and a ceiling finds the injured or the end of a bench.
- **yarapm**: Off, Def, Total and Change.
- **Components**: Box score and Beyond box.
- **Role**: Pts, Usg% and TS%.

Left out: height and weight, draft position, college and country.

A range is a two-thumb slider (the tools' `.dual`), with what it picks written over it: "Any", "≥ +1.0", "20 to
25". Sliders, not number boxes (2026-12-21, after a first build with
boxes): a track shows the scale, so you needn't know whether +1 beyond
box is a lot; dragging while the table changes is the exploring the
panel is for; and a phone needs no keyboard or minus sign. The cost is
precision, so the steps are coarse: 0.5 for ratings, 0.1 for Change, 1
for the rest, with arrow keys for a step at a time. Two inputs for one
value (a slider and a box) was rejected as clutter.

A track runs from the day's lowest to its highest, over every player
rated, not the filtered rows, so it holds still as you drag. Pts, Usg%
and TS% run over the players who qualify for them (`QUALIFY`): 4 points
in 3 minutes is a usage of 60 and would squeeze everyone else into a
corner. A thumb at its end is no limit, not "≥ the lowest", so players
without a value stay in. A limit from a URL that the day's league
doesn't reach sits at the end and still holds. A track is faint until
its filter is on, so the ones that are stand out.

A player without a value for a column (true shooting without a shot) is
left out by a range on it. `#` stays the rank
among everyone rated that day, so a rookie shows his league rank.

## The panel

The row of question controls is full at five, so the way in is a
**Filters** button in the status line, as stats.nba.com does it, at its
right end beside "What the columns mean". It reads "Filters (2)" when two
are on, and the line's left says what they are: "77 of 500 players: Min
≥ 15 · Beyond box ≥ +1.0 · Clear". A shared link explains itself.

The panel slides in from the **right**, not the left (Dunks & Threes's
side): on the left it would cover the names, which are what a filter is
for. On the right it covers the Role group, whose columns are the ones
the minimums act on, so the rows still showing pass them anyway. It's
14.6rem wide, the Role group's width at 1100px, so Beyond box stays in
sight; at wider screens the table is centered and it covers less.

It covers the table and filters it live, once a frame as a thumb is
dragged: there's no Apply, since a filter is instant. It closes with ×, Escape, or a click
outside it. A rule on its left edge, no shadow. On a phone it takes the
whole width, with a "Show 77 players" button at the foot to go back.

## Data

- Experience is `season − first_season + 1`, from `player_seasons`'
  `first_season`, his first NBA season over his whole career
  (nba_data#125). Nothing published before had it:
  `player_season_stats.draft_year` is NULL for the undrafted (103 of 500
  in 2027, Caruso and VanVleet among them) and wrong for a stashed pick,
  and counting a player's seasons in `player_seasons` starts at 2010 and
  calls players back from years away (Tacko Fall) rookies. A season
  without the column hides the experience row.
- Position is from `rosters_daily`, 2027 on. In an earlier season its row
  is hidden.
- A filter the season can't answer (position in 2026) stays in the URL
  but isn't applied or counted.

## State

Each filter is a URL key, left out when it's off: `exp=1,2` (1 rookie, 2
for 2–3 years, 4 for 4+), `pos=G,C`, and a column's key for its range,
`min,max` with either end blank: `age=,25`, `def=,-1`, `gp=,5`. A
minimum alone is just its number: `beyond=1`. Commas are written as commas, not
`%2C`. The keys are the table's sort keys
(`mpg` for Min, `ppg` for Pts).

## Code

`src/players/filters.ts`: the filters, matching, the URL, the status
line's words and the panel. `scripts/players-check.mjs` checks it.
