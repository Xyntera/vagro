// npm run check: syntax-check every public/*.js as an ES module, then run node --test. Exits non-zero on any failure.
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const files = readdirSync(pub).filter(f => f.endsWith('.js')).sort();
let bad = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: readFileSync(join(pub, f)), encoding: 'utf8' });
  if (r.status !== 0) { bad++; console.error('FAIL ' + f + '\n' + (r.stderr || '')); }
}
console.log(`syntax: ${files.length - bad}/${files.length} files OK`);
if (bad) process.exit(1);
const t = spawnSync(process.execPath, ['--test'], { cwd: root, stdio: 'inherit' });
process.exit(t.status === null ? 1 : t.status);
