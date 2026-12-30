# The map of Skopje

The Riviera is made up as the game starts. Skopje is not: its streets, houses, rivers and hills come from open data, which these scripts turn into the small files in `public/skopje`. The game only reads those, so none of this is needed to play or build it.

## Where the data comes from

- **Streets, buildings, water, land use, crossings, signals, bus stops:** [Overture Maps](https://overturemaps.org), release 2026-12-16.0, © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and Overture Maps Foundation, under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Some buildings are from Microsoft ML Buildings, also ODbL. The files in `public/skopje` are made out of this and are under the ODbL as well.
- **Names on shops, schools and hotels:** the places of the same release of Overture Maps, under the [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/).
- **Colours of roofs, what is green, and how long the shadows are in winter:** Copernicus Sentinel-2, contains modified Copernicus Sentinel data 2023–2025.
- **Trees and how high they are:** [High Resolution Canopy Height Maps](https://registry.opendata.aws/dataforgood-fb-forests/) by Meta and World Resources Institute, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Heights:** [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) by Mapzen on AWS, tiles `N41E020` to `N42E021`: SRTM, courtesy of the U.S. Geological Survey.
- **How high the houses in the centre are:** the [laser survey](https://aknlidarappprod.katastar.gov.mk/areclidarportal/index_en.html) of the Agency for Real Estate Cadastre (АКН), the points of `Skopje_Centar`, downloaded on 29 December 2026: 1.8 square km between Rekord and the Old Bazaar. The portal names no licence; the owner of the game says that the agency allows its use. The measured heights are in `heights.json`. Everywhere else in Skopje, and for some 250 houses in there that were built since, stand under trees or lie at the edge, heights are as they were: partly estimates.
- **What was mapped since:** OpenStreetMap as of 29 December 2026, under the ODbL, in `newer.json`. The heights of those houses are guesses.
- **Streets that were missing:** OpenStreetMap as of December 2026, and [RoadDetections](https://github.com/microsoft/RoadDetections) by Microsoft, both under the ODbL.
- **Lanes, turn arrows, bus lanes and bicycle lines of the main roads:** OpenStreetMap as of December 2026, under the ODbL, in `lanes.json`.
- **Names on shops, banks, schools and offices, courts, petrol stations and the main station:** OpenStreetMap as of December 2026, under the ODbL.
- **What stands along the streets, and the colours of walls:** [Mapillary](https://www.mapillary.com), its map features and what could be measured from pictures by its contributors, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Only places and colours were taken from them.

The game says so beside the big map, and that must stay.

The landmarks are built by hand in `src/skopje`, and the houses in the middle of the city, and many schools, hospitals, banks and offices elsewhere, after what was seen of them in photographs, written down house by house in `looks.ts`. The oldest of them were made after looking at photographs; the malls and Cevahir Sky City after their outlines and heights and what is commonly known of them. What is in `notable.ts` was measured in photographs on Mapillary, but for St Panteleimon at Nerezi, which follows its outline and descriptions. The benches there were built by hand after what can be seen in Google Street View (May 2025). The entrance to the City Park, with the fountain Lotos, follows the dossier on it by [HERA](https://hera.org.mk/wp-content/uploads/2026/02/lotus-fountain.pdf), the [Museum of Public Art](https://museumofpublicart.com/en/umetnicki-dela/fontana-lotos/) and pictures of the park in [Rizovska Atanasovska et al.](https://doisrpska.nub.rs/index.php/GSFUBL/article/view/6626) No photograph is part of the game.

## Any other city, picked on a map

```sh
python3 -m venv tools/.venv && tools/.venv/bin/pip install -r tools/picker/requirements.txt    # once
npm run dev                                                                                   # then: + New city
```

The page sends the place to `tools/picker/serve.ts`, which only `npm run dev` has and which only listens to this computer, and that runs `tools/picker/pick.py`:

1. It works out the frame, the squares of heights and trees, and the zone from the place alone.
2. It downloads Overture Maps, Terrain Tiles, tree heights and Sentinel-2, into `~/.cache/cruisetta/<city>` or `CITY_DATA`. What is there already for the same frame is not fetched again.
3. `look.py` looks for the sea or the longest river, the lowest ground, the names of quarters, streets to start from and places worth finding, and adds them to `src/cities/picked/<city>.json`.
4. It runs `seen.py`, `build.py`, `around.py`, `far.*`, `places.py` and `known.py`. With `MAPILLARY_TOKEN` set also `harvest.py`, `colours.py` and `mapped.py`.

The city is on the title screen once all of that is done. To keep it, commit `src/cities/picked/<city>.json`, `public/<city>` and `tools/cities/<city>`; to be rid of it, delete those three. It needs macOS, Linux or WSL.

What is not measured: most heights of houses where the map has none, fronts, windows, and wall colours without Mapillary. The ground comes from heights 30 m apart. North American cities get bay windows and shingles, all others plaster and clay roofs. There are no landmarks, races or workshops, and long tunnels are left out.

The search on the page asks [Nominatim](https://operations.osmfoundation.org/policies/nominatim/), and its map shows the [tiles of OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/); both only in the browser of whoever picks a city.

## San Francisco

`CITY=san-francisco` has the same scripts make San Francisco, in `public/san-francisco`: the whole city, 15 by 15 km from the hills of Marin to the county line and from the ocean to Yerba Buena Island, with Union Square at its nought. See [A new city](../../CLAUDE.md#a-new-city). It is made of Overture Maps, Sentinel-2, the tree heights and Terrain Tiles (`N37W123`, `N38W123`, `N37W122`, `N38W122`, for the horizon only) as above, and of:

- **Heights of the ground:** the laser survey [CA_SanFrancisco_B23](https://www.usgs.gov/3d-elevation-program), one metre apart, courtesy of the U.S. Geological Survey. In the public domain.
- **Heights of houses that the map has none of, and which have a ridge:** [Building Footprints](https://data.sfgov.org/d/ynuv-fyni), City and County of San Francisco, under the [PDDL](https://opendatacommons.org/licenses/pddl/1-0/).
- **What stands along the streets, and the colours of walls:** [Mapillary](https://www.mapillary.com), under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/): lamps, poles, traffic signs, hydrants, parking meters, letter boxes, benches, bins, zebras and shops.
- **Names over doors, courts, and the lanes of main roads:** OpenStreetMap.
- **Trees along the streets:** [Street Tree Inventory](https://data.sfgov.org/d/tkzw-k3nq), San Francisco Public Works, under the PDDL.

```sh
export CITY=san-francisco CITY_DATA=/some/folder PYTHONPATH=$PWD/tools/skopje
# fetch.py as below, in $CITY_DATA, then there as well:
python $PYTHONPATH/images.py && python $PYTHONPATH/survey.py
# and back here:
python tools/skopje/seen.py && python tools/skopje/build.py && python tools/skopje/around.py
node tools/skopje/far.mjs $CITY_DATA/far.rgb && python tools/skopje/far.py $CITY_DATA/far.rgb
MAPILLARY_TOKEN=... python tools/skopje/harvest.py $CITY_DATA/seen
python tools/skopje/colours.py $CITY_DATA/seen
python tools/skopje/places.py                # the names; and main.json for the lanes, see lanes.py
python tools/skopje/lanes.py $CITY_DATA/main.json
# These change the finished squares, in this order, each time that build.py has been run:
python tools/skopje/mapped.py $CITY_DATA/seen && python tools/skopje/known.py
python tools/skopje/avenues.py && python tools/skopje/bay.py
```

The landmarks are in `src/skopje/golden.ts`: Transamerica Pyramid, Coit Tower, Salesforce Tower, 555 California Street, Ferry Building, City Hall, Grace Cathedral, Saints Peter and Paul, the ballpark, the Dragon Gate, Dewey's column, the first tower and the cables of the Bay Bridge, and the bricks of Lombard Street. Their outlines are those of the map, their heights are the published ones, and their fronts were compared with a few pictures on Mapillary. Backs, roofs and details are guesses.

What is measured only in part:

- **The same lamp or bin is often seen several times**, some metres apart. Lamps and poles stand at least 22 m from each other on one side of a street, bins and boxes 14 m, so their number is an estimate.
- **Which sort of rail a balcony has** (`balcony.ts`), and **the machines, ducts and skylights on large level roofs** (`rooftop.ts`), are made up.
- Stains, cracks and bare plaster on the walls, and the flats that are painted in another colour than the rest of their block, are made up in `facade.ts`. Blocks that were matched to photographs (`looks.ts`) only get the stains.
- **Bay windows, garages, cornices and fire escapes** (`bayfront.ts`) are on walls that look at a street, but which house has them is made up.
- **The great bridges** have their towers where the map has them, and their published heights. How high the road runs between those is a smooth line (`spans` in the settings).
- **Yerba Buena Tunnel** and the short tunnels of the Presidio, of Veterans Boulevard and of Geary Boulevard are open cuts, or run over the land: the game has no tunnels. Those of Broadway, Stockton Street and others are shut.
- **The hills of Marin** are not in the laser survey, so they come from the coarser heights of the horizon.

Three things are decided otherwise than for Skopje, and are not measured:

- **Tunnels** longer than 150 m are left out, for they would come out on top of the hill: Broadway and Stockton Street end at the portals (`portals` in `streets.py`).
- **Houses that a street runs through** are opened where it does: the Transit Center, and the towers and the anchorage of the Bay Bridge (`open` in `houses.py`).
- **Bridges** pass 0.6 m higher than usual (`over` in the file of the city), for wide streets slope under a stiff deck.

## Making it again

Python 3.12 or later with `numpy scipy shapely pyarrow requests pillow rasterio scikit-learn`, and a folder for the downloads:

```sh
export SKOPJE_DATA=/some/folder PYTHONPATH=$PWD/tools/skopje
cd $SKOPJE_DATA
for k in infrastructure land land_cover land_use water; do python $PYTHONPATH/fetch.py $k base; done
python $PYTHONPATH/fetch.py building buildings
for k in segment connector; do python $PYTHONPATH/fetch.py $k transportation; done
python $PYTHONPATH/fetch.py place places
python $PYTHONPATH/images.py
for n in N41E020 N42E020 N41E021 N42E021; do
  curl -O https://s3.amazonaws.com/elevation-tiles-prod/skadi/${n:0:3}/$n.hgt.gz
done
cd -
python tools/skopje/seen.py                  # what is seen from above: roofs, shadows, trees
python tools/skopje/build.py                 # the city; AFRESH=1 after a change to streets, water or heights
python tools/skopje/around.py                # the mountains on the horizon
node tools/skopje/far.mjs $SKOPJE_DATA/far.rgb && python tools/skopje/far.py $SKOPJE_DATA/far.rgb
```

Without its last four kilometres in the east the map is 36.9 by 28.7 km, with every settlement of the ten municipalities of the city in it. It was made in two parts: first the city proper, 18.4 by 14.3 km (`FIRST` in `common.py`), and all that is worked on by hand below lies in there. The rest came later, and goes round that without changing it:

```sh
export AROUND=1 SKOPJE_OUT=/some/other/folder    # only the squares outside the first part, and not into public/skopje
for s in build homes edges gaps; do python tools/skopje/$s.py; done
made=$SKOPJE_OUT; unset AROUND SKOPJE_OUT
python tools/skopje/wide.py $made                # puts them round the city, and joins the streets of both
```

The last row of squares of the first part, in Dračevo, is made again with the rest: what had been downloaded ended in the middle of it.

Last came four kilometres more in the east, from Kadino and Petrovec to the airport, 41 by 28.7 km in all. They need no large downloads, only what [Overpass](https://overpass-api.de) answers about OpenStreetMap, and change none of the squares that were there. `area.x1` in `src/cities/skopje.json` says how far the map goes:

```sh
export CITY_DATA=/some/folder CITY_X0=11264 SKOPJE_OUT=/some/empty/folder
python tools/skopje/osm.py ways.json houses.json land.json things.json     # the answers; see osm.py for what to ask
python tools/skopje/east.py land
for k in 0 1 2 3; do python tools/skopje/east.py squares $k 4 & done; wait
python tools/skopje/east.py file
made=$SKOPJE_OUT; unset CITY_X0 SKOPJE_OUT
python tools/skopje/east.py join $made             # needs public/skopje/city.sk as it was before
python tools/skopje/airport.py                     # runway, taxiways, aprons, terminal and tower
node tools/skopje/roads.mjs roads.json; python tools/skopje/east.py clear roads.json
```

Out there the streets, the outlines of the terminal, the runway and the aprons are out of OpenStreetMap. **Made up** are how the terminal and the tower look and how high they are, the aircraft, the widths of the taxiways, some 3,000 houses along village lanes where nobody has drawn any, and the trees. The hills in the north are rough, for their heights are 320 m apart.

Then what is seen along the streets out there, with the same scripts as for the city, which leave the first part as it is:

```sh
export AROUND=1 MAPILLARY_TOKEN=...
python tools/skopje/harvest.py $SKOPJE_DATA/seen
python tools/skopje/colours.py $SKOPJE_DATA/seen
python tools/skopje/mapped.py $SKOPJE_DATA/seen
python tools/skopje/places.py                    # names, courts and roofs from the downloads of Overture Maps
python tools/skopje/known.py
```

Mapillary has been along the main roads and through most of the larger places, but not down every lane. Where it has been, lamps, poles, bins and signs stand where they are, and walls have colours that were measured in the neighbourhood, not house by house. Everywhere else those are likely ones, as heights, windows and garden walls are all over the outer part.

After that, the finished files are worked on in place. These need `opencv-python` as well, and no downloads but the last two:

```sh
python tools/skopje/mend.py                  # streets that are missing, from missing.json
python tools/skopje/quay.py                  # the quay of the Vardar
MAPILLARY_TOKEN=... python tools/skopje/harvest.py $SKOPJE_DATA/seen
python tools/skopje/mapped.py $SKOPJE_DATA/seen
python tools/skopje/level.py                 # river banks, bridges for people, the city behind the quay
python tools/skopje/places.py                # only to fetch the names again, from OpenStreetMap
python tools/skopje/known.py                 # names on walls, courts to play on, petrol stations
python tools/skopje/station.py               # the railway through the middle, back on its viaduct
python tools/skopje/square.py                # Macedonia Square: level ground, its trees, nothing that is not there
python tools/skopje/vlae.py                  # Porta Vlae: its numbers and heights, cars and trees along it
python tools/skopje/halls.py                 # level ground under large halls
python tools/skopje/homes.py                 # family houses that were taken for flats
python tools/skopje/marks.py                 # numbers for the landmarks built by hand outside the centre
python tools/skopje/edges.py                 # greenhouses in the fields, and houses that stand wall to wall
python tools/skopje/gaps.py                  # what gave way to lanes and car parks; needs the downloads
python tools/skopje/lanes.py main.json       # only to fetch the lanes again, see there
python tools/skopje/avenues.py               # main roads with the lanes they have
python tools/skopje/boulevards.py            # lamps, hedges and posts along the boulevards
python tools/skopje/corners.py               # the ground about places that are built by hand
python tools/skopje/parks.py                 # the zoo and the city park, their yards, trees and lakes
python tools/skopje/cyril.py                # the garage below Ragusa, and the ground before Diamond Mall and Ramstore
python tools/skopje/stadiums.py             # stadiums as single houses, stands the map lacks, hedges off the pitches; needs the downloads
python tools/skopje/notable.py              # the National Bank, MRT, five hotels, Komedija, Alaca mosque, Nerezi
python tools/skopje/bridges.py              # bridges that the quay cost, the bridge of the civilizations, Vlajko
python tools/skopje/forecourts.py           # no garden hedges between the pumps of petrol stations
python tools/skopje/gerov.py                # Luka Gerov street in Gjorče Petrov, after photographs
python tools/skopje/free.py                 # frees the lanes that roads.mjs found something in
python tools/skopje/newer.py                # what OpenStreetMap has got since, from newer.json
python tools/skopje/laser.py $SKOPJE_DATA/laser   # only to measure the houses again, into heights.json
python tools/skopje/heights.py              # last of all: houses in the centre as high as measured
python tools/skopje/sites.py                 # only to fetch the building sites again, from OpenStreetMap
node tools/skopje/roads.mjs
```

## What is what

| Script          | What it does                                                                               |
| --------------- | ------------------------------------------------------------------------------------------ |
| `where.py`      | Which city it is about: reads `src/cities/<city>.json`                                     |
| `survey.py`     | Downloads what a city has measured itself: ground, heights of houses, trees                |
| `fetch.py`      | Downloads the part of one kind of data that covers the city                                |
| `images.py`     | Downloads the pictures from above                                                          |
| `ground.py`     | Bare ground, out of heights that have houses and trees in them                             |
| `streets.py`    | The network of streets: how wide, how many lanes, and how high they run                    |
| `crossings.py`  | Stop lines, giving way, arrows, zebras, and boards that name the streets ahead             |
| `water.py`      | Rivers and lakes                                                                           |
| `relief.py`     | The finished heights, cut to fit the streets and rivers                                    |
| `houses.py`     | What each building is for, how high it is and what roof it has                             |
| `seen.py`       | Roofs, greenery, trees and likely heights of houses, as seen from above                    |
| `whole.py`      | Which buildings are landmarks that the game builds by hand                                 |
| `plots.py`      | Gardens and their walls, places to park, poles with wires, containers, posters             |
| `tiles.py`      | Cuts it all into squares of 512 m                                                          |
| `build.py`      | Runs all of that and writes `city.sk` and the squares, four to a file                      |
| `sheets.py`     | Reads and writes the finished files, for all the scripts below                             |
| `missing.py`    | Looks for streets the map does not have, and lists them in `missing.json`                  |
| `mend.py`       | Adds them, with kerbs and garden walls, and joins them to the others                       |
| `quay.py`       | Both banks of the Vardar: walls, stairs, and the walks along them                          |
| `harvest.py`    | Downloads what Mapillary knows of each square, and a few small pictures of it              |
| `colours.py`    | Measures the colours of walls in those, and lists them in `colours.json`                   |
| `bay.py`        | San Francisco: numbers of its landmarks, lanes of the great bridges, the skyline           |
| `mapped.py`     | Lamps, poles, wires, signs, posters, bins and shops where they really are                  |
| `level.py`      | Puts right heights by the water and under bridges, which space cannot measure              |
| `places.py`     | Fetches what has a name from OpenStreetMap, and lists it in `places.json`                  |
| `known.py`      | Puts those names on the walls, lays out courts and petrol stations                         |
| `station.py`    | The viaduct of the main station, its tracks and platforms, from `station.json`             |
| `square.py`     | Levels Macedonia Square, plants its trees, clears what never stood there                   |
| `vlae.py`       | Gives the five halls of Porta Vlae their numbers, and dresses their street                 |
| `halls.py`      | Levels the ground where the roofs of large halls were taken for hills                      |
| `homes.py`      | Makes houses of what was taken for flats, from Kisela Voda to Aerodrom                     |
| `marks.py`      | Numbers what is built by hand outside the centre, and drops false houses                   |
| `edges.py`      | Tells greenhouses from houses, and cuts joined outlines into the houses in them            |
| `gaps.py`       | Puts back garages, halls and stands, and the floors of houses above lanes                  |
| `wide.py`       | Puts the villages and towns round the city, and ties their streets to its own              |
| `osm.py`        | Turns answers of Overpass into the tables that the other scripts read                      |
| `east.py`       | Makes the four kilometres in the east, and joins them to the map                           |
| `airport.py`    | Lays out the airport: runway, taxiways, aprons and what is painted on them                 |
| `clear.py`      | Takes sheds off main roads, and steps from the ends of bridges                             |
| `look.mjs`      | Takes pictures of the finished city from any place, to compare with photographs            |
| `../bench/`     | Two plain buildings alone, to work on their looks: `/tools/bench/` in `npm run dev`        |
| `lanes.py`      | Keeps what OpenStreetMap tells of the lanes of main roads, in `lanes.json`                 |
| `avenues.py`    | Lays the main roads again, with as many lanes as they have, and paints them                |
| `boulevards.py` | What stands in the middle of the boulevards, along their kerbs and the ring                |
| `corners.py`    | Yards, bays, paint and trees round places that are built by hand                           |
| `stadiums.py`   | Numbers for the stands of `stadiums.ts`, and pitches without garden hedges across them     |
| `notable.py`    | Numbers for the houses in `notable.ts`; which are left to do is in `docs/skopje-places.md` |
| `bridges.py`    | Decks for streets that lay in the river, both ends of the bridge of the civilizations      |
| `forecourts.py` | Takes hedges, walls and gates out of the forecourts of petrol stations                     |
| `gerov.py`      | Fences, poles, trees, houses and paint along Luka Gerov street                             |
| `free.py`       | Ends of bridges, seams in the paving, cars and lamps in lanes, alleys that ended in walls  |
| `newer.py`      | Tracks, a bridge, halls, houses and roofs over the toll and the borders, mapped since      |
| `laser.py`      | Measures the houses in the centre in the laser survey of AKN, for `heights.json`           |
| `shown.mjs`     | What the game shows in the centre, for `laser.py` to compare                               |
| `heights.py`    | Gives the houses in the centre those heights                                               |
| `parks.py`      | Yards and houses of the zoo, alleys of planes, and how high the lakes stand                |
| `roads.mjs`     | Drives every lane of the finished city and lists what stands in the way                    |

East is x, south is z, and the middle of the Stone Bridge is where both are 0. Heights are metres above the sea, less 200.
