// The site's team logos, in public/logos/: each franchise's current logo as
// <abbrev>.png, and older ones as <abbrev>-<first season>.png, listed in
// eraLogos in src/kit/teams.ts. They're ours rather than ESPN's, so a
// change at ESPN can't break them and exports never depend on its CORS.
//
//   node scripts/logos.mjs           # check every logo file is there
//   node scripts/logos.mjs --fetch   # download ESPN's current logos again
//
// --fetch resizes them to 200px, twice the largest they're shown (the
// header's logo box), with sharp, which Astro already depends on. An older
// logo is added by hand: its file, and a line in eraLogos
import fs from "node:fs"
import { currentTeams, eraLogos } from "../src/kit/teams.ts"

const DIR = "public/logos"
const SIZE = 200
// ESPN's logo CDN uses the NBA abbreviation, except for these two
const espnCodes = { NOP: "no", UTA: "utah" }

if (process.argv.includes("--fetch")) {
  const { default: sharp } = await import("sharp")
  fs.mkdirSync(DIR, { recursive: true })
  for (const team of currentTeams) {
    const code = espnCodes[team] ?? team.toLowerCase()
    const res = await fetch(
      `https://a.espncdn.com/i/teamlogos/nba/500/${code}.png`,
    )
    if (!res.ok) throw new Error(`${team}: ${res.status}`)
    const out = `${DIR}/${team.toLowerCase()}.png`
    await sharp(Buffer.from(await res.arrayBuffer()))
      .resize(SIZE, SIZE, { fit: "inside" })
      .png({ compressionLevel: 9, palette: true, quality: 90 })
      .toFile(out)
    console.error(`${team}: ${out}`)
  }
}

const files = [
  ...currentTeams.map(t => `${t.toLowerCase()}.png`),
  ...eraLogos.map(l => l.file),
]
const missing = files.filter(f => !fs.existsSync(`${DIR}/${f}`))
const extra = fs.readdirSync(DIR).filter(f => !files.includes(f))
if (extra.length) console.error(`not used: ${extra.join(", ")}`)
if (missing.length) {
  console.error(`missing from ${DIR}: ${missing.join(", ")}`)
  process.exit(1)
}
console.error(`${files.length} logos in ${DIR}`)
