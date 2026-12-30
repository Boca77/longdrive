# Cruisetta

A relaxed driving game for the browser. Ten cars, from a tiny Zastava 750 to a big pick-up, and a big sunny map, with a second one of the real Skopje: a city with towers, boulevards and traffic lights, three suburbs, a ring motorway with cloverleaf interchanges and tunnels, a coast road, an old town with narrow alleys, golden fields, a mountain pass, a village in the snow by a frozen lake, a dense forest in a ring of mountain tops, and a long straight across a coastal plain that ends on an old runway. Just drive, or look for a race on the map.

It is a lived-in place. Cars, vans, coaches, scooters, bicycles and tractors share the roads, keep their distance, stop at red lights, give way, overtake and hoot if you block them. People stroll, shop, sit at cafés, sunbathe, fish and cheer at the bends, and they always jump clear. There are dogs, cats, hens, horses, deer, goats, sheep and birds. Traffic can be thinned out or switched off in the pause menu.

Dirt trails lead off the main roads: through the vineyards and pine woods, along the ridge above the coast, and from the hill road into the forest valley. From there one climbs by hairpins to the Belvedere, a car park on the summit with a view over the whole country to the sea, and goes on round the mountain tops to the pass. Choose **Forest valley** as the start to begin among the trees.

West of the city a road turns off the coast road, down a neck of land and on to a flat plain of golden grass between a lagoon and the sea. There it runs dead straight for three kilometres, without traffic, and carries on as the runway of an old airfield for another 1.3: long enough for the fastest car to reach its top speed and still stop. Four side roads cross the lagoon to it from the coast road, one of them straight to the airfield. Choose **Long straight** as the start to begin at the end of the bend.

The airfield lies on a broad headland of open grass, with fields of lavender, sunflowers, poppies and wheat, a windmill and grazing herds. Its concrete apron and taxiways can be driven all over, and so can the hangars. A jet, a four-engined airliner and a row of light aircraft are parked there, with a control tower, a terminal, fuel tanks and a fire station behind them. A car fits under the big ones, and up the ramp into the freighter. An airliner comes over low every couple of minutes, and at night the runway is lit. Choose **Airfield** as the start to begin on the apron.

Past the end of the runway a wooden pier runs out over the sea, climbing a little as it goes. Beyond the gap lies an island with fields, farms, a windmill and a lighthouse on a hill, and roads round all of it. A car that leaves the pier at about 175 km/h or more comes down on the quay on the other side; one that does not gets wet and is put back on the runway for another go. A second pier leads home, and asks for less. Choose **Island** as the start to begin over there.

Halfway up the mountain pass a tunnel leads off through the rock and comes out in winter. In a high basin under a ring of white peaks lies Nevola: timbered houses with balconies along the road, a market round a big lit tree, and a church across the frozen lake. It always snows a little there, whatever the weather down below, and rain falls as snow. The ice bears a car, though it gives the tyres little to hold on to, and a lane leads all the way round it. The far end of the village road winds down the mountain to the city. Choose **Snowy village** as the start to begin there.

## Skopje

There is a second map, picked at the top of the title screen: the capital of North Macedonia, all ten municipalities of it, some 41 by 29 kilometres from the villages below Skopska Crna Gora to Mount Vodno with the Millennium Cross, and from Raduša and Rogle in the west to Petrovec in the east, where the motorway leads to the airport with its runway, terminal and aircraft. Its streets, house by house, come from open map data; Macedonia Square with the Warrior on a Horse, the Stone Bridge, the Old Bazaar, the Kale fortress, the museums along the Vardar with their columns, the Lotos fountain on its square at the entrance to the City Park, St Clement, the burnt-out old railway station and many more are built by hand after photographs. The Vardar runs between its quays, with a walk by the water below a wall and a promenade above, and the ships moored there. Lamps, poles, traffic signs, posters and shops stand where they have been seen along the real streets, and houses have the colours of their neighbourhood. Crossings have the lanes, arrows, stop lines and lights to match, and boards say which street comes next, in Cyrillic.

It has starts, places, garages and races of its own. Points, cars and tuning are the same on both maps.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [Overture Maps Foundation](https://overturemaps.org), under the ODbL. Heights are from Mapzen's Terrain Tiles: SRTM, courtesy of the U.S. Geological Survey. Trees are from the [canopy height maps](https://registry.opendata.aws/dataforgood-fb-forests/) of Meta and World Resources Institute (CC BY 4.0), and what is green and the colours of roofs from Copernicus Sentinel-2 (contains modified Copernicus Sentinel data 2023–2025). Some streets are from Microsoft's [RoadDetections](https://github.com/microsoft/RoadDetections) (ODbL). What stands along the streets and the colours of walls were measured from [Mapillary](https://www.mapillary.com) (its contributors, CC BY-SA 4.0). How the map is made is in [`tools/skopje`](tools/skopje/README.md).

## Places and the radio

There are 28 places to discover, from the Old Mill to the lighthouse on the island. Coming to one for the first time is celebrated with its name and a chime, and the pause menu keeps count, along with the distance driven and the races won. The **Places** tab beside the map lists them all: those you have been to by name, the others by a clue and a question mark, and **Show the way** leads to any of them. Finding the last one is worth a firework. All of it is kept in the browser.

The car has a radio with four stations: Radio Sole (sunny guitars), Costa FM (synths for the open road), Radio Notte (slow beats) and Onda Vento (hardly anything at all). The music is made up as you go, song after song, so it never runs out. Reception is poor in tunnels, and it turns itself down for street musicians. **T** goes to the next station and then off; the pause menu has its volume.

**L**, or the aerial beside the note icon (on small phones only the list in the pause menu), turns on live radio: eighteen real stations from North Macedonia, Thessaloniki, the USA and elsewhere, over the internet. The game's own music falls silent, **T** goes to the next live station and **L** turns it off again. The pause menu lists them all. A station that cannot be reached says so, and **L** tries it again. Nothing is asked of any station before that, and the stream is dropped when the radio is off, muted or out of sight. The game remembers the station, but always starts with live radio off. The broadcaster sees the listener's IP address, as on its own site. Which stations, what their terms say and what a commercial game would need is in [`docs/live-radio.md`](docs/live-radio.md).

The world takes notice of you. Flocks burst from the verge as you come along a country road, starlings swirl over the fields at sunset and in the morning, and geese pass overhead. Sound the horn (**H**) and people wave, drivers hoot back and animals look up. **Steady camera** in the pause menu keeps the sky quiet too.

Everything but the plan of Skopje is generated by code: the map, the towns, the cars and the music. Only live radio comes from elsewhere, if turned on, and five of the ten cars, from models other people made. What tar, plaster, turf, soil, rock, bark and leaves look like close up comes from photographs, and the engine, the tyres and the horns were recorded from real ones. Should any of that not arrive, the game draws, builds or plays its own instead. The only other pictures are the icons, the one that links to the game show, and Skopje seen from afar, in `public`.

The photographs are from [Poly Haven](https://polyhaven.com), and the recordings from Freesound: [Volvo 740](https://freesound.org/s/76804/) for the tyres; [Ford Fiesta](https://freesound.org/s/732545/), [truck](https://freesound.org/s/570603/), [klaxon](https://freesound.org/s/719876/), [bicycle bell](https://freesound.org/s/467297/), [bulb horn](https://freesound.org/s/725098/) and [ship](https://freesound.org/s/636075/) for the horns. All of them are in the public domain (CC0). The engine is [Car Engine Revving](https://pixabay.com/sound-effects/city-car-engine-revving-94831/) by freesound_community on Pixabay, under the [Pixabay Content License](https://pixabay.com/service/license-summary/). `tools/skins` and `tools/sounds` pack them.

Five of the cars are made from models on Sketchfab. `tools/cars/build.py` thins them out, takes their pictures off, mostly so that paint and stickers work, and packs them as `src/render/car/*.car`, which stay under the terms of the model:

| Car     | Model                                                                                                                                                 | By            | Terms                                                                 |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | --------------------------------------------------------------------- |
| Rondine | [Ford Mustang John Bowe 1969](https://sketchfab.com/3d-models/ford-mustang-john-bowe-1969-wwwvecarzcom-723f3868359b4caa90ec639d27ccf06d)              | vecarz        | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)             |
| Cicala  | [2013 Abarth 695 Assetto Corse Evoluzione](https://sketchfab.com/3d-models/2013-abarth-695-assetto-corse-evoluzione-dc06483462d94954a475dde6d6d9606f) | Ddiaz Design  | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |
| Saetta  | [Lamborghini Aventador Roadster](https://sketchfab.com/3d-models/lamborghini-aventador-roadster-wwwvecarzcom-f2d7da886a6840b6a1e9ccc6e09675f4)        | vecarz        | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)       |
| Colosso | [Ford F150 Raptor](https://sketchfab.com/3d-models/ford-f150-raptor-c640e4e7c68545e09a9348494c2c13a1)                                                 | David_Holiday | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)             |
| Skyline | [Nissan Skyline GTR R34 V-Spec](https://sketchfab.com/3d-models/nissan-skyline-gtr-r34-v-spec-f9092ec88b334fbcb0f99e1523271aca)                       | VTDAT23       | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)             |

**The Cicala and the Saetta may not be used commercially** (NC). Before the game earns any money, by a price, by advertising or in any other way, these two have to go or their makers have to agree. The names and shapes of the real cars belong to their makers.

## Stunts

Jumps, slides on the handbrake or in perma drift, near misses with other traffic and hoops from the ramp studio earn points. Another one within four seconds multiplies the lot, up to five times, and a crash loses what is not in the bank yet. The pause menu keeps the total, and **Points for stunts** there switches it off. Ordinary driving, however brisk, never sets it off.

## The ramp studio

**Build ramps** in the pause menu, or V while driving, opens a workshop in the open air. Fly to wherever you like, point and click: on roads, in fields, on a roof, on a mountain, in a tunnel or out at sea. There are ramps, kickers, table tops, landings, decks on legs, waves, banked curves and hoops, up to 120 of them, each in five colours and with its own length, width, height and turn. Pieces lie along the slope, line up with the road, and join end to end.

A dotted line shows where a car leaving the ramp at the chosen speed comes down. **Try it** puts yours in front of the ramp with room to get there, and V brings you back to change things. Flying through a hoop earns stunt points.

| Studio           | Keyboard and mouse      | Controller        |
| ---------------- | ----------------------- | ----------------- |
| Fly, look        | W A S D, drag           | Sticks            |
| Up, down         | Space, Q                | D-pad up, down    |
| Choose a shape   | 1 to 8, 0 to change one | D-pad left, right |
| Put it down      | Click or Enter          | A                 |
| Turn             | Wheel, or R and Shift R | Shoulder buttons  |
| Remove           | Delete                  | X                 |
| Undo             | Ctrl Z                  | View              |
| Try it           | T                       | Y                 |
| Back to the road | V or Escape             | B                 |

On a phone, tap the ground to build. The left thumb flies and the right one looks around.

What you build stays in the browser and is marked on the map. Traffic keeps off a road that is built over, trees and lamps in the way make room until the piece is gone, and races clear the course for as long as they last.

## The garages

Eight workshops stand by the road, each marked with a spanner on the map: on the coast road, by the city, near the sea, in the hills, at the edge of the forest, next to the airfield, on the island and up in the snow. Drive up to one and go in. **Find a garage** in the pause menu, or the Garages tab beside the map, shows the way or takes you straight there, and the **Garage** button on the title screen opens the nearest.

**Looks** has paint, stickers for the flanks, and horns. **Tuning** has engines, gears, brakes, tyres and ride height, for each car on its own, and shows what the car does with them after a run on a test track. Rivals in races are always a match for the car as it is tuned.

Some of it has to be earned, 23 things in all. Finding places, driving far, finishing and winning races, long jumps and slides, near misses and stunt points each open some of them, and the shelves say what it takes for those still under lock and key.

It is said that the mechanics answer to a certain name, if one types it while in there.

## Sharing and installing

**Photo mode** (P) can save a picture, and on devices that have a share menu also send it straight on, signed with the name of the game. Links to the game show a picture and a line about it; the build takes the address for that from Netlify, so it follows a change of domain.

The game can be put on the home screen, where it opens full screen with an icon of its own. Where the browser offers that, an **Install** button stands at the top of the title screen; on an iPhone or iPad it explains the way through Safari's own menu.

## Races

Open the map with **M**, by clicking the small map, or from the pause menu. Drag and zoom it, and pick one of ten races from the list or by its flag. **Show the way** draws a route there that follows you if you turn off; **Go straight there** takes you at once. Every start also stands in the world as a column of light with a chequered flag, so you can come across them.

Click or tap any road on the map to set a waypoint there. **Drive there** leads you: the next turn, how far off it is and the street to turn into show over the road, the way is drawn on the small map, and a column of light stands at its end. **Teleport there** puts the car on that spot at once, and **Remove** takes the waypoint away. Without a mouse, move the cross in the middle with the arrow keys or the right stick, and set the waypoint with **X** (on a keyboard and on an Xbox controller).

At a start, press **Enter** (X on a controller, or the button on a phone). The road is cleared of traffic, three rivals in cars like yours line up ahead of you, and the way is marked by gates that have to be driven through in order. Your best time and place are kept in the browser.

**Race the clock** (G) instead and the road is yours alone. Your best run comes back as a ghost: a see-through car that drives just as you did, to be beaten, with the seconds you are ahead or behind at every gate.

Races run from 1.6 km up the mountain pass to a tour of 8.4 km.

## Other drivers

Where the game has its relay beside it, as at <https://cruisetta.nibiru-x.com>, everybody on the same map meets on the road: their cars in their own paint and stickers, with their names over them, their lamps and their horns. The cars can bump into each other. The small box at the top of the title screen is for a name, and the **Drivers** tab beside the map lists who is there, shows them on it and puts you on the road behind any of them.

**Racing each other:** pick a race on the map and press **Race other drivers**, or drive to its start. Everybody on the map is asked, and whoever asked starts it once somebody has joined. Up to eight cars line up and go at the same moment, with no bots and no traffic. The names are listed with the times as they come in. It is dry underfoot for all, made-up numbers from the workshop do not count, and the clock goes on for whoever opens a menu.

Everything else is each driver's own: traffic, people, time of day, weather, ramps, and races against bots or the clock. During those the others can be seen but not hit, and whoever is in a menu is only a car that stands there. **Meet other drivers** in the pause menu switches it all off. A copy without a relay has none of this and asks for nothing.

The relay (`server`) passes on names, cars and places, and keeps none of it. `src/net` is the game's side: `protocol.ts` is what the two say to each other, `link.ts` the line, and `remote.ts` pieces a car together from ten notes a second; `src/game/company.ts` puts them on screen. `server/meets.ts` gets races together, and `src/race/versus.ts` keeps their order. To try it here, run `npm run relay`, then `VITE_ONLINE=1 npm run dev` in another terminal, and open the game in two windows. How it gets onto a server is in [`deploy`](deploy/README.md).

## Damage

Nothing breaks unless you want it to. Two switches in the pause menu, both off to begin with, change that:

- **Car damage** leaves dents where the car is hit. A battered engine loses up to half its power and starts to smoke. Putting the car back on the road mends it. Knock it about some more and it catches fire, and one knock too many, or a single one at 125 km/h into something solid, blows it up. A new car is waiting on the road a moment later.

  It also makes a crash a crash. Up to about 30 km/h a car only stops. Above that it is thrown about: it spins, lifts its tail, rolls, and slides along on its roof, and once it lies still upside down it is put back on its wheels. Other traffic and the cars you race get the same treatment. A lightly hit car pulls itself together and drives on, a wreck stays and smokes until you have gone, and people jump out of the way. Scooters, bicycles and tractors are only ever pushed aside. Driving feels the same as ever until something is hit.

- **Breakable scenery** lets lamps, trees, telegraph poles, signs, fences, benches, bales, stalls, parasols, flowerpots and scooters give way to a car that is fast enough: a fence at walking pace, a lamp at 30 km/h, a stout tree at 50 or more. Houses, walls, guard rails and parked cars stay where they are. Everything is back in its place when you return to the title or switch it off.

## The cars

| Car     | What it is                           | Top speed | 0–100 km/h | Power  | Weight  |
| ------- | ------------------------------------ | --------- | ---------- | ------ | ------- |
| Rondine | 1969 Mustang, loud and a little wild | 248 km/h  | 4.1 s      | 408 hp | 1450 kg |
| Cicala  | Abarth 695, small and nimble         | 221 km/h  | 5.9 s      | 201 hp | 1060 kg |
| Saetta  | Aventador, fastest on tarmac         | 316 km/h  | 2.7 s      | 700 hp | 1625 kg |
| Mulo    | Four-wheel drive, goes anywhere      | 156 km/h  | 8.5 s      | 133 hp | 1680 kg |
| Colosso | F-150 Raptor, king of the mountain   | 167 km/h  | 5.3 s      | 457 hp | 2600 kg |
| Skyline | GT-R R34, four driven wheels         | 258 km/h  | 3.4 s      | 408 hp | 1560 kg |

The title screen shows top speed, acceleration, grip, braking and off-road ability for each. The figures are measured by driving the simulated car, and a test keeps them true. Power, weight and handling are chosen for the game and are not the makers’ figures. **Change car or start** in the pause menu leads back to the choice.

## Play it locally

You need Node 22 or newer.

```sh
npm install
npm run dev
```

Then open the address it prints. The game needs WebGL 2.

## Controls

| Action           | Keyboard              | Gamepad     | Touch          |
| ---------------- | --------------------- | ----------- | -------------- |
| Accelerate       | W or Up               | RT          | Go             |
| Brake, reverse   | S or Down             | LT          | Brake          |
| Steer            | A and D or Left/Right | Left stick  | Tilt phone     |
| Handbrake        | Space                 | A, B or RB  | Drift          |
| Perma drift      | X                     | Pause menu  | Pause menu     |
| Cruise control   | F                     | D-pad down  | Cruise         |
| Cruise speed     | Q and E               | D-pad sides | − and +        |
| Change camera    | C                     | Y           | Camera icon    |
| Look around      | Drag with the mouse   | Right stick |                |
| Look behind      | B                     | LB          |                |
| Back to the road | R                     | X           | Pause menu     |
| Start a race     | Enter                 | X           | Race           |
| Race the clock   | G                     | Y           | Race the clock |
| Photo mode       | P                     | View        | Pause menu     |
| Pause            | Esc                   | Menu        | Pause icon     |
| Map and places   | M                     | D-pad up    | Small map      |
| Waypoint, on map | Click a road, or X    | X           | Tap a road     |
| Horn             | H                     | Left stick  | Horn icon      |
| Next station     | T                     | Right stick | Note icon      |
| Live radio       | L                     | Pause menu  | Aerial icon    |
| Mute             | N                     |             | Pause menu     |

For **donuts**, hold the gas and full lock at walking pace and pull the handbrake (Drift on phones). Once the car spins you can let go of the handbrake, and it goes on for as long as you hold the other two. In **perma drift** the tail is always out: the further you steer, the further the car hangs sideways, steering the other way swings it over, and letting go straightens it up. Donuts need no handbrake then. On a controller or a phone, switch it on in the pause menu. While rolling backwards the gas brakes first; the handbrake with a turn of the wheel swings the car round.

Cruise control holds the speed you are doing, or 5 from a standstill. A tap changes it by one and holding by fives. It only works the gas, and the brake, the handbrake or the gas pedal turns it off.

Time of day (morning to night) and weather (clear, cloudy, fog, rain, thunderstorm, snow) can be chosen on the title screen and in the pause menu, and change as you watch. Rain and snow make the road slippery.

For the horn and the radio, press the sticks in. Any controller works, with the buttons named as on an Xbox one. Press a button after plugging it in, as browsers hide it until then. The D-pad or left stick moves through the menus, A chooses (or goes on to the next choice in a list) and B goes back. In photo mode the right stick looks around, the triggers zoom and A takes the picture.

On phones and tablets the game always plays in landscape. Where the browser can't lock the screen, as on iPhones, the game turns its own picture instead, so it also works with rotation lock on. You steer by turning the phone like a wheel; the pause menu has the tilt response and a thumb control as an alternative. The browser may ask for permission to read motion, and only gives it to pages served over HTTPS. Without it, the thumb control takes over.

## Commands

| Command         | What it does                                     |
| --------------- | ------------------------------------------------ |
| `npm run dev`   | Development server                               |
| `npm run build` | Type-check and build to `dist`                   |
| `npm run check` | Formatting, lint, unit tests and build           |
| `npm run e2e`   | Browser tests against `dist` (run `build` first) |
| `npm run relay` | The relay for other drivers, on port 8787        |

`dist` uses relative paths, so it can be hosted in any folder on any static host.

## How it is put together

- `src/world` is pure data with no rendering: terrain, roads on several levels, street plans, land use, landmarks, collision shapes. It is seeded, so every visit gets the same map. `district.ts` is a street plan laid over the land; `town.ts` is the old town, `city.ts` the centre with its towers and the suburbs, and `signals.ts` the traffic lights. `vale.ts` shapes the forest valley and its ring of mountains, and `trails.ts` lists the dirt trails; to add one, give it the points it goes through. `sites.ts` decides where landmarks and animals go; `landmarks.ts` holds the measurements that their models and collision shapes share.
- `src/vehicle/car.ts` is the car physics, stepped at a fixed 120 Hz so handling does not depend on frame rate. `specs.ts` has the numbers that make each car what it is. To add a car, give it an entry there and a shape in `src/render/car/design.ts`; `fittings.ts` is for its extras, such as a wing or a roof rack.
- `src/life` is everyone else, again without rendering: `lanes.ts` works out where vehicles can drive and who gives way, `traffic.ts` drives them, `people.ts` and `animals.ts` do the rest. `src/game/life.ts` connects it to the screen and the sound.
- `src/race` is the races: `courses.ts` lists them, `track.ts` turns one into a line with gates, `rival.ts` drives the others with the same physics as your car, `race.ts` keeps the order, `records.ts` the best results and `ghost.ts` the best runs. To add a race, name the places it goes through in `courses.ts`; `src/life/routes.ts` finds the way along the lanes. `src/game/racing.ts` connects it all to the map and the world.
- `src/radio` is the car radio: `score.ts` writes the songs as plain notes, each from its number, and `radio.ts` plays them. To add a station, give it a tempo, chords, rhythms and titles in `score.ts`, and a mix and instruments in `radio.ts`. Real stations are listed in `stations.ts`, and `live.ts` plays them with a plain audio element.
- `src/world/works.ts` is what players build: the shape of each piece, how it lies on the ground, joins others, and carries or stops a car. To add a piece, give it an entry and a height there and an outline in `src/ui/studioPanel.ts`; `src/render/works.ts` makes the model from the shape. `src/game/studio.ts` is the ramp studio itself.
- `src/world/sights.ts` lists the places to discover, and `src/game/journey.ts` keeps track of them.
- `src/render` turns the world into meshes and holds the shaders. `pipeline.ts` does haze, lens blur, bloom and colour grading. All light and sky colours come from `light.ts`; `atmosphere.ts` sets them for each hour and weather and blends between them. `openAir.ts` gives every lit material its wet, snowy and lamplit looks, `lamplight.ts` places the lamps' glow and `precipitation.ts` the rain and snow. What things are made of comes from `grain.ts` (tarmac, plaster, turf, soil, gravel, concrete, rock and bark, with their bumps), `brush.ts` (stains and wear) and `leaves.ts` (the sprays of leaves that trees are made of). `skins.ts` fetches the photographs for them, smaller ones for phones. `clouds.ts` works out clouds with real depth, lit by the sun. `contact.ts` keeps the light from under the cars nearby, and `fountains.ts` has the water of `springs.ts` leap and fall. Water and wet roads mirror what is on the screen: they write how much into the alpha of the picture, below nought, and `pipeline.ts` does the rest. Anything that glows must therefore use the `GLOWING` blending of `light.ts`, which leaves alpha alone. `drift.ts` has what floats in the air: leaves, pollen, butterflies and, at night, fireflies. `backdrop.ts` carries the mountains on beyond the edge of the map. Every model is built in code: `curves.ts` has the rounded building blocks (turned, swept and bent shapes), used by `car/`, `town/`, `city/` and `props/`. `city/plan.ts` rounds the corners of the towers, `city/crowns.ts` gives them their tops, and `city/neon.ts` their signs. The windows of the towers are painted by a shader, `city/facade.ts`. `lod.ts` swaps in simpler versions with distance, which `simplify.ts` makes from the full ones, and `field.ts` draws every tree or parked car of a kind in one go.
- `src/build` puts the world together while the game loads. `main.ts` starts a few helper threads (`hire.ts`) before anything else, and `crew.ts` shares the jobs in `jobs.ts` out among them and the main thread. `build.ts` sets the order: the land first, then what stands within 700 m of the start, which is enough for the title, and the rest while the title shows. A `lay…` function works something out as bare arrays on any thread, so it can't use the page; the class of the same name puts it on screen. Where there are no helpers, the main thread builds the same world by itself, only slower.
- `src/game` ties it together: the frame loop, cameras, input, sound (`audio.ts`, with the recordings in `samples.ts`), knockable props, wreckage, settings and quality control. `src/world/things.ts` says how much each thing stands up to. `tyres.ts` says what each wheel throws up on every surface, dry, wet or snowy; `src/render/bits.ts` and `effects.ts` draw it.
- `src/net` and `server` are for other drivers, see above.
- `src/ui` is the HTML interface and the maps: `chart.ts` paints the world once, `minimap.ts` and `atlas.ts` show it small and full-screen.

On the Automatic graphics setting, the game lowers resolution first and detail second until it runs smoothly. Phones stay on Low, which draws the world in 200 to 400 calls; the costs of each level are set in `src/game/quality.ts`.

## Tests

Unit tests cover the handling of every car and the figures on its card, cruise control, light and weather, what drifts in the air and flies off the tyres, map integrity (including an autopilot that drives the roads and trails), traffic (no crashes, no jams, stops for you and at red lights), people and animals (never run over), routes and races (every start can be reached, rivals finish and stay on the road, short cuts don't count), model geometry, dents and what can be knocked over, the songs on the radio, live radio with a stand-in for the browser's player, the places to discover, the workshops and what tuning does to every car, what can be built in the ramp studio (every car gets over every piece, however fast), settings and quality control, and that building in parts with any number of helpers comes to the same world. Browser tests cover starting, driving, pausing, photo mode, the map and starting a race, the places and the radio, building a ramp and jumping off it, saved settings, touch controls, tilt steering and the message shown when WebGL is missing.
