/**
 * What stands behind the page in this folder: begins `pick.py`, says how far it is, and stops it. Only `npm run dev`
 * has this, for it runs programs on the computer it is on; nothing of it gets into the finished game.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import process from 'node:process';
import type { Plugin } from 'vite';

export interface Asked {
  name: string;
  lat: number;
  lon: number;
  across: number;
  down: number;
}

export interface State {
  /** Whether one is being made. */
  busy: boolean;
  name: string;
  step: number;
  of: number;
  text: string;
  /** What went wrong with the last one. */
  error: string;
  done: boolean;
  /** Where one starts from in it, by the name that the game has for that. */
  start: string;
}

/** Takes only what makes sense. `pick.py` looks at it more closely. */
export function asked(raw: unknown): Asked | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { name, lat, lon, across, down } = raw as Record<string, unknown>;
  if (typeof name !== 'string' || !name.trim() || name.length > 40 || /^\s*-|\p{Cc}/u.test(name)) return null;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180))
    return null;
  if (![across, down].every((k) => Number.isInteger(k) && (k as number) >= 2 && (k as number) <= 8))
    return null;
  return { name: name.trim(), lat, lon, across: across as number, down: down as number };
}

/** Only pages of this very server may begin anything, and no other that happens to be open in the browser. */
export function own(headers: IncomingMessage['headers']): boolean {
  const { host = '', origin } = headers;
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return false;
  return (
    origin === `http://${host}` &&
    (headers['content-type'] ?? '').split(';')[0]!.trim() === 'application/json'
  );
}

function python(root: string): string {
  if (process.env['PYTHON']) return process.env['PYTHON'];
  const here = join(root, 'tools', '.venv', 'bin', 'python');
  return existsSync(here) ? here : 'python3';
}

async function read(req: IncomingMessage): Promise<unknown> {
  let text = '';
  for await (const part of req) if ((text += String(part)).length > 2000) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export const picker: Plugin = {
  name: 'city-picker',
  apply: 'serve',
  configureServer(server) {
    const { root } = server.config;
    let child: ChildProcess | null = null;
    let state: State = { busy: false, name: '', step: 0, of: 1, text: '', error: '', done: false, start: '' };

    function stop(): void {
      // The scripts that it has begun as well, which are in its group.
      if (child?.pid)
        try {
          process.kill(-child.pid, 'SIGTERM');
        } catch {
          child.kill();
        }
    }

    function begin(a: Asked): void {
      state = {
        busy: true,
        name: a.name,
        step: 0,
        of: 1,
        text: 'Starting',
        error: '',
        done: false,
        start: '',
      };
      const args = [a.name, a.lat, a.lon, a.across, a.down].map(String);
      const one = spawn(python(root), [join(root, 'tools', 'picker', 'pick.py'), ...args], {
        cwd: root,
        detached: true,
      });
      child = one;
      let [rest, last] = ['', ''];
      one.stdout.setEncoding('utf8').on('data', (text: string) => {
        const lines = (rest + text).split('\n');
        rest = lines.pop()!;
        for (const l of lines) {
          if (l.startsWith('= ')) state = { ...state, start: l.slice(2) };
          const m = /^@ (\d+) (\d+) (.*)$/.exec(l);
          if (m) state = { ...state, step: Number(m[1]), of: Number(m[2]), text: m[3]! };
        }
      });
      one.stderr.setEncoding('utf8').on('data', (text: string) => {
        last = (last + text).slice(-1500);
        process.stderr.write(text);
      });
      const end = (error: string): void => {
        if (child !== one) return;
        child = null;
        state = { ...state, busy: false, error, done: !error };
      };
      one.on('error', (e) => end(`Python could not be started: ${e.message}`));
      one.on('close', (code, signal) => {
        end(
          signal
            ? 'Stopped. What has been downloaded is kept.'
            : code
              ? last.trim().split('\n').slice(-3).join('\n') || 'It failed.'
              : '',
        );
      });
    }

    process.on('exit', stop);
    server.httpServer?.on('close', stop);
    const answer = (res: ServerResponse, code: number, body: unknown): void => {
      res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    server.middlewares.use('/api/picker', (req, res) => {
      void (async () => {
        if (req.method === 'GET') return answer(res, 200, state);
        if (!own(req.headers)) return answer(res, 403, { error: 'Only from this computer.' });
        if (req.method === 'DELETE') {
          stop();
          return answer(res, 200, state);
        }
        if (req.method !== 'POST') return answer(res, 405, { error: 'No.' });
        const a = asked(await read(req));
        if (!a) return answer(res, 400, { error: 'It needs a name of up to 40 letters and a place.' });
        if (state.busy) return answer(res, 409, { error: `${state.name} is still being made.` });
        begin(a);
        answer(res, 202, state);
      })();
    });
  },
};
