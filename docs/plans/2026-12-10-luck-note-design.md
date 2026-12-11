# Note: a record ahead of its rating

Written 2026-12-10, when the 76ers were 18–6 with a +1.6 net rating. The
question: do teams whose early record outruns their net rating regress to
the rating, does the rating rise to meet the record, or neither? And how
rare is Philly's gap?

## The analysis

- Every team-season's first 24 regular-season games, 1996–97 through
  2025–26 (892 team-seasons), from `team_game_logs` joined to `games` for
  `game_type = 'regular_season'`.
- Net rating is 100 × point differential ÷ possessions, summed over the
  games, not an average of game ratings.
- Expected win% is .500 + .030 × net rating, fitted on full seasons.
  Extra wins are wins minus games × expected win%.
- "Teams like this" are the 21 with 3+ extra wins after 24 games, about 2
  standard deviations (±1.5 wins). The cutoff picks the thing the question
  is about, a record ahead of its rating, rather than good starts, so a few
  mediocre teams are in it (2012 Kings, 9–15 on −9.6).
- Their games 25–82 are the test, not their final records: a final record
  includes the first 24 games, which would shorten every change.

## The note

The prose is the author's: the note has TKTK where it goes, with suggested
points in HTML comments.

1. Chart 1, `luckscatter`: every team after 24 games, net rating across,
   win% up, the expected line drawn. Past teams are gray dots; the 76ers a
   dot in their color, labeled; the two bigger gaps (1998 Magic, 2016
   Grizzlies) ink dots, labeled.
2. Chart 2, `luckrows`: a row per team, sorted by extra wins, the 76ers
   first. Each row has the team and season, a win% strip and a net rating
   strip, each with games 1–24 as a hollow dot and 25–82 as a filled one
   joined by a line, and the final record. The 76ers' row has only its
   hollow dots. Shape, not color, tells the two apart; zero is the
   strongest line on the net strip, .500 on the win% strip.

## Data

`scripts/freeze-luck.mjs` reads the three datasets for 1997–2027 once and
writes `src/notes/2026-12-10-luck.json`: the fit, a small row per
team-season after 24 games, and for the 21 teams (and the 76ers) their
games 25–82 and final record. It prints the numbers the prose points use
(rank, shares, regression coefficients) to stdout; they aren't in the
JSON.

## Notes with several charts

This note has two charts, so notes take as many as they want: each
`<figure class="note-chart" data-chart="<sketch>">` in the Markdown names
its sketch, and gets its own Export PNG. See
`2026-11-05-notes-design.md`.
