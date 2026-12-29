# Cruisetta

A driving game for the browser: TypeScript, three.js, Vite. It has two maps. The **Riviera** is invented and made as the game starts (`src/world`). **Skopje** is the real city at 1:1 (`src/skopje`, data in `public/skopje`). This file is about how the second is made, **so that other cities can be made the same way**: for a new one begin at [A new city](#a-new-city). The same in more words, with pictures: `docs/making-cities-1-1.pdf`. Every script and source: `tools/skopje/README.md`.

## Commands

```sh
npm run dev      # the game on a local port
npm run check    # formatting, lint, tests and build: all must pass before a push
npx vitest run tests/skopje.test.ts    # only the city
```

## What 1:1 means

One unit is one metre. East is `x`, **south** is `z`, up is `y`. `x = z = 0` is the middle of the Stone Bridge (41.99707 N, 21.43322 E); heights are metres above the sea, less 200.

```
x = (lon - 21.43322) * 82736      about 111320 * cos(41.99707°)
z = -(lat - 41.99707) * 111132
```

Streets and outlines come from map data and are where they are in reality. Heights of houses are partly estimates. What nobody has seen (backs, roofs, courtyards) is a guess: say so when you report, and do not call it 1:1.

## How the city is made

1. **Map data.** `tools/skopje/fetch.py`, `images.py` and `build.py` turn Overture Maps/OpenStreetMap, terrain, tree heights and Sentinel-2 into the squares of 512 m in `public/skopje/*.sk`. The game reads only those. The city proper (`FIRST` in `common.py`) was made first and is worked on by hand; the villages of all ten municipalities round it were made later with `AROUND=1` and put there by `wide.py`.
2. **What stands along the streets.** `harvest.py` asks **Mapillary** for lamps, poles, signs, bins, posters and small pictures; `mapped.py` places them, `colours.py` measures the colours of walls.
3. **Corrections in place.** `mend.py`, `level.py`, `avenues.py`, `corners.py`, `parks.py`, `cyril.py` and others change the finished squares. Each runs once and does nothing the second time.
4. **Landmarks by hand.** A house with a `mark` number is drawn by its own function instead of the general one.

## The Mapillary API key

`harvest.py` needs an access token in the variable `MAPILLARY_TOKEN`. Nothing else does: the game, the tests and the build work without it.

- Get one: sign in at <https://www.mapillary.com/dashboard/developers>, register an application, copy its **client token** (it begins with `MLY|`).
- Use it, in quotes because of the `|`:

```sh
export MAPILLARY_TOKEN='MLY|your|token'
python tools/skopje/harvest.py $SKOPJE_DATA/seen    # can be stopped and started again
python tools/skopje/colours.py $SKOPJE_DATA/seen
python tools/skopje/mapped.py $SKOPJE_DATA/seen
```

- **Never** write the token into code, documents, commits, logs or anything under `src` or `public`: what the browser gets, everybody can read. If it leaks, make a new one.
- It goes in the header `Authorization: OAuth <token>`, not in the address.
- `GET https://graph.mapillary.com/map_features` and `/images` take `bbox=west,south,east,north`, `fields` and `limit` (2000 by default, 5000 at most). Searches are limited to 10,000 a minute. We ask for squares of 256 m.
- 401 or 403 means a bad token or a network that blocks `graph.mapillary.com`. Do not try again and again; ask.

## Building a place by hand

1. **Find it in the data.** Turn the coordinates of the photograph into `x, z` and look which houses are there. The outline in the data decides where walls are, not the eye.
2. **Get the direction right.** With `f = (height / 2) / tan(fov / 2)` in pixels, something `dx` right of the middle is at `heading + atan(dx / f)`. Headings in links are often some degrees off: correct them by a corner whose place is known.
3. **Measure.** Meet that ray with the wall to get how far along something is. Check heights by people, doors (2.1 m) and storeys (about 3 m).
4. **Build** a `Builder` (`(y: Yard, p: Plot) => void`) with `GeoBuilder`, and list it in `MARKS` (`marks.ts`) or `MALLS` (`malls.ts`). On a wall `u` runs to the right as seen from outside. No photograph goes into the game: everything is geometry and colour.
5. **Give it its number** in the squares with a script under `tools/skopje`, never by hand. **First look which numbers are used, in the data and in the code**: 1 to 119 may all be taken, and a double number puts up the wrong house.
6. **Look at it** from where the photograph was taken, side by side, and mend what differs. Then drive there: `y.block` and `y.stop` are what a car hits.
7. Add it to the tests, and to `tools/skopje/README.md` if there is a new script.

Examples to follow: `cyril.ts` (Ragusa, Diamond Mall, Ramstore), `zoofront.ts`, `lotos.ts`, `benches.ts`.

## Where things may come from

- **OpenStreetMap, Overture:** ODbL. **Mapillary:** CC BY-SA 4.0. Both may be measured. Their credit beside the big map (`index.html`) must stay.
- **Google Maps and Street View:** Google's terms restrict tracing and digitising. Do not download its pictures in bulk, commit them, or put them in the game. Prefer Mapillary or photographs of our own for anything that is measured.
- Imitations of brands and shop names are drawn plainly, as they are seen from the street.

## Traps

- `zoo.ts`, `zoofront.ts`, `malls.ts` and `cyril.ts` are in circles of imports: what runs as a module loads must not call into another of them. Export `function`, not `const`, for builders.
- A house that gets a `mark` loses its row in `looks.ts`: delete the row, or a test fails.
- `git checkout public/skopje/<file>.sk` before running a changed script again, for it does nothing the second time. Only do so if nothing else in that file is uncommitted.
- A whole city takes much memory: `WORKERS=2` for `build.py` if the computer has 16 GB and other things are open. Once it begins to swap, a build of ten minutes takes an hour.
- `build.py` keeps streets and heights in `city.pkl`: after a change to the settings, `streets.py` or `relief.py` it needs `AFRESH=1`.
- Run the tests of the city apart from the others; all at once they can run into the time limit.

## A new city

**The quick way:** `npm run dev`, then **+ New city** on the title screen (`tools/picker`): click on a map, choose 2 to 8 km, and it writes `src/cities/picked/<city>.json`, runs the general tools below and lists the city as a map. `python tools/picker/pick.py Ohrid 41.113 20.801 4` does the same. Such a city has its streets and outlines 1:1, but no landmarks; whatever is built by hand comes after, as below. What belongs to San Francisco alone stands behind `SAN_FRANCISCO`, and `PLASTER` in `where.ts` tells how plain houses look. For a city that is to be looked after by hand, begin with the steps below instead.

All that is about one city only stands in one file, `src/cities/<city>.json`: the tools read it through `tools/skopje/where.py`, the game through `src/skopje/where.ts`. **Always set `CITY` for the tools: without it they write into `public/skopje`, and Skopje is overwritten.** The files of a city go to `public/<city>`, its downloads to `CITY_DATA`. San Francisco (`src/cities/san-francisco.json`) is the example to follow.

```sh
export CITY=san-francisco CITY_DATA=/some/folder PYTHONPATH=$PWD/tools/skopje
```

**In the game** a city is a map like the others: list it in `MAPS` (`src/world/which.ts`), with its file in `CITIES` (`src/skopje/where.ts`), its places to start and its sights (San Francisco's are in `src/skopje/bay.ts`), and its landmarks (`golden.ts`: each city counts its marks from one, see `known` in `marks.ts`). Whatever was built by hand for Skopje stands behind `SKOPJE` from `where.ts`, and so must anything new that only belongs there. **Statues** are asked for by name (`figures.ts`), stand on what `plinths.ts` builds, and are modelled out of soft shapes in `sculptures.ts` and `clay.ts`; `casts.ts` has the nearest made first, rough at once and fine once somebody is close. What hangs on the walls of plain houses, such as rain pipes, coolers and dishes, comes from `fittings.ts`. `VITE_CITY` chooses the city for tests and tools.

Do it in this order, and commit after each step:

1. **Look whether there is enough.** Compare the city on openstreetmap.org (are the houses there?) and mapillary.com (are the streets photographed?). Where there is no Mapillary, lamps, signs and wall colours stay made up.
2. **Choose the middle and the size.** A place everybody knows, such as a bridge or a square. The width and height have to be whole multiples of 1024 m, and the edges multiples of 512 m. Begin small: 4 by 4 km shows whether everything works.
3. **Work out the numbers:**

```python
import math
lat, lon = 41.1130, 20.8010                  # the middle of the new city; here Ohrid
east, west, north, south = 4, 4, 3, 3        # how far the map goes from there, in km
kx = 111320 * math.cos(math.radians(lat)); w, e = lon - west * 1000 / kx, lon + east * 1000 / kx
s, n = lat - south * 1000 / 111132, lat + north * 1000 / 111132
def key(a, o, z=10):                         # the squares that tree heights come in
    x = int((o + 180) / 360 * 2**z); y = int((1 - math.asinh(math.tan(math.radians(a))) / math.pi) / 2 * 2**z)
    return ''.join(str((x >> i & 1) + 2 * (y >> i & 1)) for i in range(z - 1, -1, -1))
corners = [(a, o) for a in (s, n) for o in (w, e)]
print('KX        ', round(kx))
print('W, E, S, N', *(round(v, 3) for v in (w, e, s, n)))
print('elevation ', sorted({f"{'NS'[a < 0]}{abs(math.floor(a)):02}{'EW'[o < 0]}{abs(math.floor(o)):03}" for a, o in corners}))
print('UTM       ', f'EPSG:{326 if lat >= 0 else 327}{int((lon + 180) // 6) + 1:02}')
print('trees     ', sorted({key(a, o) for a, o in corners}))
```

4. **Write `src/cities/<city>.json`** with those numbers:

| Key               | What it says                                                                                                                                                                                                                                                                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `middle`, `area`  | Where `x = z = 0` is, and the frame. `kx` is `null`, to be worked out; only Skopje has a rounded one                                                                                                                                                                                                                                                                  |
| `town`            | Only for a large map: the part that is painted in finer detail from afar, and was made first. The rest is then in `wide.webp`                                                                                                                                                                                                                                         |
| `floor`           | Metres over the sea from which the game counts: below the lowest ground or sea bed, for heights on decks cannot be less                                                                                                                                                                                                                                               |
| `boxes`           | West, east, south, north to download: `fetch`, and others only where they differ                                                                                                                                                                                                                                                                                      |
| `ground`          | `skadi` with `bare: false`, or a laser survey with `bare: true`, which needs no guess of what is house and what is hill                                                                                                                                                                                                                                               |
| `horizon`         | Elevation squares, all that lie within `reach` (25600 m, and `step` 256, will do; a wide map needs more)                                                                                                                                                                                                                                                              |
| `utm`, `sentinel` | Zone, square and clear days in winter; the days are only needed where nobody has measured the houses                                                                                                                                                                                                                                                                  |
| `crowns`          | Squares of tree heights                                                                                                                                                                                                                                                                                                                                               |
| `water`           | The names of its river, or how high the `sea` stands                                                                                                                                                                                                                                                                                                                  |
| `streets`         | How steep they are before they are cut into the hill, how stiffly they bend, whether long tunnels are kept (`tunnels`: without, streets end at the portals), which stay open all the same by name (`through`), how much higher bridges pass (`over`), and where the map is wrong: streets it puts under ground (`level`) and ramps that cross only on paper (`joins`) |
| `spans`           | Great bridges: two points on each, and how high the road runs at so many metres from the first. The tools hold the road there, `spans.ts` hangs it up. `cut`: where it runs through a hill in the open                                                                                                                                                                |
| `houses`          | The highest there are, in metres and floors; anything above is taken for a mistake                                                                                                                                                                                                                                                                                    |
| `invent`          | Whether garden walls, parked rows, poles and containers are made up. `false` for a new city                                                                                                                                                                                                                                                                           |

Look for what the city has measured itself (heights of houses, trees, ground) and add it to `survey.py`: that is far better than anything seen from space. Its licence has to allow it.

Skopje must come out the same as before: `git status` shows no change in `public/skopje`, and all tests pass.

5. **Run the general tools:** `fetch.py`, `images.py`, `survey.py` where there is a survey, `seen.py`, `build.py`, `around.py`, `far.*`, then `harvest.py`, `colours.py`, `mapped.py` with the Mapillary token, then `places.py`, `known.py`, `lanes.py`, `avenues.py`. A city that has landmarks of its own gets a script such as `bay.py`, which comes last. 6. **Leave out what is about Skopje:** (these scripts refuse to run for another city) `quay.py`, `station.py`, `square.py`, `vlae.py`, `marks.py`, `boulevards.py`, `corners.py`, `parks.py`, `cyril.py`, the hand-written lists in `looks.ts`, and all landmarks and monuments in `src/skopje`. Read `mend.py`, `level.py`, `homes.py`, `halls.py` and `edges.py` before running them: they are partly general. 7. **Drive it.** `roads.mjs` drives every lane and lists what stands in the way. Mend that before any landmark. 8. **Build landmarks**, the ten that people know first, as described under [Building a place by hand](#building-a-place-by-hand). 9. **Credits.** Every source used is named beside the big map and in the README of the tools.

What to ask the user for: the name of the city and its middle, how large the map should be, ten places that must be right, and for each of those four to eight photographs with the place they were taken from: straight on, both corners, along the street, and details such as signs. Photographs of their own or from Mapillary are best.
