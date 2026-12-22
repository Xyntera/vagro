/* The rule, not a snapshot: no read of an error's own properties outside the guarded reader, anywhere the server runs from.

   SIX ROUNDS, AND WHAT THEY TAUGHT. This file was rewritten six times. The first scanned four files. The next matched one shape.
   The next three approximated JavaScript scoping by hand - spans from the next arrow, brace matching, allowlists - and each fix
   closed one shape and opened another: a multi-line catch body was never in scope, a callback parameter was never in scope, a
   line that mentioned `str(` was exempt wholesale. The reviewer found the new hole every time, and the reason was always the
   same: a hand-rolled approximation of scoping is a parser, written badly.

   So there is no scoping heuristic left. The files are parsed with acorn and the AST is walked, which is the only thing here that
   knows what a binding is. Production code was not renamed to make this easier: the three legitimate uses of `.message` and
   `.code` in server-side code (`body.message`, `body.code` on parsed request bodies, `r.code` on a result) are recognised for
   what they are, and renaming a request field on the wallet route to suit a lint would have been risk taken for a tool.

   WHAT COUNTS AS AN ERROR BINDING: the parameter of a `catch`, including a destructured one; the first parameter of a `.catch(fn)`
   or `.on('error', fn)` / `.once('error', fn)` / `.then(ok, fn)` callback; a `process.on('uncaughtException'|'unhandledRejection')`
   parameter; and any name assigned from one of those inside the same scope.

   WHAT COUNTS AS A READ: any member expression whose base resolves to an error binding and whose property chain contains a name
   an error carries - `message`, `name`, `code`, `stack`, `cause`, `errors`, and the pg properties that hold row values (`detail`,
   `constraint`, `hint`, `where`, `schema`, `table`, `column`, `internalQuery`, `severity`, `routine`). A destructuring pattern
   that pulls one of those out of an error is the same read.

   WHAT IS NOT A READ: the same expression as the first argument of `str`, `describe` or `describeEarly`. The CALL is exempt, not
   the line - a line may guard one property and read another, and that second read still fails.

   STILL NOT COVERED, named rather than left to be discovered: an error passed into another function and read there (`handle(err)`
   then `e.message` inside), a rethrow that rebinds to a name no binding links to the original, and a property reached through a
   computed key that is not a literal (`err[key]`). None of these occurs in the tree today. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import test from 'node:test';
/* acorn is vendored, not a dependency: CI installs with --omit=dev and Heroku prunes devDependencies, so a parser behind a
   devDependency makes this test fail wherever it matters most - on the runner. ops/vendor/acorn.mjs is acorn 8.19.2, MIT, with its
   licence beside it. */
import { parse } from '../ops/vendor/acorn.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'vendor']);

const PROPS = new Set(['message', 'name', 'code', 'stack', 'cause', 'errors', 'detail', 'constraint', 'hint', 'where',
  'schema', 'table', 'column', 'internalQuery', 'severity', 'routine']);
const READERS = new Set(['str', 'describe', 'describeEarly']);
const CALLBACK_ERROR_METHODS = new Set(['catch']);
const EVENT_METHODS = new Set(['on', 'once']);
const ERROR_EVENTS = /^(error|exit|close|fail|abort|reject|uncaughtException|unhandledRejection)$/;

const EXCLUDED = [
  ['tests/', 'test code: a throw here fails the test that wrote it, not a player request'],
  ['dev/', 'developer probes and one-off scripts, never shipped'],
  /* the value DID cross a boundary (a failed fetch), so it is not "an error this code created". It is excluded because the
     consumer is the same user's own page rendering a local failure list, not a server response carrying player data. */
  ['public/', 'browser code: the value crossed a boundary, but the consumer is the same user\'s page rendering a local failure list, not a server response carrying player data'],
  ['contracts/verify/', 'hand-run contract checks against a local chain, not the server'],
];

/* --- the walk ------------------------------------------------------------------------------------------------------------ */

const parseSource = (src) => parse(src, {
  ecmaVersion: 'latest', sourceType: 'module', locations: true,
  allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true, allowHashBang: true,
});

const paramNames = (param) => {
  if (!param) return [];
  if (param.type === 'Identifier') return [param.name];
  if (param.type === 'AssignmentPattern') return paramNames(param.left);
  if (param.type === 'ObjectPattern') return param.properties.flatMap(p => (p.value ? paramNames(p.value) : []));
  return [];
};

/* the base identifier of a member chain: `err.cause.message` -> err */
const baseIdent = (node) => {
  let n = node;
  while (n && n.type === 'MemberExpression') n = n.object;
  /* `(err || {}).message` and `(err ?? {}).message` read the error through a guard, which is the shape the old reader used */
  while (n && (n.type === 'LogicalExpression')) n = n.left;
  return n && n.type === 'Identifier' ? n.name : null;
};

const isReaderCall = (parent, node) => parent && parent.type === 'CallExpression'
  && parent.arguments[0] === node
  && ((parent.callee.type === 'Identifier' && READERS.has(parent.callee.name))
    || (parent.callee.type === 'MemberExpression' && parent.callee.property && READERS.has(parent.callee.property.name)));

export function scanSource(src) {
  const ast = parseSource(src);
  const hits = [];
  const hit = (node, name, why) => hits.push({ line: node.loc.start.line, name, why, code: src.split('\n')[node.loc.start.line - 1].trim().slice(0, 120) });

  /* `seen` is the set of names that are an error in the current lexical position. It is copied when a scope opens and extended
     when an alias is assigned, so nothing here guesses where a block ends. */
  const walk = (node, seen, parent) => {
    if (!node || typeof node.type !== 'string') return;
    let here = seen;

    if (node.type === 'CatchClause') {
      /* a destructured binding is a read at the point it is bound: `catch ({ message })` takes the property out of the error */
      if (node.param && node.param.type === 'ObjectPattern') {
        const pulled = node.param.properties.map(p => (p.key && (p.key.name || p.key.value)) || '').filter(k => PROPS.has(k));
        if (pulled.length) hit(node, 'catch binding', 'destructures .' + pulled.join(', .'));
      }
      here = new Set([...seen, ...paramNames(node.param)]);
      walk(node.body, here, node);
      return;
    }

    if (node.type === 'CallExpression') {
      const callee = node.callee;
      const prop = callee && callee.type === 'MemberExpression' && callee.property && callee.property.type === 'Identifier' ? callee.property.name : null;
      let cb = null;
      if (prop && CALLBACK_ERROR_METHODS.has(prop)) cb = node.arguments[0];
      if (prop && EVENT_METHODS.has(prop)) {
        const ev = node.arguments[0];
        const named = ev && ev.type === 'Literal' && typeof ev.value === 'string' && ERROR_EVENTS.test(ev.value);
        if (named) cb = node.arguments[1];
      }
      if (prop === 'then' && node.arguments.length > 1) cb = node.arguments[1];
      if (cb && (cb.type === 'ArrowFunctionExpression' || cb.type === 'FunctionExpression')) {
        const inner = new Set([...seen, ...paramNames(cb.params[0])]);
        walk(cb.body, inner, cb);
        return;
      }
    }

    /* a block is walked statement by statement so an alias introduced by one statement is in scope for the next: `const e2 = err;
       return e2.message;` is a read of the error, and a walk that forgot the alias between statements would miss it. */
    if (node.type === 'BlockStatement' || node.type === 'Program') {
      const local = new Set(seen);
      for (const stmt of node.body) {
        walk(stmt, local, node);
        if (stmt.type === 'VariableDeclaration') {
          for (const d of stmt.declarations) {
            if (d.id.type === 'Identifier' && d.init && d.init.type === 'Identifier' && local.has(d.init.name)) local.add(d.id.name);
          }
        }
      }
      return;
    }

    if (node.type === 'AssignmentExpression' && node.right.type === 'Identifier' && seen.has(node.right.name) && node.left.type === 'Identifier') {
      seen.add(node.left.name); /* the binding stays in scope for the rest of this scope, which is what the set already models */
    }

    if (node.type === 'MemberExpression' && !isReaderCall(parent, node)) {
      const base = baseIdent(node);
      if (base && seen.has(base)) {
        /* any property in the chain that an error carries, at any depth */
        let n = node;
        const props = [];
        while (n && n.type === 'MemberExpression') { if (n.property.type === 'Identifier') props.push(n.property.name); else if (n.property.type === 'Literal' && typeof n.property.value === 'string') props.push(n.property.value); n = n.object; }
        const bad = props.find(p => PROPS.has(p));
        if (bad) hit(node, base, 'reads .' + bad);
      }
    }

    if (node.type === 'VariableDeclarator' && node.id.type === 'ObjectPattern' && node.init && node.init.type === 'Identifier' && seen.has(node.init.name)) {
      const pulled = node.id.properties.map(p => (p.key && (p.key.name || p.key.value)) || '').filter(k => PROPS.has(k));
      if (pulled.length) hit(node, node.init.name, 'destructures .' + pulled.join(', .'));
    }

    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'start' || key === 'end') continue;
      const value = node[key];
      if (Array.isArray(value)) { for (const child of value) if (child && typeof child.type === 'string') walk(child, here, node); }
      else if (value && typeof value.type === 'string') walk(value, here, node);
    }
  };

  walk(ast, new Set(), null);
  return hits;
}

/* --- the probes ---------------------------------------------------------------------------------------------------------- */

/* Every probe is written the way the codebase writes: multi-line, indented, the block on its own lines. The earlier versions of
   this file wrapped each probe in a one-line `catch (err) { PROBE }`, which is a shape nobody writes, and the harness could not see
   a multi-line gap for the same reason the rule could not. One probe below is a verbatim copy of a real multi-line catch from
   server.js:3283 with a direct read put inside it. */
const catchBlock = (body, ident = 'err') => ['function f() {', '  try {', '    g();', '  } catch (' + ident + ') {', body, '  }', '}'].join('\n');

test('the rule catches every shape a read actually takes', () => {
  const probes = [
    catchBlock("    if (err.message) return;"),
    catchBlock("    if (err?.message) return;"),
    catchBlock('    const { message } = err;'),
    catchBlock('    const e2 = err;', 'err').replace('const e2 = err;', 'const e2 = err;\n    return e2.message;'),
    catchBlock("    return err['message'];"),
    catchBlock('    return (err || {}).message;'),
    catchBlock('    return err.detail;'),
    catchBlock('    return err.constraint;'),
    catchBlock('    return err.cause.message;'),
    catchBlock('    return err.errors[0].message;'),
    catchBlock("    return e?.['message'];", 'e'),
    catchBlock('    let a;\n    a = err;\n    return a.message;'),
    catchBlock("    const m = str(err, 'message') + err.stack;"),
    /* the destructured catch: cheap in an AST, and the one shape a rename would have removed */
    ['function f() {', '  try {', '    g();', '  } catch ({ message }) {', '    return message;', '  }', '}'].join('\n'),
    /* verbatim from server.js:3283, with a direct read inserted */
    ['function f() {', '  try {', '    g();', '  } catch (err) {', "      const tooBig = reportRequestError(req, res, req.url, err);", "      if (tooBig || err.message === 'request timeout') res.on('finish', () => req.destroy());", '  }', '}'].join('\n'),
    /* the callback shapes the tree actually uses */
    ["pool.on('error', err => {", '  console.error(err.message);', '});'].join('\n'),
    ["pool.once('error', (err) => {", '  console.error(err.stack);', '});'].join('\n'),
    ['p.catch(err => {', '  return err.stack;', '});'].join('\n'),
    ['p.catch((err) => {', '  return err.stack;', '});'].join('\n'),
    ["process.on('uncaughtException', err => {", '  console.log(err.stack);', '});'].join('\n'),
  ];
  for (const probe of probes) {
    assert.ok(scanSource(probe).length > 0, 'the rule must catch:\n' + probe);
  }
});

test('the rule does not fire on the guarded reader, on parsed bodies, or on player rows', () => {
  const clean = [
    catchBlock("    return str(err, 'message');"),
    catchBlock("    fail(str(err, 'message') || 'request error');"),
    catchBlock('    return describe(err);'),
    ['function f(body, r, m) {', "  const message = String((body || {}).message || '');", "  const code = String(body.code || '').replace(/\\D/g, '');", '  return send(res, r.code || 400, { error: m, message });', '}'].join('\n'),
    ['function f() {', '  const row = { table: t };', '  return row.table;', '}'].join('\n'),
    ["pool.on('error', () => {", '  console.error(1);', '});'].join('\n'),
    ['p.then(d => {', '  return d.message;', '});'].join('\n'),
    ['function f() {', '  for (const e of m) { if (e.name) return e.name; }', '}'].join('\n'),
  ];
  for (const probe of clean) assert.deepEqual(scanSource(probe), [], 'must not fire:\n' + probe);
});

test('the regression this rule exists for is red when the direct read is put back', () => {
  /* #813 fixed read-body.js:34 from `err.message` to `str(err, 'message')`. The rule that shipped in #817 scanned that file clean
     with the direct read restored, which is the defect that made this rewrite necessary. */
  const src = readFileSync(join(ROOT, 'read-body.js'), 'utf8');
  assert.deepEqual(scanSource(src), [], 'read-body.js is clean as shipped');
  const broken = src.replace("fail(str(err, 'message') || 'request error')", "fail(err.message || 'request error')");
  assert.notEqual(broken, src, 'the mutation landed');
  const hits = scanSource(broken);
  assert.equal(hits.length, 1, 'exactly one hit with the direct read back');
  assert.equal(hits[0].name, 'err', 'on the callback parameter');
  assert.equal(hits[0].line, src.split('\n').findIndex(l => l.includes("req.on('error'")) + 1, 'at the line the read is on');
});

/* --- the tree ------------------------------------------------------------------------------------------------------------ */

const walkTree = () => {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (SKIP_DIRS.has(name)) continue;
      const p = join(dir, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (/\.(?:js|mjs|cjs)$/.test(name)) files.push(p.slice(ROOT.length));
    }
  };
  walk(ROOT);
  return files.sort();
};

const exclusionFor = (f) => {
  if (/^[^/]+\.test\.js$/.test(f)) return 'a test file at the repo root';
  const hit = EXCLUDED.find(([prefix]) => f.startsWith(prefix));
  return hit ? hit[1] : null;
};

/* The files that carry the server's error handling. A walk that silently lost one of them would pass every other assertion here,
   which is the partial-walk hole: the census is pinned, and so is the fact that each of these actually calls the reader. */
const PINNED = ['server.js', 'presence.js', 'request-error.js', 'db-error-code.js', 'safe-read.js', 'read-body.js', 'ops/deploy/preload-manifest.mjs'];

test('no direct read of an error property, anywhere the server runs from', () => {
  const files = walkTree();
  const hits = [];
  const excludedHits = [];
  const guardedByFile = {};
  let inScope = 0;
  for (const f of files) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    const why = exclusionFor(f);
    let found;
    try { found = scanSource(src); } catch (e) { found = []; if (!why) hits.push(`${f}: does not parse - ${e.message}`); }
    if (why) { for (const h of found) excludedHits.push(`${f}:${h.line} [${why}] ${h.code}`); continue; }
    inScope++;
    for (const h of found) hits.push(`${f}:${h.line}: ${h.why} on ${h.name} - ${h.code}`);
    const guarded = (src.match(/\b(?:str|describe|describeEarly)\(/g) || []).length;
    if (guarded) guardedByFile[f] = guarded;
  }
  console.log(`walked ${files.length} files, ${inScope} in scope`);
  if (excludedHits.length) {
    const shown = excludedHits.slice(0, 12);
    console.log(`excluded hits, with the reason (${excludedHits.length} in total, first ${shown.length}):\n  ` + shown.join('\n  '));
  }
  console.log('guarded reads: ' + JSON.stringify(guardedByFile));
  assert.ok(inScope > 20, 'the walk reached the server-side files: ' + inScope);
  const missing = PINNED.filter(p => !files.includes(p));
  assert.deepEqual(missing, [], 'every pinned file is present in the walk: missing ' + JSON.stringify(missing));
  for (const p of PINNED) {
    if (p === 'safe-read.js' || p === 'ops/deploy/preload-manifest.mjs') continue;
    assert.ok(guardedByFile[p] > 0, 'a file that handles errors uses the guarded reader, and that is asserted not just printed: ' + p);
  }
  assert.deepEqual(hits, [], 'every read of an error property goes through the guarded reader:\n' + hits.join('\n'));
});

test('the reader survives an object that throws on every property', () => {
  const { str, describe } = createRequire(import.meta.url)('../safe-read.js');
  const hostile = new Proxy({}, { get() { throw new Error('every property throws'); } });
  assert.equal(str(hostile, 'message'), '', 'a hostile message reads as empty');
  assert.equal(str(hostile, 'detail'), '', 'and so does a hostile pg detail');
  assert.equal(describe(hostile), 'an error with nothing readable on it', 'a log line still has something to say');
  assert.equal(describe(new Error('plain')), 'plain', 'and a normal error reads normally');
});
