// Local labels and coastlines even when the venue has no network.
import cities from "all-the-cities"
import { feature } from "topojson-client"
import { readFileSync, writeFileSync } from "node:fs"
const places = cities
  .filter(
    ({
      loc: {
        coordinates: [x, y],
      },
    }) => x >= -11 && x <= 15 && y >= 17 && y <= 40,
  )
  .sort((a, b) => b.population - a.population)
  .map((c) => [c.name, ...c.loc.coordinates, c.population, c.country])
const world = JSON.parse(
  readFileSync("node_modules/world-atlas/countries-50m.json", "utf8"),
)
const land = feature(world, world.objects.countries)
land.features = land.features.filter((f) =>
  /^(Algeria|Libya|Tunisia|Morocco|Spain|France|Portugal|Mali|Niger|W. Sahara|Mauritania|Italy|Chad|Burkina Faso|Nigeria|Senegal|Gambia|Guinea|Egypt)$/.test(
    f.properties.name,
  ),
)
writeFileSync("src/geography.json", JSON.stringify({ land, places }))
