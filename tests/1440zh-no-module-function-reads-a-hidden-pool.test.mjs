/* #1440 A MODULE-SCOPE FUNCTION CANNOT SEE A FUNCTION-SCOPE POOL.

   `funnelSweep()` at module scope calls `pool.connect()`. `pool` is declared inside `initPostgres()` (`let pool = {...}` while the
   schema runs, then `pool = new Pool(...)`), so at module scope that identifier does not exist: every run throws a ReferenceError,
   the function's own catch swallows it, and the hourly sweep has never done anything.

   WHAT MADE IT INVISIBLE FOR SO LONG: nothing in the data could show it. The oldest funnel row is 13 Dec and the retention window is
   30 days, so the DELETE half has never had a row to delete - a working sweep and a broken one produced the same table. The UPDATE
   half does have work: 246 sessions sat with `ended_at IS NULL` and a last sign of life older than 30 minutes, which every run of a
   working sweep would have closed. That is the evidence, and it is why this test exists rather than a data check.

   WHAT THIS PINS: no module-scope function in server.js reads an identifier that is only declared inside another function. The check
   is a scope walk, not a name list: it collects the module's own declarations, then every identifier used by each top-level
   function, and fails on one that is declared nowhere at module scope and is not a global.

   A RED HERE MEANS: a top-level function started using a variable that only exists inside another function - the shape that threw
   for the sweep. Read the named identifier and the function it appears in. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as acorn from '../ops/vendor/acorn.mjs';

const SERVER = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* THE COLLECTOR IS A FUNCTION OF A SOURCE STRING, NOT OF server.js, so the test can feed it the shapes it must catch. A check
   that has only ever been run on a clean file has not been shown to be able to fail - and this one already could not see a
   top-level `const sweepFn = async () => pool.query(...)`, which is the same defect in a different declaration form. */
function hiddenReads(src) {
const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true });

/* everything the module itself declares at the top level */
const declared = new Set();
for (const node of ast.body) {
  if (node.type === 'VariableDeclaration') for (const d of node.declarations) {
    if (d.id.type === 'Identifier') declared.add(d.id.name);
    if (d.id.type === 'ObjectPattern') for (const p of d.id.properties) if (p.value && p.value.type === 'Identifier') declared.add(p.value.name);
    if (d.id.type === 'ArrayPattern') for (const el of d.id.elements) if (el && el.type === 'Identifier') declared.add(el.name);
  }
  if (node.type === 'FunctionDeclaration' && node.id) declared.add(node.id.name);
  if (node.type === 'ClassDeclaration' && node.id) declared.add(node.id.name);
}

/* every name bound anywhere inside a function, so a parameter or a local is not mistaken for a global */
const bound = (fn) => {
  const out = new Set();
  (function walk(n, depth) {
    if (!n || typeof n !== 'object') return;
    const names = (pat) => {
      if (!pat || typeof pat !== 'object') return;
      if (pat.type === 'Identifier') { out.add(pat.name); return; }
      if (pat.type === 'ObjectPattern') for (const pr of pat.properties) names(pr.value || pr.argument);
      if (pat.type === 'ArrayPattern') for (const el of pat.elements) names(el);
      if (pat.type === 'AssignmentPattern') names(pat.left);
      if (pat.type === 'RestElement') names(pat.argument);
    };
    if (n.type === 'VariableDeclarator') names(n.id);
    if ((n.type === 'ForOfStatement' || n.type === 'ForInStatement') && n.left) names(n.left.type === 'VariableDeclaration' ? n.left.declarations[0].id : n.left);
    if (n.type === 'CatchClause' && n.param) names(n.param);
    if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') {
      if (n.id && n.id.name) out.add(n.id.name);
      for (const p of n.params) if (p.type === 'Identifier') out.add(p.name);
      if (n.params.some(p => p.type !== 'Identifier')) for (const p of n.params) (function deep(x) { if (!x || typeof x !== 'object') return; if (x.type === 'Identifier') out.add(x.name); for (const k in x) { const v = x[k]; if (Array.isArray(v)) v.forEach(deep); else if (v && typeof v === 'object') deep(v); } })(p);
    }
    for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach(x => walk(x, depth + 1)); else if (v && typeof v === 'object') walk(v, depth + 1); }
  })(fn, 0);
  return out;
};
const GLOBALS = new Set(['require', 'module', 'exports', '__dirname', '__filename', 'process', 'console', 'Buffer', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'setImmediate', 'fetch', 'URL', 'Date', 'Math', 'JSON', 'Promise', 'Object', 'Array', 'String', 'Number', 'Boolean', 'Error', 'TypeError', 'Map', 'Set', 'WeakMap', 'RegExp', 'Symbol', 'Intl', 'TextEncoder', 'TextDecoder', 'crypto', 'globalThis', 'undefined', 'NaN', 'Infinity', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'structuredClone', 'queueMicrotask', 'AbortController', 'URLSearchParams', 'atob', 'btoa', 'arguments', 'eval', 'Uint8Array', 'BigInt', 'ArrayBuffer', 'DataView', 'Uint32Array', 'Uint16Array', 'Int8Array', 'Float64Array', 'WeakSet', 'Reflect', 'Proxy', 'SharedArrayBuffer', 'Atomics', 'WebAssembly', 'performance', 'navigator', 'URLPattern', 'AbortSignal', 'AbortController', 'Event', 'EventTarget', 'MessageChannel', 'BroadcastChannel']);

/* EVERY TOP-LEVEL FUNCTION FORM, not just declarations: a function expression or an arrow assigned to a module-scope const is
   module-scope code with exactly the same blind spot, and the walk has to visit it or the class is only half covered. */
const topFns = [];
for (const node of ast.body) {
  if (node.type === 'FunctionDeclaration' && node.id) topFns.push({ label: node.id.name, fn: node });
  if (node.type === 'VariableDeclaration') for (const d of node.declarations) {
    if (d.id.type === 'Identifier' && d.init && (d.init.type === 'FunctionExpression' || d.init.type === 'ArrowFunctionExpression')) {
      topFns.push({ label: d.id.name, fn: d.init });
    }
  }
}

const offenders = [];
for (const { label, fn } of topFns) {
  const node = fn;
  const local = bound(node);
  (function walk(n, skip) {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'MemberExpression' && !n.computed) { walk(n.object); walk(n.property, true); return; }
    if (n.type === 'Property' && !n.computed) { walk(n.value); return; }
    if (skip) return;
    if (n.type === 'Identifier' && n.name) {
      const name = n.name;
      if (!local.has(name) && !declared.has(name) && !GLOBALS.has(name) && name !== 'pool') offenders.push({ fn: label, name });
      /* `pool` is the case this file exists for: it is declared inside initPostgres, never at module scope */
      if (name === 'pool' && !local.has('pool') && !declared.has('pool')) offenders.push({ fn: label, name });
    }
    for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach(x => walk(x)); else if (v && typeof v === 'object') walk(v); }
  })(node);
}

const uniq = [...new Map(offenders.map(o => [o.fn + ':' + o.name, o])).values()];
return uniq.map(o => o.fn + ' uses ' + o.name);
}

/* the green half: the shipped file is clean */
assert.deepEqual(hiddenReads(SERVER), [], 'no module-scope function reads a variable that only exists inside another function');

/* the red half, through the same code path: the three declaration forms that carry the defect, each of which must be named */
const PRELUDE = 'function initPostgres() { let pool = null; pool = 1; return pool; }\n';
assert.deepEqual(hiddenReads(PRELUDE + 'async function funnelSweep() { await pool.connect(); }\n'), ['funnelSweep uses pool'],
  'a function declaration reading the hidden pool is named');
assert.deepEqual(hiddenReads(PRELUDE + 'const sweepFn = async () => { await pool.query("select 1"); };\n'), ['sweepFn uses pool'],
  'an arrow assigned to a module-scope const reading the hidden pool is named');
assert.deepEqual(hiddenReads(PRELUDE + 'const sweepFn = function () { return pool; };\n'), ['sweepFn uses pool'],
  'a function expression assigned to a module-scope const reading the hidden pool is named');

const src = SERVER;
/* and the fix direction is pinned: the pool stays private, so the scheduled work asks the store for a client */
assert.match(src, /sweepClient|pruneQuery/, 'the scheduled work gets its database access from the store, not from a widened module variable');
console.log('no module function reads a hidden pool: ok');
