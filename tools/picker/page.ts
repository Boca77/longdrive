/** The page on which a new city is picked: a frame on the map, a name, and how far the building has come. */
import '@fontsource/barlow-condensed/latin-500.css';
import 'leaflet/dist/leaflet.css';
import './page.css';
import L from 'leaflet';
// Nothing here may ask for the list of cities, or the page would begin afresh as soon as one is added to it.
import { SETTINGS } from '../../src/world/kept';
import type { State } from './serve';

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const [name, across, down] = [
  el<HTMLInputElement>('name'),
  el<HTMLSelectElement>('across'),
  el<HTMLSelectElement>('down'),
];
const go = el<HTMLButtonElement>('go');

for (const s of [across, down])
  s.append(...[2, 3, 4, 5, 6, 7, 8].map((k) => new Option(`${k} km`, String(k), k === 4, k === 4)));

const map = L.map('map').setView([41.6, 21.7], 8);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution:
    '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
}).addTo(map);

let at: L.LatLng | null = null;
let busy = false;
let start = '';
const frame = L.rectangle(
  [
    [0, 0],
    [0, 0],
  ],
  { color: '#d8402b', weight: 3 },
);

function draw(): void {
  go.disabled = busy || !at;
  if (!at) return;
  // Squares of the game are 1024 metres.
  const north = (Number(down.value) * 512) / 111132;
  const east = (Number(across.value) * 512) / (111320 * Math.cos((at.lat * Math.PI) / 180));
  frame
    .setBounds([
      [at.lat - north, at.lng - east],
      [at.lat + north, at.lng + east],
    ])
    .addTo(map);
}

function pick(lat: number, lon: number): void {
  at = L.latLng(lat, lon).wrap();
  draw();
}

map.on('click', (e) => pick(e.latlng.lat, e.latlng.lng));
across.addEventListener('change', draw);
down.addEventListener('change', draw);

el('find').addEventListener('submit', (e) => {
  e.preventDefault();
  void find(el<HTMLInputElement>('where').value.trim());
});

async function find(text: string): Promise<void> {
  if (!text) return;
  const said = el('found');
  const pair = /^(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)$/.exec(text);
  if (pair) {
    const [lat, lon] = [Number(pair[1]), Number(pair[2])];
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) said.textContent = 'There is no such place.';
    else {
      pick(lat, lon);
      map.setView([lat, lon], 13);
      said.textContent = `${lat}, ${lon}`;
    }
    return;
  }
  said.textContent = 'Looking…';
  try {
    // Only when somebody asks for it, as its rules want it.
    const q = new URLSearchParams({ q: text, format: 'jsonv2', limit: '1' });
    const got = (await (await fetch(`https://nominatim.openstreetmap.org/search?${q}`)).json()) as {
      lat: string;
      lon: string;
      name: string;
      display_name: string;
    }[];
    const [one] = got;
    if (!one) {
      said.textContent = 'Nothing of that name.';
      return;
    }
    pick(Number(one.lat), Number(one.lon));
    map.setView([Number(one.lat), Number(one.lon)], 13);
    said.textContent = one.display_name;
    name.value = (one.name || text).slice(0, 40);
  } catch {
    said.textContent = 'The search does not answer. Click on the map instead.';
  }
}

const ask = (method: string, body?: unknown): Promise<Response> =>
  fetch('/api/picker', {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? null : JSON.stringify(body),
  });

function show(s: State): void {
  busy = s.busy;
  start = s.start;
  draw();
  el('work').hidden = !(s.busy || s.done || s.error);
  el('step').textContent = s.busy
    ? `${s.name}: ${s.text}`
    : s.error
      ? `${s.name || 'This'} was not finished`
      : `${s.name} is ready`;
  const bar = el<HTMLProgressElement>('bar');
  bar.max = s.of;
  bar.value = s.done ? s.of : s.step;
  bar.hidden = !!s.error;
  el('wrong').hidden = !s.error;
  el('wrong').textContent = s.error;
  el('stop').hidden = !s.busy;
  el('drive').hidden = !s.done;
}

let timer = 0;
async function follow(): Promise<void> {
  clearTimeout(timer);
  try {
    const s = (await (await fetch('/api/picker')).json()) as State;
    show(s);
    if (s.busy) timer = window.setTimeout(() => void follow(), 1000);
  } catch {
    // The server may be starting again.
    timer = window.setTimeout(() => void follow(), 3000);
  }
}

el('make').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!at || busy) return;
  busy = go.disabled = true;
  const size = { across: Number(across.value), down: Number(down.value) };
  void ask('POST', { name: name.value, lat: at.lat, lon: at.lng, ...size }).then(async (r) => {
    if (r.ok) return follow();
    const { error } = (await r.json()) as { error: string };
    show({ busy: false, name: name.value, step: 0, of: 1, text: '', error, done: false, start: '' });
  });
});
el('stop').addEventListener('click', () => void ask('DELETE').then(follow));
el('drive').addEventListener('click', () => {
  let kept: object = {};
  try {
    kept = JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') as object;
  } catch {
    // Then it begins with the usual ones.
  }
  localStorage.setItem(SETTINGS, JSON.stringify({ ...kept, spawn: start }));
  location.href = '/';
});

draw();
void follow();
