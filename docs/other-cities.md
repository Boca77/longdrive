# How the tools need to be for other cities

This is a plan. **None of it is built**: today the tools make Skopje only, and running them for another place overwrites it. It says what has to change, in which order, and how to tell that each part is done. The steps for making a city afterwards are in `CLAUDE.md`, under "A new city".

## The aim

A new city is one settings file, one folder for its data and one folder for its landmarks. Nothing that is shared knows the name of any city.

```
cities/skopje.json            the numbers, read by the tools and by the game
cities/ohrid.json
tools/city/                   general scripts, the same for every city (now in tools/skopje)
tools/city/skopje/            corrections that are about places in Skopje, and its lanes.json, places.json ...
tools/city/ohrid/
public/skopje/*.sk            what the game loads
public/ohrid/*.sk
src/city/                     general code of the game (now in src/skopje)
src/city/skopje/              landmarks, monuments, places to start, races
src/city/ohrid/
```

Moving the files comes last. Everything before it works with the folders as they are now.

## The settings file

```json
{
  "id": "ohrid",
  "name": "Ohrid",
  "middle": { "lat": 41.113, "lon": 20.801 },
  "frame": { "x0": -2048, "x1": 2048, "z0": -2048, "z1": 2048 },
  "base": 600,
  "box": { "west": 20.765, "east": 20.837, "south": 41.086, "north": 41.14 },
  "elevation": ["N40E020", "N40E021", "N41E020", "N41E021"],
  "utm": "EPSG:32634",
  "trees": ["1202333233"],
  "satellite": { "square": "34T..", "days": [] },
  "rivers": { "main": null, "depth": {} },
  "wide": {},
  "marks": {},
  "spawns": []
}
```

- `middle`, `frame`, `box`, `elevation`, `utm` and `trees` come out of the small program in `CLAUDE.md`.
- `base` is the height that counts as nought. It is 200 for Skopje and has to lie **below the lowest ground**: `whole.py` writes the heights of bridges without a sign, so a city by the sea breaks with 200. The 600 is an example, to be checked against the elevation data.
- `satellite`: the square has to be looked up, and the winter days without clouds chosen by looking. Each day also needs where the sun stood.
- `rivers.main` is the river the whole city's water level follows. `null` has to be allowed: now the Vardar must be there or `water.py` stops.
- `wide` are streets with more lanes than the map tells, `marks` the houses drawn by hand, each with number, place and height.

## What has to change in the tools

| File                                                             | Now                                                                                 | How it needs to be                                                                                                       |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `common.py`                                                      | Middle, frame, `OUT` and `DATA` are Skopje's                                        | Reads the settings of the city named in `CITY`. **Without `CITY` it stops**, so that nothing is overwritten by accident  |
| `sheets.py`                                                      | Its own frame and `OUT`                                                             | The same settings; it must not import `common.py`, which needs `pyarrow`                                                 |
| `lanes.py`, `harvest.py`, `mapped.py`, `missing.py`, `places.py` | Their own middle, and 82736                                                         | One shared function from degrees to metres. Skopje keeps 82736 in these and 82731 in `common.py`, or its files change    |
| `fetch.py`, `images.py`, `lanes.py`, `places.py`, `sites.py`     | Each its own box                                                                    | `box`                                                                                                                    |
| `ground.py`, `around.py`                                         | Two elevation squares, one above the other, and `43` and `21` as their corner       | Any number of squares side by side, with the corner worked out                                                           |
| `images.py`                                                      | `34TEM`, seven days, four squares of tree heights                                   | From the settings                                                                                                        |
| `seen.py`                                                        | UTM zone, `E0`, `N0`, sun of each day, exactly four squares of trees                | Zone and sun from the settings, the corner from the picture itself (`images.py` stores it as `t`), any number of squares |
| `water.py`                                                       | Vardar, Treska and others by name, with depths and widths                           | `rivers`; without a main river, still water only                                                                         |
| `streets.py`                                                     | `WIDE`, and one street by name                                                      | `wide`                                                                                                                   |
| `houses.py`                                                      | `BAZAAR_AREA`, the Old Bazaar and the City Wall by name                             | Lists in the settings, which may be empty                                                                                |
| `whole.py`                                                       | `BY_HAND`, `TALL`, heights less 200, mosques and churches known by Macedonian words | `marks`, `base`, and words for each language                                                                             |
| `edges.py`, `missing.py`, `sites.py`                             | A few places and numbers of Skopje                                                  | Lists in the settings                                                                                                    |
| `far.mjs`, `sweep.ts`, `homes.py`                                | `public/skopje`, `src/skopje`                                                       | The folder of the city                                                                                                   |
| `lanes.json`, `places.json`, `missing.json`, `colours.json`      | Beside the scripts                                                                  | In the folder of the city                                                                                                |

The downloads need a folder for each city as well. `build.py` keeps `city.pkl` there and takes it again without looking whose it is.

These are about Skopje and stay with it: `quay.py`, `station.py`, `square.py`, `vlae.py`, `marks.py`, `boulevards.py`, `corners.py`, `parks.py`, `cyril.py`.

## What has to change in the game

| File                                           | Now                                                          | How it needs to be                                                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `src/skopje/lie.ts`                            | `AREA` and the 200 metres                                    | From the settings, chosen as the module loads. That is enough, for the page loads again when the map is changed             |
| `src/build/hire.ts`, `helper.ts`               | The worker is Skopje's                                       | The worker has to know the city **before** `lie.ts` loads, as it cannot read `localStorage`: give it as the worker's `name` |
| `region.ts`, `city.ts`                         | Load from `skopje/`                                          | Load from the folder of the city                                                                                            |
| `region.ts`, `raise.ts`, `world.ts` and others | Call landmarks, quay, station, square, zoo and park directly | Ask a list that each city gives: marks, monuments, what to trim, what to put up. An empty list has to work                  |
| `marks.ts`, `malls.ts`, `looks.ts`, `homes.ts` | One list for all                                             | One per city, so that numbers may repeat between cities                                                                     |
| `src/world/which.ts`                           | `riviera` or `skopje`; anything else is the Riviera          | A list of cities with their places to start. Names of places have to be unique, as the map is told by them                  |
| `src/game/game.ts`                             | Asks whether it is `skopje`                                  | Looks the map up in the list                                                                                                |
| `src/race/courses.ts`, `records.ts`            | `SKOPJE_COURSES`                                             | Races per city; none is allowed                                                                                             |
| `src/ui/ui.ts`                                 | Credit only for `skopje`                                     | Credit for every real city                                                                                                  |
| `latin.ts`                                     | Macedonian Cyrillic                                          | Other alphabets as they are needed                                                                                          |
| `vite.config.ts`                               | Knows the folder `/skopje/`                                  | Knows the folder of cities                                                                                                  |
| `tests/skopje.test.ts`                         | Everything together                                          | General tests run for every city; those of landmarks stay with theirs                                                       |

Landmarks load only with their own city, by `import()`, or everybody downloads all of them.

## In which order

Each step is a commit that leaves the game working.

1. **Keep a copy to compare with.** Download the data for Skopje and run `build.py` with the tools as they are, into another folder. The finished files in `public/skopje` cannot serve for this: many corrections were made in them afterwards.
2. **Settings for Skopje**, read by all the tools. Done when `build.py` gives the same files, byte for byte, as in step 1, and `git status` shows nothing in `public/skopje`.
3. **Lift the limits**: elevation, tree squares, no main river, empty lists, `base`. Compare again.
4. **The game**: settings, worker, folders, and the lists of landmarks. Done when `npm run check` passes and Skopje looks and drives as before.
5. **A small second city** of 4 by 4 km, without landmarks. Done when it loads, `roads.mjs` finds nothing in the way, and Skopje has not changed.
6. **Move the files** into the folders above, with nothing else in that commit.
7. **Bring the guides up to date**: `CLAUDE.md`, the README of the tools, and the PDF.

## What it needs

- Python with `numpy scipy shapely pyarrow requests pillow rasterio scikit-learn`.
- Network to `overturemaps-us-west-2.s3.us-west-2.amazonaws.com`, `s3.amazonaws.com`, `s3.us-west-2.amazonaws.com`, `sentinel-cogs.s3.us-west-2.amazonaws.com`, `graph.mapillary.com` and `overpass-api.de`. In a cloud session the last one may have to be allowed first.
- `MAPILLARY_TOKEN` for lamps, signs and colours. Steps 1 to 4 do without it.

## Not known yet

- Whether the houses' heights, learnt from the shadows in winter, come out well elsewhere. It needs clear winter days and some houses whose floors are counted.
- How a sea or a large lake at the edge of the map behaves. Skopje has neither; Ohrid would show it.
- Whether walls, roofs and street furniture that were made for Skopje look right in another country.
