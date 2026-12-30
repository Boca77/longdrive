/** The best that has been done in each race, kept between visits. */
import { COURSES, type CourseId, SAN_FRANCISCO_COURSES, SKOPJE_COURSES } from './courses';
import type { Result } from './race';

// The game's first name. It stays, or everybody would lose what they have saved.
const KEY = 'longdrive:races:v1';

export type Records = Partial<Record<CourseId, Result>>;

/** Accepts anything and keeps only what makes sense. */
export function sanitiseRecords(raw: unknown): Records {
  const out: Records = {};
  if (typeof raw !== 'object' || raw === null) return out;
  for (const { id } of [...COURSES, ...SKOPJE_COURSES, ...SAN_FRANCISCO_COURSES]) {
    const r = (raw as Record<string, unknown>)[id];
    if (typeof r !== 'object' || r === null) continue;
    const { time, place } = r as Record<string, unknown>;
    if (typeof time !== 'number' || !(time > 0 && time < 36_000)) continue;
    if (typeof place !== 'number' || ![1, 2, 3, 4, 5, 6, 7, 8].includes(place)) continue;
    out[id] = { time, place };
  }
  return out;
}

/** Best time and best place are kept apart: they need not come from the same race. */
export function improve(records: Records, id: CourseId, r: Result): { records: Records; best: boolean } {
  const was = records[id];
  const best = !was || r.time < was.time;
  const time = Math.min(r.time, was?.time ?? Infinity);
  const place = Math.min(r.place, was?.place ?? Infinity);
  return { records: { ...records, [id]: { time, place } }, best };
}

export function loadRecords(): Records {
  try {
    return sanitiseRecords(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return {};
  }
}

export function saveRecords(r: Records): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    // Storage may be full or blocked; records then last for this visit only.
  }
}
