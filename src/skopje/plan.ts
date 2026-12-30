/** A city on the maps: every street of it, over the city as it looks from above. */
import { INK, PAPER, type Label, type Plan } from '../ui/chart';
import type { City } from './city';
import type { Pictures } from './distance';
import { AREA, type Lie, TILE, TILES_X, TILES_Z, TOWN, Way } from './lie';
import { latin } from './latin';
import { CITY, SKOPJE } from './where';

/** Streets are kept by squares of this size, so that only those in view are drawn. */
const CELL = 1024;
/** Ground that nobody has drawn. */
const BEYOND = '#a9a56a';

const RANKS = [
  { ways: [Way.Motorway, Way.Trunk], fill: '#ffd98a', from: 0, least: 3 },
  { ways: [Way.Primary], fill: '#ffe7b0', from: 0, least: 2.4 },
  { ways: [Way.Secondary], fill: '#fff3da', from: 0, least: 1.8 },
  { ways: [Way.Tertiary], fill: PAPER, from: 0.05, least: 1.4 },
  { ways: [Way.Residential, Way.Unclassified, Way.Living], fill: PAPER, from: 0.1, least: 1 },
  { ways: [Way.Service], fill: '#efe0c4', from: 0.4, least: 0.8 },
  { ways: [Way.Track], fill: '#c79a6b', from: 0.16, least: 0.8 },
  { ways: [Way.Pedestrian, Way.Footway], fill: '#f2dcb4', from: 0.6, least: 0.6 },
] as const;

const big = (text: string, x: number, z: number): Label => ({ text, x, z, big: true, from: 0 });
const small = (text: string, x: number, z: number): Label => ({ text, x, z, big: false, from: 0.13 });

const OF_SKOPJE: readonly Label[] = [
  big('Centar', 150, 620),
  big('Čair', 650, -1900),
  big('Karpoš', -3150, -830),
  big('Gjorče Petrov', -6500, -1110),
  big('Aerodrom', 2890, 1220),
  big('Kisela Voda', 570, 2100),
  big('Gazi Baba', 2900, -1500),
  big('Butel', 1150, -3780),
  big('Šuto Orizari', -710, -4830),
  big('Vodno', -2600, 2900),
  big('Saraj', -8000, -120),
  small('Kondovo', -9896, -1622),
  small('Ljubin', -10283, -485),
  small('Glumovo', -10653, 1927),
  small('Šiševo', -10191, 2392),
  small('Matka', -12138, 3099),
  small('Rašče', -15037, -2935),
  small('Kopanica', -16110, -1103),
  small('Bukovikj', -16066, 2546),
  small('Laskarci', -18439, 2850),
  small('Bojane', -19920, -326),
  small('Raduša', -18409, -9628),
  small('Svilare', -12217, -3505),
  small('Rogle', -22100, 3198),
  small('Kučkovo', -10509, -6717),
  small('Nikištane', -8037, -7739),
  small('Orman', -6369, -7784),
  small('Gorno Orizari', -2003, -7128),
  small('Radišani', 1922, -7481),
  small('Ljubanci', 1798, -12063),
  small('Ljuboten', 3076, -10862),
  small('Raštak', 4802, -9732),
  small('Bulačani', 5633, -8086),
  small('Mirkovci', -2245, -10757),
  small('Čučer', -3835, -11382),
  small('Kučevište', -1235, -12521),
  small('Brnjarci', 9484, -4051),
  small('Aračinovo', 10304, -3137),
  small('Ilinden', 11937, 367),
  small('Marino', 12900, 1055),
  small('Jurumleri', 10190, 3381),
  small('Idrizovo', 11667, 4366),
  small('Studeničani', 8480, 8348),
  small('Batinci', 3985, 8603),
  small('Ljuboš', 4614, 8280),
  small('Dobri Dol', -2343, 7763),
  big('Skopje Airport', 15960, 4380),
  small('Petrovec', 15127, 6495),
  small('Kadino', 13750, 3090),
  small('Mralino', 13841, 4643),
  small('Kjojlija', 15837, 5960),
  small('Bunardžik', 15226, 261),
  small('Ajvatovci', 14647, -914),
  small('Ržaničino', 16294, 7953),
  small('Old Bazaar', 330, -520),
  small('Debar Maalo', -1080, -330),
  small('Kapištec', -1330, 890),
  small('Taftalidže', -3600, -100),
  small('Kozle', -3100, 480),
  small('Vlae', -5010, -1280),
  small('Novo Lisiče', 4540, 2000),
  small('Avtokomanda', 2560, -440),
  small('Čento', 6940, -2330),
  small('Železara', 3710, -2440),
  small('Madžari', 4700, -670),
  small('Dračevo', 7270, 6300),
  small('Pržino', -1500, 1900),
  small('Crniče', -760, 1500),
];

const OF_SAN_FRANCISCO: readonly Label[] = [
  big('Financial District', 660, -740),
  big('SoMa', 170, 1050),
  big('North Beach', -220, -1390),
  big('Nob Hill', -750, -560),
  big('Russian Hill', -1050, -1460),
  small('Chinatown', -20, -680),
  small('Telegraph Hill', 150, -1640),
  small("Fisherman's Wharf", -900, -2230),
  small('Tenderloin', -610, 360),
  small('Civic Center', -900, 950),
  small('South Beach', 1590, 660),
  small('Rincon Hill', 1320, 220),
  big('Golden Gate Park', -6640, 2060),
  big('The Presidio', -5160, -1010),
  big('Sunset District', -7300, 3830),
  big('Richmond District', -6550, 890),
  big('Mission District', -920, 3220),
  big('Marina District', -2790, -1670),
  big('Pacific Heights', -2420, -500),
  big('Haight-Ashbury', -3570, 2090),
  big('Twin Peaks', -3530, 3940),
  big('Potrero Hill', 660, 3220),
  big('Bayview', 1540, 6440),
  big('Excelsior', -1800, 7110),
  big('Marin Headlands', -8050, -4900),
  small('Hayes Valley', -1670, 1270),
  small('Japantown', -1940, 290),
  small('Cow Hollow', -2770, -1110),
  small('Fort Mason', -1980, -2000),
  small('Western Addition', -2500, 900),
  small('The Castro', -2590, 2940),
  small('Noe Valley', -2300, 4200),
  small('Bernal Heights', -750, 5220),
  small('Dogpatch', 1630, 3110),
  small('Mission Bay', 1370, 1940),
  small('Hunters Point', 3210, 6890),
  small('Glen Park', -2240, 6000),
  small('Ingleside', -4000, 7330),
  small('Lake Merced', -7520, 7440),
  small('Parkside', -6990, 5330),
  small('Seacliff', -7260, 50),
  small('Lands End', -8660, 330),
  small('Ocean Beach', -9020, 3160),
  small('Alcatraz', -1360, -4300),
  small('Treasure Island', 3300, -3950),
  small('Yerba Buena Island', 3650, -2650),
  small('Golden Gate Bridge', -6250, -3530),
  small('Fort Point', -6000, -2520),
  small('Bay Bridge', 2600, -1130),
  small('Visitacion Valley', -40, 8330),
  small('Portola', -40, 6780),
  small('Outer Mission', -3030, 8110),
  small('Forest Hill', -4970, 4500),
];

export const LABELS: readonly Label[] = CITY.picked
  ? CITY.picked.labels.map((l) => (l.big ? big : small)(latin(l.text), l.x, l.z))
  : SKOPJE
    ? OF_SKOPJE
    : OF_SAN_FRANCISCO;

interface Stroke {
  line: Path2D;
  width: number;
}

export class CityPlan implements Plan {
  readonly area = AREA;
  readonly labels = LABELS;
  readonly whole = { z: 0, share: 1 };
  /** By square, and then by rank. */
  private readonly cells = new Map<number, Stroke[][]>();

  constructor(
    lie: Lie,
    private readonly city: City,
    private readonly pictures: Pictures,
  ) {
    const lines = new Map<string, { line: Path2D; cell: number; rank: number; width: number }>();
    for (const e of lie.edges) {
      const rank = RANKS.findIndex((r) => (r.ways as readonly number[]).includes(e.way));
      if (rank < 0) continue;
      const l = e.line;
      const mid = (l.length >> 2) * 2;
      const cell = Math.floor((l[mid + 1]! - AREA.z0) / CELL) * 64 + Math.floor((l[mid]! - AREA.x0) / CELL);
      const width = Math.round(e.width / 2) * 2;
      const name = `${cell},${rank},${width}`;
      let one = lines.get(name);
      if (!one) lines.set(name, (one = { line: new Path2D(), cell, rank, width }));
      one.line.moveTo(l[0]!, l[1]!);
      for (let i = 2; i < l.length; i += 2) one.line.lineTo(l[i]!, l[i + 1]!);
    }
    for (const { line, cell, rank, width } of lines.values()) {
      let ranks = this.cells.get(cell);
      if (!ranks) this.cells.set(cell, (ranks = RANKS.map(() => [])));
      ranks[rank]!.push({ line, width });
    }
  }

  near(c: CanvasRenderingContext2D, x: number, z: number, k: number, w: number, h: number): void {
    c.fillStyle = BEYOND;
    c.fillRect(0, 0, w, h);
    c.setTransform(k, 0, 0, k, w / 2 - x * k, h / 2 - z * k);
    c.imageSmoothingQuality = 'high';
    const [rx, rz] = [w / 2 / k, h / 2 / k];
    const at = (v: number, from: number, most: number): number =>
      Math.min(most, Math.max(0, Math.floor((v - from) / TILE)));
    for (let tz = at(z - rz, AREA.z0, TILES_Z - 1); tz <= at(z + rz, AREA.z0, TILES_Z - 1); tz++) {
      for (let tx = at(x - rx, AREA.x0, TILES_X - 1); tx <= at(x + rx, AREA.x0, TILES_X - 1); tx++) {
        const sheet = this.city.sheet(tz * TILES_X + tx);
        const [x0, z0] = [AREA.x0 + tx * TILE, AREA.z0 + tz * TILE];
        // A little larger than it is, so that no gap shows between two.
        if (sheet) c.drawImage(sheet, x0, z0, TILE + 0.6, TILE + 0.6);
        else {
          const town = x0 >= TOWN.x0 && x0 < TOWN.x1 && z0 >= TOWN.z0 && z0 < TOWN.z1;
          const [picture, box] = town ? [this.pictures.town, TOWN] : [this.pictures.all, AREA];
          const per = picture.width / (box.x1 - box.x0);
          c.drawImage(
            picture,
            (x0 - box.x0) * per,
            (z0 - box.z0) * per,
            TILE * per,
            TILE * per,
            x0,
            z0,
            TILE + 0.6,
            TILE + 0.6,
          );
        }
      }
    }
  }

  wide(c: CanvasRenderingContext2D, ox: number, oy: number, k: number, ratio: number): void {
    const s = k * ratio;
    const { width: w, height: h } = c.canvas;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = BEYOND;
    c.fillRect(0, 0, w, h);
    c.setTransform(s, 0, 0, s, ox, oy);
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.pictures.all, AREA.x0, AREA.z0, AREA.x1 - AREA.x0, AREA.z1 - AREA.z0);
    c.drawImage(this.pictures.town, TOWN.x0, TOWN.z0, TOWN.x1 - TOWN.x0, TOWN.z1 - TOWN.z0);
    // Paler, for the streets to stand out.
    c.fillStyle = 'rgb(247 232 200 / 0.28)';
    c.fillRect(AREA.x0, AREA.z0, AREA.x1 - AREA.x0, AREA.z1 - AREA.z0);
    c.lineJoin = c.lineCap = 'round';
    const cells = [...this.cells].filter(([cell]) => {
      const x0 = AREA.x0 + (cell % 64) * CELL;
      const z0 = AREA.z0 + Math.floor(cell / 64) * CELL;
      // Streets reach out over the edge of their square.
      const pad = CELL / 2;
      return (
        (x0 - pad) * s + ox < w &&
        (x0 + CELL + pad) * s + ox > 0 &&
        (z0 - pad) * s + oy < h &&
        (z0 + CELL + pad) * s + oy > 0
      );
    });
    const px = 1 / k;
    for (let r = RANKS.length - 1; r >= 0; r--) {
      const { from, least, fill } = RANKS[r]!;
      if (k < from) continue;
      for (const rim of k > 0.12 && r < 6 ? [true, false] : [false]) {
        c.strokeStyle = rim ? INK : fill;
        c.globalAlpha = rim ? 0.55 : 1;
        for (const [, ranks] of cells) {
          for (const { line, width } of ranks[r]!) {
            c.lineWidth = Math.max(width, least * px) + (rim ? 1.6 * px : 0);
            c.stroke(line);
          }
        }
      }
    }
    c.globalAlpha = 1;
  }
}
