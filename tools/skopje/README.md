# The map of Skopje

The Riviera is made up as the game starts. Skopje is not: its streets, houses, rivers and hills come from open data, which these scripts turn into the small files in `public/skopje`. The game only reads those, so none of this is needed to play or build it.

## Where the data comes from

- **Streets, buildings, water, land use, crossings, signals, bus stops:** [Overture Maps](https://overturemaps.org), release 2026-12-16.0, © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and Overture Maps Foundation, under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Some buildings are from Microsoft ML Buildings, also ODbL. The files in `public/skopje` are made out of this and are under the ODbL as well.
- **Names on shops, schools and hotels:** the places of the same release of Overture Maps, under the [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/).
- **Colours of roofs, what is green, and how long the shadows are in winter:** Copernicus Sentinel-2, contains modified Copernicus Sentinel data 2023–2025.
- **Trees and how high they are:** [High Resolution Canopy Height Maps](https://registry.opendata.aws/dataforgood-fb-forests/) by Meta and World Resources Institute, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Heights:** [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) by Mapzen on AWS, tiles `N41E020` to `N42E021`: SRTM, courtesy of the U.S. Geological Survey.
- **Streets that were missing:** OpenStreetMap as of December 2026, and [RoadDetections](https://github.com/microsoft/RoadDetections) by Microsoft, both under the ODbL.
- **Lanes, turn arrows, bus lanes and bicycle lines of the main roads:** OpenStreetMap as of December 2026, under the ODbL, in `lanes.json`.
- **Names on shops, banks, schools and offices, courts, petrol stations and the main station:** OpenStreetMap as of December 2026, under the ODbL.
- **What stands along the streets, and the colours of walls:** [Mapillary](https://www.mapillary.com), its map features and what could be measured from pictures by its contributors, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Only places and colours were taken from them.

The game says so beside the big map, and that must stay.

The landmarks are built by hand in `src/skopje`, and the houses in the middle of the city, and many schools, hospitals, banks and offices elsewhere, after what was seen of them in photographs, written down house by house in `looks.ts`. The oldest of them were made after looking at photographs; the malls and Cevahir Sky City after their outlines and heights and what is commonly known of them. What is in `notable.ts` was measured in photographs on Mapillary, but for St Panteleimon at Nerezi, which follows its outline and descriptions. The benches there were built by hand after what can be seen in Google Street View (May 2025). The entrance to the City Park, with the fountain Lotos, follows the dossier on it by [HERA](https://hera.org.mk/wp-content/uploads/2026/02/lotus-fountain.pdf), the [Museum of Public Art](https://museumofpublicart.com/en/umetnicki-dela/fontana-lotos/) and pictures of the park in [Rizovska Atanasovska et al.](https://doisrpska.nub.rs/index.php/GSFUBL/article/view/6626) No photograph is part of the game.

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

The map is 36.9 by 28.7 km, with every settlement of the ten municipalities of the city in it. It was made in two parts: first the city proper, 18.4 by 14.3 km (`FIRST` in `common.py`), and all that is worked on by hand below lies in there. The rest came later, and goes round that without changing it:

```sh
export AROUND=1 SKOPJE_OUT=/some/other/folder    # only the squares outside the first part, and not into public/skopje
for s in build homes edges gaps; do python tools/skopje/$s.py; done
made=$SKOPJE_OUT; unset AROUND SKOPJE_OUT
python tools/skopje/wide.py $made                # puts them round the city, and joins the streets of both
```

The last row of squares of the first part, in Dračevo, is made again with the rest: what had been downloaded ended in the middle of it.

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
python tools/skopje/free.py                 # last of all: frees the lanes that roads.mjs found something in
python tools/skopje/sites.py                 # only to fetch the building sites again, from OpenStreetMap
node tools/skopje/roads.mjs
```

## What is what

| Script          | What it does                                                                               |
| --------------- | ------------------------------------------------------------------------------------------ |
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
| `clear.py`      | Takes sheds off main roads, and steps from the ends of bridges                             |
| `look.mjs`      | Takes pictures of the finished city from any place, to compare with photographs            |
| `lanes.py`      | Keeps what OpenStreetMap tells of the lanes of main roads, in `lanes.json`                 |
| `avenues.py`    | Lays the main roads again, with as many lanes as they have, and paints them                |
| `boulevards.py` | What stands in the middle of the boulevards, along their kerbs and the ring                |
| `corners.py`    | Yards, bays, paint and trees round places that are built by hand                           |
| `stadiums.py`   | Numbers for the stands of `stadiums.ts`, and pitches without garden hedges across them     |
| `notable.py`    | Numbers for the houses in `notable.ts`; which are left to do is in `docs/skopje-places.md` |
| `free.py`       | Ends of bridges, seams in the paving, cars and lamps in lanes, alleys that ended in walls  |
| `parks.py`      | Yards and houses of the zoo, alleys of planes, and how high the lakes stand                |
| `roads.mjs`     | Drives every lane of the finished city and lists what stands in the way                    |

East is x, south is z, and the middle of the Stone Bridge is where both are 0. Heights are metres above the sea, less 200.
