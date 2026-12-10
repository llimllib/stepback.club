// The notes as an RSS feed, at /nba/notes.xml: each note's headline, deck
// and link, newest first. A note's chart is drawn by JS, so a feed reader
// gets the deck and a link to the note, not its body
import rss from "@astrojs/rss"
import type { APIContext } from "astro"
import { getCollection } from "astro:content"

export async function GET(context: APIContext) {
  const base = import.meta.env.BASE_URL.replace(/\/?$/, "/")
  const notes = (await getCollection("notes")).sort(
    (a, b) => b.data.date.getTime() - a.data.date.getTime(),
  )
  return rss({
    title: "Step Back Club notes",
    description: "Charts with a sentence or two about why.",
    site: new URL(base, context.site),
    // /nba/notes/x, not /nba/notes/x/: Caddy serves a path ending in a
    // slash from its index.html, and a note is notes/x.html
    trailingSlash: false,
    items: notes.map(n => ({
      title: n.data.title,
      description: n.data.deck || undefined,
      pubDate: n.data.date,
      link: `${base}notes/${n.id}`,
    })),
  })
}
