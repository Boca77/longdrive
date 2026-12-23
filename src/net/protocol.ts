/**
 * What the game and the server in `netlify/server` say to each other when people drive together.
 * Both import this file and the server runs it as it is, so it has to stay free of other imports.
 */

/** Raise it when an older game could no longer understand the server, or the other way round. */
export const VERSION = 1;
/** The most cars in one drive. */
export const MOST = 8;
/** Milliseconds between two reports of where a car is. */
export const BEAT = 1000 / 15;
export const PATH = '/together';
export const NAME_LENGTH = 16;

/** No vowels, so that no words turn up, and nothing that is easily taken for something else. */
export const LETTERS = 'BCDFGHJKLMNPQRTVWX';
export const CODE_LENGTH = 4;

/** How a driver appears to the others. */
export interface Look {
  name: string;
  car: string;
  paint: string;
}

/** The hour and the weather, which everybody in a drive shares. */
export interface Sky {
  time: string;
  weather: string;
}

export interface Player {
  id: number;
  look: Look;
}

/** What a car is up to, as bits of the last number of a report. */
export const DOING = { braking: 1, reversing: 2, handbrake: 4, parked: 8, away: 16 } as const;

/** Clock in ms, x, y, z, yaw, pitch, roll, speed along x and z, front wheels' angle, {@link DOING}. */
export type Report = readonly number[];
export const REPORT_LENGTH = 11;

export type ToServer =
  | { kind: 'hello'; version: number; code: string | null; make: boolean; look: Look; sky: Sky }
  | { kind: 'look'; look: Look }
  | { kind: 'sky'; sky: Sky }
  | { kind: 'at'; at: Report };

export type ToPlayer =
  | { kind: 'welcome'; code: string; you: number; players: Player[]; sky: Sky }
  | { kind: 'player'; player: Player }
  | { kind: 'left'; id: number }
  | { kind: 'sky'; sky: Sky }
  | { kind: 'at'; id: number; at: Report };

/** Why the server hangs up, as WebSocket close codes. */
export const BYE = { full: 4000, unknown: 4001, idle: 4002, version: 4003, noise: 4004, busy: 4005 } as const;

/** Makes a code out of whatever somebody typed, or `null` if it can't be one. */
export function readCode(text: string): string | null {
  const code = text.toUpperCase().replace(/[\s-]/g, '');
  return code.length === CODE_LENGTH && [...code].every((c) => LETTERS.includes(c)) ? code : null;
}

/** A name fit to be shown to others: one short line without anything invisible in it. */
export function readName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const plain = raw.replace(/\s+/g, ' ').replace(/\p{C}/gu, '').replace(/ +/g, ' ');
  return [...plain.trim()].slice(0, NAME_LENGTH).join('').trim();
}

export function readReport(raw: unknown): Report | null {
  if (!Array.isArray(raw) || raw.length !== REPORT_LENGTH) return null;
  return raw.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e13)
    ? (raw as number[])
    : null;
}
