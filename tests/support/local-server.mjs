import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

export async function localServer(t, opts = {}) {
  return (await localServerDetailed(t, opts)).base;
}

/* #1469 the same server, plus the two things a test of a FAILED server-side write needs: a preload to fail one store write, and
   the child's stderr. A failure on the collect path happens after the response, so the only place it can be seen is the process's
   own output - reading it from here is what makes "something said so" a check rather than a claim. */
export async function localServerDetailed(t, opts = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'vagro-api-'));
  const env = { PORT: '0', DATA_FILE: join(dir, 'world.json') };
  /* #1487 A TEST THAT NEEDS A FEATURE SWITCH ASKS FOR IT. The legacy collect now defaults to off (the safe default: losing the env
     var must close the path, not open it), so the tests that collect through the slot-less shape pass the mode they were written
     against instead of depending on a default that has changed under them. */
  if (opts.env) Object.assign(env, opts.env);
  if (opts.preload) env.NODE_OPTIONS = '--import ' + opts.preload;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: new URL('../../', import.meta.url),
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let err = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => { err += d; });
  const closed = once(child, 'exit');
  t.after(async () => {
    child.kill();
    await closed;
    await rm(dir, { recursive: true, force: true });
  });
  const lines = createInterface({ input: child.stdout });
  for await (const line of lines) {
    const match = line.match(/on http:\/\/localhost:(\d+) - storage:/);
    if (match) return { base: 'http://127.0.0.1:' + match[1], stderr: () => err, child };
  }
  throw new Error('Local game server exited before listening: ' + err.slice(-400));
}
