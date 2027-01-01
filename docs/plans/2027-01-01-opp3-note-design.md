# Note: the Celtics' opponents' three-point shooting

Written 2027-01-01. The question: opponents have shot worse from three
against Boston than the league nearly every year since 2014–15. Opponent
3P% is supposed to be mostly luck; is Boston's?

## The analysis

- Every regular-season game (`games.game_type = 'regular_season'`) from
  2014–15 through 2026–27 so far. The window starts where Boston's run
  does (top 6 every year from 2014–15 to 2018–19); the 2020s are the
  question that started it.
- A team's opponent 3P% is its opponents' made ÷ attempted threes, from
  their `team_game_logs` rows; the gap is that less the league's, in
  points.
- What the shooters explain: for each shooter, his attempts against the
  team times his 3P% that season in his other games, with 150 attempts
  at the league's rate added (`player_game_logs`). "Shooters" is that
  expected 3P% against the league's expected, "the rest" is made against
  expected; both are centered each season, so they add up to the gap.
- Luck: over a team-season's attempts the binomial sd of 3P% is about
  1.0 point; the spread of "the rest" between teams is 1.16. Over a
  window, a team's "rest" divided by its binomial sd is a z against luck.

## The note

The prose is the author's: TKTK where it goes, with suggested points in
HTML comments.

1. Chart, `opp3`: a row per team, sorted by its average gap, each season
   a dot at its gap, the current season hollow, the average a tick. Zero
   is the strongest line; ends say which side is "opponents shot worse".
   Boston's dots are in its color and the rest gray (no value colors on
   the chart), and it's the first row. Columns: average, seasons below
   average.
2. Table, Boston's seasons: rank, opponent 3P%, league, gap (and its bar),
   shooters, the rest, and the share of opponents' shots that were threes
   with its rank (1 = fewest). Negative is blue: good for the defense.

## Data

`scripts/freeze-opp3.mjs` reads the four datasets for 2015–2027 once and
writes `src/notes/2027-01-01-opp3.json`, a row per team-season and one
per season for the league. `--stats` prints the prose's numbers; `--table`
prints the table's HTML.
