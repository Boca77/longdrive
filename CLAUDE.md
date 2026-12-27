# Cruisetta

A driving game for the browser: TypeScript, three.js, Vite. It has two maps. The **Riviera** is invented and made as the game starts (`src/world`). **Skopje** is the real city at 1:1 (`src/skopje`, data in `public/skopje`). This file is mostly about how the second is made. The same in more words, with pictures: `docs/making-cities-1-1.pdf`. Every script and source: `tools/skopje/README.md`.

## Commands

```sh
npm run dev      # the game on a local port
npm run check    # formatting, lint, tests and build: all must pass before a push
npx vitest run tests/skopje.test.ts    # only the city
```

## What 1:1 means

One unit is one metre. East is `x`, **south** is `z`, up is `y`. `x = z = 0` is the middle of the Stone Bridge (41.99707 N, 21.43322 E); heights are metres above the sea, less 200.

```
x = (lon - 21.43322) * 82736      82736 = 111320 * cos(41.99707°)
z = -(lat - 41.99707) * 111132
```

Streets and outlines come from map data and are where they are in reality. Heights of houses are partly estimates. What nobody has seen (backs, roofs, courtyards) is a guess: say so when you report, and do not call it 1:1.

## How the city is made

1. **Map data.** `tools/skopje/fetch.py`, `images.py` and `build.py` turn Overture Maps/OpenStreetMap, terrain, tree heights and Sentinel-2 into the squares of 512 m in `public/skopje/*.sk`. The game reads only those.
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
- Run the tests of the city apart from the others; all at once they can run into the time limit.

## Another city

The tools are written for Skopje. For another one, change the middle and the frame (`common.py`, `sheets.py`, `AREA` in `src/skopje/lie.ts`), the box in `fetch.py`, the elevation and satellite tiles, and the coordinates that `harvest.py`, `mapped.py`, `lanes.py`, `missing.py` and `places.py` hold themselves. The scripts of step 3 are about places in Skopje and have to be written anew. Overture and Mapillary cover the world, but how much they know differs from city to city: look first.
