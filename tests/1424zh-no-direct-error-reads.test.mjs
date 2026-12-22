/* The rule, not a snapshot: no read of an error's own properties outside the guarded reader, anywhere the server runs from.

   WHY THIS FILE HAS BEEN REWRITTEN TWICE. The first version scanned four files and called itself a class fix. The second walked the
   tree but matched one shape - `err.message` - and silently passed `const { message } = err`, `err['message']`, `(err || {}).message`,
   an alias, and every property outside message|name|code|stack. A regex that names one shape is a snapshot of the instances someone
   already found. So the detector below is a small scanner with alias tracking, and THE SCANNER IS ITSELF TESTED against a set of
   probes that must be caught and a set that must not - the reviewer's method, written into the suite: run the rule against one-line
   probes and record which ones pass silently.

   THE PROPERTY LIST MATTERS MORE THAN THE SHAPE. `detail`, `constraint`, `hint`, `where`, `schema`, `table`, `column`, `internalQuery`
   are the Postgres properties that carry row values, which is the leak this whole class exists to stop. They were not in the list.

   EXCLUSIONS are per directory with a reason and their hits are PRINTED WITH THE LINE, so an exclusion is visible rather than silent. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import test from 'node:test';
import { bodyAt } from './support/read-source.mjs';
import { str } from '../safe-read.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'vendor']);

/* properties an Error or a driver error carries. The pg ones at the end are the point: they name tables, columns and row values. */
const PROPS = ['message', 'name', 'code', 'stack', 'detail', 'constraint', 'hint', 'where', 'schema', 'table', 'column', 'internalQuery', 'severity', 'routine',
  /* an error carried by an error: `err.cause.message` and the AggregateError shape `err.errors[0].message` are reads of the same class */
  'cause', 'errors'];
const BASE_IDENTS = ['err', 'e', 'error', 'ex', 'cause'];

const EXCLUDED = [
  ['tests/', 'test code: a throw here fails the test that wrote it, not a player request'],
  ['dev/', 'developer probes and one-off scripts, never shipped'],
  /* the true reason: the value DID cross a boundary (a failed fetch), so it is not "an error this code created". It is excluded
     because the consumer is the same user's own page rendering a local failure list, not a server response carrying player data. */
  ['public/', 'browser code: the value crossed a boundary, but the consumer is the same user\'s page rendering a local failure list, not a server response carrying player data'],
  ['contracts/verify/', 'hand-run contract checks against a local chain, not the server'],
];

/* --- the scanner --------------------------------------------------------------------------------------------------------- */

const stripComments = (src) => {
  const out = [];
  let inBlock = false;
  src.split('\n').forEach((line, i) => {
    let code = line;
    if (inBlock) { const end = code.indexOf('*/'); if (end === -1) return; code = code.slice(end + 2); inBlock = false; }
    const open = code.lastIndexOf('/*');
    if (open !== -1 && code.indexOf('*/', open) === -1) { inBlock = true; code = code.slice(0, open); }
    out.push([i + 1, code.replace(/\/\/.*$/, '')]);
  });
  return out;
};

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* Returns every read of an error property that is not going through the guarded reader.

   WHY IT TRACKS SCOPE. A name-based rule fires on `e.name` where `e` is a map entry, and a rule that cries wolf is a rule people
   switch off. So an identifier is an error only while it is in scope as one: a `catch (x)` binding, or the parameter of a
   process-level error handler, plus any alias assigned from one. Bare `e` outside a catch is a loop variable, not an error. */
/* A line is not exempt because it mentions the reader: only the guarded call is. `const m = str(err,'message') + err.stack` guards one
   property and reads another, and a whole-line exemption passed it. */
const stripGuardedCalls = (code) => {
  let prev;
  do { prev = code; code = code.replace(/\b(?:str|describe|describeEarly)\s*\([^()]*\)/g, ' '); } while (code !== prev);
  return code;
};

const EVENT_NAMES = /['"](?:error|exit|close|fail|abort|reject|uncaughtException|unhandledRejection)['"]/;

export function scanSource(src, extraFileIdents = []) {
  const lines = stripComments(src);
  const propAlt = PROPS.map(esc).join('|');
  const hits = [];
  const stripped = lines.map(([, code]) => code).join('\n');
  const lineAt = (idx) => stripped.slice(0, idx).split('\n').length - 1;

  /* file-level: the parameter of a process-level handler, with or without parentheses, and with the event named anywhere on the line */
  const fileIdents = new Set(extraFileIdents);
  for (const [, code] of lines) {
    if (!/uncaughtException|unhandledRejection/.test(code)) continue;
    const h = /(?:async\s+)?\(?\s*([A-Za-z_$][\w$]*)\s*\)?\s*=>/.exec(code);
    if (h) fileIdents.add(h[1]);
  }

  /* The scopes an error identifier is bound in. Read with the shared reader (#1400): a catch body and a callback body both end
     where their block ends, and the callback shape is the one this rule missed - `pool.on('error', err => ...)` has no parentheses
     around the parameter, and `.catch(err => ...)` has no event name at all. */
  const scopes = [];
  const push = (idx, ident, from) => {
    let span = 0;
    const arrow = stripped.indexOf('=>', idx);
    if (arrow !== -1 && /^=>\s*\{/.test(stripped.slice(arrow))) {
      try { span = bodyAt(stripped, arrow, 'callback ' + ident).split('\n').length - 1; } catch { span = 0; }
    }
    scopes.push({ from, to: from + span, idents: new Set([ident]) });
  };
  const catchRe = /catch\s*\(\s*([A-Za-z_$][\w$]*)\s*\)/g;
  let m;
  while ((m = catchRe.exec(stripped))) push(m.index, m[1], lineAt(m.index));
  /* `.on('error', err => ...)`, `.once('error', (err) => ...)`, `.catch(err => ...)`, `.catch((err) => ...)`, `process.on(...)` */
  const cbRe = /\.(?:on|once|catch)\s*\(\s*(?:(['"][^'"]*['"])\s*,\s*)?(?:async\s+)?\(?\s*([A-Za-z_$][\w$]*)\s*\)?\s*=>/g;
  while ((m = cbRe.exec(stripped))) {
    const event = m[1];
    const isCatch = /\.catch\s*\(\s*$/.test(stripped.slice(Math.max(0, m.index - 10), m.index + 7));
    if (event && !EVENT_NAMES.test(event) && !/uncaughtException|unhandledRejection/.test(event)) continue;
    if (!event && !isCatch) continue;
    push(m.index, m[2], lineAt(m.index));
  }

  lines.forEach(([lineNo, code], idx) => {
    const active = new Set(fileIdents);
    const here = scopes.filter(sc => idx >= sc.from && idx <= sc.to);
    for (const sc of here) for (const id of sc.idents) active.add(id);
    /* an alias of an in-scope error is an error for the rest of that scope, whether it is declared or assigned */
    for (const sc of here) {
      for (const id of [...sc.idents]) {
        const a = new RegExp(`(?:\\b(?:const|let|var)\\s+)?(?<![.\\w$])([A-Za-z_$][\\w$]*)\\s*=\\s*${esc(id)}\\b`).exec(code);
        if (a && a[1] !== id) { sc.idents.add(a[1]); active.add(a[1]); }
      }
    }
    const bare = stripGuardedCalls(code);
    for (const id of active) {
      const i = esc(id);
      const patterns = [
        new RegExp(`\\b${i}\\s*(?:&&|\\|\\|)?\\s*\\?\\.\\s*(?:${propAlt})\\b`),
        new RegExp(`\\b${i}\\s*(?:&&|\\|\\|)?\\s*\\.\\s*(?:${propAlt})\\b`),
        new RegExp(`\\b${i}\\s*\\??\\.\\s*\\[\\s*['"\`](?:${propAlt})['"\`]\\s*\\]`),
        new RegExp(`\\b${i}\\s*\\[\\s*['"\`](?:${propAlt})['"\`]\\s*\\]`),
        new RegExp(`\\(\\s*${i}\\s*\\|\\|\\s*\\{\\s*\\}\\s*\\)\\s*\\.\\s*(?:${propAlt})\\b`),
        new RegExp(`\\{[^}]*\\b(?:${propAlt})\\b[^}]*\\}\\s*=\\s*${i}\\b`),
      ];
      if (patterns.some(re => re.test(bare))) { hits.push({ line: lineNo, code: code.trim(), ident: id }); break; }
    }
  });
  return hits;
}

/* --- the probes: what the rule must catch, and what it must not ------------------------------------------------------------ */

test('the rule catches every shape a read actually takes', () => {
  const mustCatch = [
    'if (err.message) {}',
    'if (err?.message) {}',
    'const { message } = err;',
    'const e2 = err; return e2.message;',
    "return err['message'];",
    'return (err || {}).message;',
    'return err.detail;',
    'return err.constraint;',
    'return err.hint;',
    'return e.code;',
    'return err.stack;',
    'console.log(error.where);',
  ];
  /* Each probe is a read that happens inside a catch block, so it is wrapped in one: an identifier is only an error while it is
     in scope as one, and a bare snippet has no scope. The binding is the identifier the probe reads. */
  const bind = (probe) => (/\berr\b/.test(probe) ? 'err' : /\berror\b/.test(probe) ? 'error' : 'e');
  /* The shapes below are taken from the tree, not from imagination: a probe set drawn from what the author thought of tests the
     author. `pool.on('error', err => ...)` at server.js:375 and `process.on('uncaughtException', (err) => ...)` at :35 are the
     two registrations that exist; `.catch(` with a named parameter is the shape dev/leak-probe.js uses. Each of the reviewer's
     five holes has a case here. */
  const fromTheTree = [
    "pool.on('error', err => console.error(err.message));",
    "pool.once('error', (err) => console.error(err.message));",
    'p.catch(err => err.stack);',
    'p.catch((err) => err.stack);',
    "process.on('uncaughtException', err => console.log(err.stack));",
    "const m = str(err, 'message') + err.stack;",
    'let a; a = err; return a.message;',
    'return err.cause.message;',
    'return err.errors[0].message;',
    "return e?.['message'];",
  ];
  for (const probe of fromTheTree) {
    /* a callback probe brings its own binding; anything else reads an error that a catch is holding */
    const src = /\.(?:on|once|catch)\(|process\.on\(/.test(probe)
      ? 'function f() { ' + probe + ' }'
      : 'function f() { try { g(); } catch (' + (/\berr\b/.test(probe) ? 'err' : 'e') + ') { ' + probe + ' } }';
    assert.ok(scanSource(src).length > 0, 'the rule must catch a shape that occurs in the tree: ' + probe);
  }
  for (const probe of mustCatch) {
    const src = 'function f() { try { g(); } catch (' + bind(probe) + ') { ' + probe + ' } }';
    assert.ok(scanSource(src).length > 0, 'the rule must catch: ' + probe);
  }
});

test('the rule does not fire on the guarded reader, on parsed bodies, or on player rows', () => {
  const mustPass = [
    "return str(err, 'message');",
    'log(describe(err));',
    "return str(e, 'code');",
    'const message = String((body || {}).message || "");',
    'players.map(p => p.name);',
    'row.table = table;',
    'const { message } = body;',
  ];
  for (const probe of mustPass) {
    assert.deepEqual(scanSource(probe), [], 'the rule must not fire on: ' + probe);
  }
});

/* --- the tree ------------------------------------------------------------------------------------------------------------- */

/* PINNED BY NAME, not counted: a file that disappears from the walk fails this test instead of quietly leaving the census. */
const PINNED = ['server.js', 'presence.js', 'request-error.js', 'db-error-code.js', 'safe-read.js', 'read-body.js', 'ops/deploy/preload-manifest.mjs'];
/* prune.js joins this list when it lands: it is written and held on the retention-sweep PR, not on main. A pinned list that names a
   file which does not exist yet fails for the wrong reason, which teaches a reader to ignore the test. */

function walk() {
  const out = [];
  (function rec(dir) {
    for (const name of readdirSync(dir)) {
      if (SKIP_DIRS.has(name)) continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) rec(p);
      else if (/\.(js|mjs|cjs)$/.test(name)) out.push(relative(ROOT, p));
    }
  })(ROOT);
  return out;
}

const exclusionFor = (f) => {
  if (/^[^/]+\.test\.js$/.test(f)) return 'a test file at the repo root';
  const hit = EXCLUDED.find(([prefix]) => f.startsWith(prefix));
  return hit ? hit[1] : null;
};

test('no direct read of an error property, anywhere the server runs from', () => {
  const files = walk();
  const hits = [];
  const excludedLines = [];
  const guardedByFile = {};
  let inScope = 0;
  for (const f of files) {
    const why = exclusionFor(f);
    const src = readFileSync(join(ROOT, f), 'utf8');
    if (why) {
      /* an excluded file is still scanned, so its hits can be printed rather than forgotten. A scan that cannot run there is
         printed too: two test files build a brace inside a string, and the reader that finds a block by matching braces cannot
         follow it. That is a limit of the reader, and it is visible here rather than silently skipping the file. */
      try {
        for (const h of scanSource(src)) excludedLines.push(`${f}:${h.line} [${why}] ${h.code.slice(0, 90)}`);
      } catch (e) {
        excludedLines.push(`${f} [${why}] not scanned: ${str(e, 'message')}`);
      }
      continue;
    }
    inScope++;
    for (const h of scanSource(src)) hits.push(`${f}:${h.line}: ${h.code.slice(0, 110)}`);
    const guarded = (src.match(/\b(?:str|describe|describeEarly)\(\s*(?:err|e|error|ex|cause)\b/g) || []).length;
    if (guarded) guardedByFile[f] = guarded;
  }
  const summary = `walked ${files.length} files, ${inScope} in scope; guarded reads: ${JSON.stringify(guardedByFile)}`;
  console.log(summary);
  if (excludedLines.length) console.log('excluded hits, with the reason:\n  ' + excludedLines.join('\n  '));

  /* the pinned set must all be present, so a walk that loses files fails instead of passing */
  const missing = PINNED.filter(p => !files.includes(p));
  assert.deepEqual(missing, [], 'every pinned file is present in the walk: missing ' + JSON.stringify(missing));
  /* and every pinned file that handles errors must use the reader */
  for (const p of PINNED) {
    if (['safe-read.js', 'ops/deploy/preload-manifest.mjs'].includes(p)) continue;
    assert.ok(guardedByFile[p] > 0, 'a file that handles errors uses the guarded reader, and that is asserted not just printed: ' + p);
  }
  assert.deepEqual(hits, [], 'every read of an error property goes through the guarded reader:\n' + hits.join('\n') + '\n\n' + summary);
});

test('a callback parameter that is not an error, and a guarded call, stay clean', () => {
  const clean = [
    "pool.on('error', () => {});",
    "stream.on('data', chunk => console.log(chunk.length));",
    'p.then(d => d.message);',
    "req.on('error', err => fail(str(err, 'message')));",
    'return str(err, "detail");',
    'const row = { table: t }; return row.table;',
  ];
  for (const probe of clean) assert.deepEqual(scanSource('function f() { ' + probe + ' }'), [], 'must not fire: ' + probe);
});

test('the regression this rule exists for is red when the direct read is put back', () => {
  /* #813 fixed read-body.js:34 from `err.message` to `str(err, 'message')`. The rule that shipped in #817 scanned that file clean
     and also scanned it clean with the direct read restored, which is the defect that made this rewrite necessary. This test puts
     the direct read back in memory and requires the rule to name the line. */
  const src = readFileSync(join(ROOT, 'read-body.js'), 'utf8');
  assert.deepEqual(scanSource(src), [], 'read-body.js is clean as shipped');
  const broken = src.replace("fail(str(err, 'message') || 'request error')", "fail(err.message || 'request error')");
  assert.notEqual(broken, src, 'the mutation landed');
  const hits = scanSource(broken);
  assert.equal(hits.length, 1, 'exactly one hit with the direct read back');
  assert.equal(hits[0].ident, 'err', 'on the callback parameter');
  assert.equal(hits[0].line, src.split('\n').findIndex(l => l.includes("req.on('error'")) + 1, 'at the line the read is on');
});

test('the reader survives an object that throws on every property', () => {
  const { str, describe } = createRequire(import.meta.url)('../safe-read.js');
  const hostile = new Proxy({}, { get() { throw new Error('every property throws'); } });
  assert.equal(str(hostile, 'message'), '', 'a hostile message reads as empty');
  assert.equal(str(hostile, 'detail'), '', 'and so does a hostile pg detail');
  assert.equal(describe(hostile), 'an error with nothing readable on it', 'a log line still has something to say');
  assert.equal(describe(new Error('plain')), 'plain', 'and a normal error reads normally');
});
