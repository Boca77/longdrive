export const QUALITIES = ['auto', 'low', 'medium', 'high'] as const;
export type Quality = (typeof QUALITIES)[number];
export type Tier = Exclude<Quality, 'auto'>;

export const PAINTS = [
  { id: 'poppy', name: 'Poppy red', hex: 0xd8402b },
  { id: 'lagoon', name: 'Lagoon', hex: 0x1f8a8c },
  { id: 'mustard', name: 'Mustard', hex: 0xe8a317 },
  { id: 'plum', name: 'Plum', hex: 0x8c2f5e },
  { id: 'midnight', name: 'Midnight', hex: 0x2e4a78 },
] as const;
export type PaintId = (typeof PAINTS)[number]['id'];

export const SPAWNS = ['town', 'coast', 'fields', 'mountain', 'motorway'] as const;

export const TRAFFIC = ['off', 'light', 'normal'] as const;

export interface Settings {
  quality: Quality;
  volume: number;
  muted: boolean;
  units: 'kmh' | 'mph';
  blur: boolean;
  calm: boolean;
  map: boolean;
  traffic: (typeof TRAFFIC)[number];
  paint: PaintId;
  spawn: (typeof SPAWNS)[number];
}

const KEY = 'longdrive:settings:v1';

export const defaults = (reducedMotion = false): Settings => ({
  quality: 'auto',
  volume: 0.7,
  muted: false,
  units: 'kmh',
  blur: true,
  calm: reducedMotion,
  map: true,
  traffic: 'normal',
  paint: 'poppy',
  spawn: 'town',
});

/** Accepts anything and keeps only valid fields, so old or damaged saves can never break a start. */
export function sanitise(raw: unknown, base: Settings): Settings {
  const out = { ...base };
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  const oneOf = <T>(v: unknown, list: readonly T[], fallback: T): T =>
    list.includes(v as T) ? (v as T) : fallback;
  const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
  out.quality = oneOf(r['quality'], QUALITIES, base.quality);
  out.units = oneOf(r['units'], ['kmh', 'mph'] as const, base.units);
  out.paint = oneOf(
    r['paint'],
    PAINTS.map((p) => p.id),
    base.paint,
  );
  out.spawn = oneOf(r['spawn'], SPAWNS, base.spawn);
  out.traffic = oneOf(r['traffic'], TRAFFIC, base.traffic);
  out.muted = bool(r['muted'], base.muted);
  out.blur = bool(r['blur'], base.blur);
  out.calm = bool(r['calm'], base.calm);
  out.map = bool(r['map'], base.map);
  const v = r['volume'];
  if (typeof v === 'number' && Number.isFinite(v)) out.volume = Math.min(1, Math.max(0, v));
  return out;
}

export function loadSettings(): Settings {
  const base = defaults(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  try {
    const text = localStorage.getItem(KEY);
    return text ? sanitise(JSON.parse(text), base) : base;
  } catch {
    return base;
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage may be full or blocked; settings then last for this visit only.
  }
}
