// Where a name links: a player's name to his page, a team's name, logo or
// abbreviation to its page. Every player or team named on a page, in HTML
// or in a chart's SVG, links through these, so the links are the same
// everywhere. In HTML the link is a `player-link` or `team-link`, which
// reads as the name and underlines on hover
export const siteBase = import.meta.env.BASE_URL.replace(/\/?$/, "/")

// a player's page, at a season if given
export const playerUrl = (id: string, season?: number) =>
  `${siteBase}player?id=${id}${season ? `&season=${season}` : ""}`

export const teamUrl = (abbrev: string) => `${siteBase}team?team=${abbrev}`
