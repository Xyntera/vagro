/* #7 city monuments. Original low-poly models built from primitives (no external assets,
   not surveyed copies). Dark stone with one orange accent. Materials are shared across
   every mesh of the same colour. A part thinner than 0.5 does not cast a shadow.
   Placement is a post-pass: no RNG draw and no collider. */
import { BoxGeometry, ConeGeometry, CylinderGeometry, Group, Mesh, SphereGeometry } from '/vendor/three.module.js';
import { M } from '/world.js';

const G = 0.62; // city ground
const ST = '#c9c2b0', ST2 = '#b8b0a0', DK = '#1b1612', SL = '#3a3f4c';
const OR = '#ff8a2a', BR = '#e8b83c', CR = '#e8e2d0', WH = '#f2eee4';
const WT = '#7ec8e8', RD = '#b8402f', BK = '#a8502e', GN = '#2f6a4a', GL = '#d5ebe6';
const O = { em: OR, ei: 0.7 }, brass = { em: BR, ei: 0.45 }, water = { em: WT, ei: 0.4 };

const mats = new Map();
function lmMat(hex, em, ei) {
  const key = hex + '|' + (em || '') + '|' + (ei || 0);
  let mat = mats.get(key);
  if (!mat) {
    mat = M(hex, em ? { emissive: em, emissiveIntensity: ei == null ? 0.55 : ei } : undefined);
    mat.userData.shared = true;
    mats.set(key, mat);
  }
  return mat;
}
function thinGeo(geo) {
  const p = geo.parameters;
  if (!p) return false;
  if (p.width !== undefined) return Math.min(p.width, p.height, p.depth) < 0.5;
  if (p.radiusTop !== undefined) return Math.min(p.radiusTop * 2, p.radiusBottom * 2, p.height) < 0.5;
  if (p.radius !== undefined && p.height !== undefined) return Math.min(p.radius * 2, p.height) < 0.5;
  if (p.radius !== undefined) return p.radius < 0.35;
  return false;
}
function add(g, geo, hex, x, y, z, o) {
  const opt = o || {};
  const mesh = new Mesh(geo, lmMat(hex, opt.em, opt.ei));
  mesh.position.set(x, y, z);
  if (opt.rot) mesh.rotation.set(opt.rot[0] || 0, opt.rot[1] || 0, opt.rot[2] || 0);
  if (opt.sy) mesh.scale.y = opt.sy;
  const thin = thinGeo(geo);
  mesh.castShadow = !thin;
  mesh.receiveShadow = !thin;
  g.add(mesh);
  return mesh;
}
const box = (w, h, d) => new BoxGeometry(w, h, d);
const cyl = (rt, rb, h, n) => new CylinderGeometry(rt, rb, h, n);
const sph = (r) => new SphereGeometry(r, 8, 6);
const cone = (r, h, n) => new ConeGeometry(r, h, n || 6);

function torii(g) {
  for (const x of [-2.1, 2.1]) {
    add(g, box(0.7, 5.2, 0.7), DK, x, G + 2.6, 0);
    add(g, box(1.05, 0.5, 1.05), ST, x, G + 0.25, 0);
  }
  add(g, box(5.4, 0.6, 0.9), OR, 0, G + 5.4, 0, O);
  add(g, box(4.4, 0.32, 0.55), ST2, 0, G + 4.75, 0);
}
function sphinx(g) {
  add(g, box(3.4, 1.2, 1.4), ST, -0.2, G + 0.6, 0);
  add(g, box(1.0, 0.5, 0.6), ST2, 1.5, G + 0.4, 0.4);
  add(g, box(1.0, 0.5, 0.6), ST2, 1.5, G + 0.4, -0.4);
  add(g, box(0.85, 1.1, 0.85), CR, 1.65, G + 1.55, 0);
  add(g, box(0.28, 0.55, 1.2), BR, 1.5, G + 2.05, 0, brass);
  add(g, box(0.45, 0.22, 1.3), OR, 0.3, G + 1.25, 0, O);
}
function pyramid(g) {
  add(g, cyl(2.9, 3.1, 0.5, 4), ST, 0, G + 0.25, 0);
  add(g, cone(2.4, 3.4, 4), GL, 0, G + 2.2, 0);
  add(g, cyl(2.6, 2.6, 0.1, 4), OR, 0, G + 0.55, 0, O);
}
function chariot(g) {
  add(g, cyl(3.2, 3.4, 0.55, 14), ST, 0, G + 0.28, 0);
  add(g, cyl(2.5, 2.5, 0.08, 14), WT, 0, G + 0.58, 0, water);
  for (const a of [0.5, 2.0, 3.6, 5.1]) add(g, box(1.05, 0.55, 0.55), ST2, Math.sin(a) * 1.6, G + 0.85, Math.cos(a) * 1.6, { rot: [0, a, 0] });
  add(g, box(1.5, 0.5, 0.85), BR, 0, G + 1.3, 0, brass);
  add(g, box(0.4, 0.9, 0.32), CR, 0, G + 1.95, 0);
  add(g, cyl(0.16, 0.16, 0.4, 6), OR, 0, G + 2.55, 0, O);
}
function canoe(g) {
  add(g, cyl(3.0, 3.2, 0.45, 12), ST, 0, G + 0.22, 0);
  add(g, box(4.4, 0.55, 1.1), DK, -0.3, G + 0.72, 0);
  add(g, box(1.4, 0.4, 0.65), DK, 2.3, G + 1.15, 0, { rot: [0, 0, -0.65] });
  add(g, box(0.4, 0.4, 0.32), OR, 2.95, G + 1.65, 0, O);
  add(g, box(0.55, 0.12, 0.9), ST2, -0.5, G + 1.05, 0);
  add(g, box(0.55, 0.12, 0.9), ST2, 0.7, G + 1.05, 0);
}
function bastion(g) {
  add(g, box(4.4, 0.5, 4.4), ST, 0, G + 0.25, 0);
  add(g, box(2.1, 4.4, 2.1), CR, 0, G + 2.7, 0);
  add(g, box(2.8, 0.28, 2.8), ST2, 0, G + 3.5, 0);
  for (const [x, z] of [[1.35, 1.35], [1.35, -1.35], [-1.35, 1.35], [-1.35, -1.35]]) add(g, cyl(0.32, 0.36, 1.4, 6), ST, x, G + 5.15, z);
  add(g, cyl(0.18, 0.18, 0.7, 6), OR, 0, G + 5.4, 0, O);
}
function windmill(g) {
  add(g, cyl(1.1, 1.65, 4.2, 8), BK, 0, G + 2.1, 0);
  add(g, cone(1.3, 1.4, 8), DK, 0, G + 4.9, 0);
  add(g, cyl(0.18, 0.18, 0.5, 6), OR, 0, G + 5.8, 0, O);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.35;
    add(g, box(2.2, 0.22, 0.35), ST2, Math.cos(a) * 1.25, G + 4.3 + Math.sin(a) * 1.25, 0.85, { rot: [0, 0, a] });
  }
}
function columnGate(g) {
  for (let i = 0; i < 5; i++) add(g, cyl(0.28, 0.32, 4.0, 6), CR, -2.2 + i * 1.1, G + 2.0, 0);
  add(g, box(5.6, 0.55, 1.25), ST, 0, G + 4.25, 0);
  add(g, box(1.3, 0.4, 0.45), BR, 0, G + 4.7, 0, brass);
  add(g, box(5.0, 0.1, 0.14), OR, 0, G + 4.25, 0.68, O);
}
function lotus(g) {
  add(g, cyl(1.25, 1.45, 1.5, 8), WH, 0, G + 0.75, 0);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    add(g, box(0.32, 2.1, 1.0), WH, Math.sin(a) * 1.55, G + 1.45, Math.cos(a) * 1.55, { rot: [0.45, a, 0] });
  }
  add(g, cyl(0.65, 0.65, 0.18, 8), OR, 0, G + 1.6, 0, O);
}
function sailHotel(g) {
  add(g, box(3.0, 0.7, 1.5), WH, 0, G + 0.35, 0);
  add(g, box(0.6, 5.2, 2.2), WH, 0.25, G + 3.15, 0, { rot: [0, 0, 0.16] });
  add(g, box(0.16, 3.8, 0.14), OR, 0.55, G + 3.1, 0.9, O);
  add(g, box(1.0, 0.8, 1.0), SL, -0.5, G + 1.05, 0);
}
function gondola(g) {
  for (const x of [-2.5, 2.5]) add(g, box(0.55, 3.6, 0.55), SL, x, G + 1.8, 0);
  add(g, box(5.4, 0.1, 0.1), DK, 0, G + 3.5, 0);
  add(g, box(1.25, 0.7, 0.75), OR, 0.3, G + 3.0, 0, O);
  add(g, box(0.8, 0.32, 0.12), GL, 0.3, G + 3.05, 0.4);
}
function bridgeTowers(g) {
  for (const x of [-2.2, 2.2]) {
    add(g, box(1.25, 5.4, 1.25), ST, x, G + 2.7, 0);
    add(g, box(0.65, 1.2, 0.16), DK, x, G + 2.1, 0.68);
    add(g, cone(0.55, 1.0, 4), ST2, x, G + 5.9, 0);
    add(g, cyl(0.14, 0.14, 0.4, 6), OR, x, G + 6.5, 0, O);
  }
  add(g, box(4.4, 0.35, 0.65), SL, 0, G + 4.4, 0);
}
function bridgePylon(g) {
  add(g, box(2.3, 6.2, 1.45), ST, 0, G + 3.1, 0);
  add(g, box(1.15, 2.0, 0.16), DK, 0, G + 2.1, 0.75);
  add(g, box(0.85, 1.3, 0.16), DK, 0, G + 4.3, 0.75);
  add(g, box(0.1, 2.2, 0.1), DK, 1.4, G + 5.0, 0, { rot: [0, 0, 0.45] });
  add(g, box(0.1, 2.2, 0.1), DK, -1.4, G + 5.0, 0, { rot: [0, 0, -0.45] });
  add(g, cyl(0.18, 0.18, 0.45, 6), OR, 0, G + 6.4, 0, O);
}
function harbourArch(g) {
  for (const x of [-2.7, 2.7]) add(g, box(0.6, 1.5, 0.7), ST, x, G + 0.75, 0);
  for (const [x, y, rz] of [[-2.0, 2.0, 0.5], [-1.05, 3.15, 0.28], [0, 3.6, 0], [1.05, 3.15, -0.28], [2.0, 2.0, -0.5]]) add(g, box(1.4, 0.55, 0.55), SL, x, G + y, 0, { rot: [0, 0, rz] });
  add(g, box(5.0, 0.12, 0.55), OR, 0, G + 1.1, 0.45, O);
}
function stoneBoat(g) {
  add(g, cyl(2.9, 3.1, 0.5, 12), ST, 0, G + 0.25, 0);
  add(g, cyl(2.2, 2.2, 0.08, 12), WT, 0, G + 0.52, 0, water);
  add(g, box(2.6, 0.65, 1.15), ST2, -0.15, G + 0.85, 0);
  add(g, box(1.0, 0.4, 0.65), ST, 1.45, G + 1.1, 0, { rot: [0, 0, -0.5] });
  add(g, cyl(0.15, 0.15, 0.7, 6), OR, 0, G + 1.55, 0, O);
}
function merlion(g) {
  add(g, cyl(2.5, 2.7, 0.5, 12), ST, 0, G + 0.25, 0);
  add(g, cyl(1.85, 1.85, 0.08, 12), WT, 0, G + 0.52, 0, water);
  add(g, box(2.1, 0.95, 0.85), WH, -0.25, G + 0.95, 0);
  add(g, box(0.75, 0.85, 0.7), WH, 0.95, G + 1.6, 0);
  add(g, box(0.3, 0.28, 0.55), BR, 1.05, G + 2.1, 0, brass);
  add(g, cyl(0.1, 0.12, 0.7, 5), WT, 1.45, G + 1.45, 0, Object.assign({ rot: [0, 0, -1.05] }, water));
}
function roundTower(g) {
  add(g, cyl(1.65, 1.95, 5.0, 8), ST, 0, G + 2.5, 0);
  add(g, cyl(2.1, 2.1, 0.22, 8), ST2, 0, G + 3.5, 0);
  add(g, cone(1.85, 1.5, 8), DK, 0, G + 5.75, 0);
  for (const a of [0.4, 2.0, 3.5, 5.0]) add(g, box(0.26, 0.48, 0.12), OR, Math.sin(a) * 1.8, G + 2.3, Math.cos(a) * 1.8, O);
}
function tentTower(g) {
  add(g, box(2.5, 0.6, 2.5), ST, 0, G + 0.3, 0);
  add(g, box(1.45, 3.2, 1.45), RD, 0, G + 2.2, 0);
  add(g, cone(1.3, 2.2, 4), GN, 0, G + 4.9, 0);
  add(g, cone(0.26, 0.65, 4), OR, 0, G + 6.3, 0, O);
}
function giantSwing(g) {
  for (const x of [-1.65, 1.65]) {
    add(g, box(0.55, 5.2, 0.55), RD, x, G + 2.6, 0);
    add(g, cone(0.38, 0.65, 4), OR, x, G + 5.5, 0, O);
  }
  add(g, box(3.9, 0.35, 0.5), RD, 0, G + 5.0, 0);
  add(g, box(0.1, 1.5, 0.1), DK, -0.4, G + 4.1, 0);
  add(g, box(0.1, 1.5, 0.1), DK, 0.4, G + 4.1, 0);
  add(g, box(1.2, 0.16, 0.4), ST, 0, G + 3.3, 0);
}
function junk(g) {
  add(g, box(4.0, 0.7, 1.25), DK, 0, G + 0.7, 0);
  add(g, box(1.1, 0.4, 0.75), ST, 1.7, G + 1.1, 0, { rot: [0, 0, -0.4] });
  add(g, cyl(0.1, 0.1, 3.0, 5), SL, -0.55, G + 2.3, 0);
  add(g, cyl(0.08, 0.08, 2.2, 5), SL, 0.85, G + 1.9, 0);
  add(g, box(0.1, 2.0, 1.4), CR, -0.55, G + 2.5, 0);
  add(g, box(0.1, 1.5, 1.2), CR, 0.85, G + 2.1, 0);
  add(g, cyl(0.15, 0.15, 0.4, 6), OR, -1.7, G + 1.45, 0, O);
}
function metalFlower(g) {
  add(g, cyl(0.22, 0.3, 2.1, 6), SL, 0, G + 1.05, 0);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    add(g, box(0.65, 0.12, 1.4), ST2, Math.sin(a) * 0.65, G + 2.4, Math.cos(a) * 0.65, { rot: [0.55, a, 0] });
  }
  add(g, sph(0.38), OR, 0, G + 2.35, 0, O);
}
function clamshell(g) {
  add(g, box(5.0, 0.45, 3.0), ST, 0, G + 0.22, 0);
  add(g, cyl(1.15, 1.15, 0.1, 12), OR, 0, G + 0.52, 0, O);
  add(g, box(0.7, 3.2, 2.0), WH, -1.45, G + 2.0, 0, { rot: [0, 0, 0.28] });
  add(g, box(0.7, 3.2, 2.0), WH, 1.45, G + 2.0, 0, { rot: [0, 0, -0.28] });
}
function figurePorch(g) {
  add(g, box(4.6, 0.45, 1.7), ST, 0, G + 0.22, 0);
  for (const x of [-1.6, -0.55, 0.55, 1.6]) {
    add(g, cyl(0.22, 0.26, 2.7, 6), CR, x, G + 1.75, 0);
    add(g, sph(0.26), CR, x, G + 3.25, 0);
  }
  add(g, box(4.4, 0.4, 1.5), ST2, 0, G + 3.6, 0);
  add(g, box(4.0, 0.1, 0.12), OR, 0, G + 0.52, 0.8, O);
}
function museumShip(g) {
  add(g, box(4.4, 0.85, 1.35), DK, -0.15, G + 0.72, 0);
  add(g, box(1.3, 1.5, 1.15), ST, -1.7, G + 1.55, 0);
  add(g, box(0.85, 0.45, 0.65), ST2, 1.9, G + 1.1, 0, { rot: [0, 0, -0.4] });
  add(g, cyl(0.1, 0.1, 3.2, 5), SL, -0.35, G + 2.7, 0);
  add(g, cyl(0.08, 0.08, 2.4, 5), SL, 0.85, G + 2.2, 0);
  add(g, box(0.1, 0.7, 0.45), OR, -0.35, G + 4.4, 0, O);
}
function goldRaft(g) {
  add(g, cyl(2.3, 2.5, 0.5, 10), ST, 0, G + 0.25, 0);
  add(g, box(2.5, 0.55, 1.15), BR, 0, G + 0.72, 0, brass);
  for (const [x, z] of [[-0.55, 0.15], [0.15, 0.2], [0.7, 0.1], [0.05, -0.2]]) add(g, box(0.26, 0.5, 0.2), BR, x, G + 1.15, z, brass);
  add(g, cyl(0.16, 0.16, 0.4, 6), OR, 0.1, G + 1.55, 0.15, O);
}
function colonialBalcony(g) {
  add(g, box(4.0, 3.4, 1.5), ST, 0, G + 1.7, 0);
  add(g, box(0.9, 1.7, 0.16), DK, 0, G + 1.15, 0.8);
  add(g, box(3.0, 0.16, 0.65), BK, 0, G + 2.2, 0.95);
  add(g, box(3.0, 0.4, 0.12), BK, 0, G + 2.5, 1.25);
  add(g, box(4.4, 0.5, 1.9), RD, 0, G + 3.65, 0);
  add(g, cyl(0.14, 0.14, 0.45, 6), OR, 1.45, G + 2.6, 1.1, O);
}
function marketCanopy(g) {
  for (const [x, z] of [[-1.55, -1.15], [1.55, -1.15], [-1.55, 1.15], [1.55, 1.15]]) add(g, box(0.28, 2.5, 0.28), DK, x, G + 1.25, z);
  add(g, box(3.8, 0.5, 3.0), OR, 0, G + 2.65, 0, O);
  add(g, box(0.7, 0.45, 0.65), ST, -0.35, G + 0.4, 0.2);
  add(g, box(0.55, 0.35, 0.5), ST2, 0.45, G + 0.35, -0.15);
}
function terminus(g) {
  add(g, box(5.0, 2.5, 1.9), ST, 0, G + 1.25, 0);
  add(g, box(1.5, 1.3, 1.5), CR, 0, G + 3.15, 0);
  add(g, sph(1.1), ST2, 0, G + 4.15, 0, { sy: 0.65 });
  for (const x of [-1.9, 1.9]) {
    add(g, box(0.65, 3.2, 0.65), ST, x, G + 1.6, 0);
    add(g, cone(0.48, 0.85, 5), RD, x, G + 3.6, 0);
  }
  add(g, cyl(0.38, 0.38, 0.1, 10), OR, 0, G + 2.1, 1.0, O);
  add(g, box(1.1, 1.5, 0.14), DK, 0, G + 1.15, 1.0);
}

/* Cities that already have a one-off post-pass model (Huaca, giraffe, welcome monument,
   theatre, angel, palace gate, heaven hall, observatory, viewpoint, KL lookout, Menara)
   are not listed. The Hub is not listed. */
export const CITY_MONUMENTS = {
  mumbai: { key: 'terminusGable', place: 'Terminus-inspired gable', build: terminus },
  delhi: { key: 'lotusHall', place: 'Lotus-inspired hall', build: lotus },
  dubai: { key: 'sailHotel', place: 'Sail-inspired hotel', build: sailHotel },
  london: { key: 'bridgeTowers', place: 'Twin bridge towers', build: bridgeTowers },
  paris: { key: 'glassPyramid', place: 'Glass pyramid', build: pyramid },
  newyork: { key: 'bridgePylon', place: 'Bridge pylon', build: bridgePylon },
  tokyo: { key: 'toriiGate', place: 'Torii-inspired gate', build: torii },
  sydney: { key: 'harbourArch', place: 'Harbour arch', build: harbourArch },
  rio: { key: 'hillGondola', place: 'Gondola-inspired span', build: gondola },
  cairo: { key: 'sphinxStatue', place: 'Sphinx-inspired statue', build: sphinx },
  singapore: { key: 'merlionStatue', place: 'Merlion-inspired statue', build: merlion },
  istanbul: { key: 'roundTower', place: 'Round stone tower', build: roundTower },
  rome: { key: 'stoneBoat', place: 'Stone boat fountain', build: stoneBoat },
  berlin: { key: 'columnGate', place: 'Columned city gate', build: columnGate },
  moscow: { key: 'tentTower', place: 'Tent-roof tower', build: tentTower },
  bangkok: { key: 'giantSwing', place: 'Giant swing', build: giantSwing },
  hongkong: { key: 'harbourJunk', place: 'Harbour junk', build: junk },
  buenosaires: { key: 'metalFlower', place: 'Metal flower', build: metalFlower },
  toronto: { key: 'clamshellHall', place: 'Clamshell hall', build: clamshell },
  athens: { key: 'figurePorch', place: 'Figure porch', build: figurePorch },
  amsterdam: { key: 'canalMill', place: 'Canal windmill', build: windmill },
  lisbon: { key: 'riverBastion', place: 'Riverside bastion', build: bastion },
  madrid: { key: 'fountainChariot', place: 'Fountain chariot', build: chariot },
  bogota: { key: 'goldRaft', place: 'Gold raft', build: goldRaft },
  bogotadowntown: { key: 'colonialBalcony', place: 'Colonial balcony', build: colonialBalcony },
  lagosisland: { key: 'marketCanopy', place: 'Market canopy', build: marketCanopy },
  auckland: { key: 'ceremonyCanoe', place: 'Ceremony canoe', build: canoe },
  stockholm: { key: 'museumShip', place: 'Museum ship', build: museumShip },
};

const SOLID_R = { mumbai: 2, delhi: 2, dubai: 1.4, paris: 2.4, newyork: 1.5, cairo: 1.6, singapore: 2.1, istanbul: 1.7, rome: 2.4, moscow: 1.1, hongkong: 1.6, buenosaires: 1.1, toronto: 2, amsterdam: 1.8, lisbon: 1.8, madrid: 2.6, bogota: 1.9, auckland: 2.5, stockholm: 1.9 };
const NEAR = ['monument', 'clockTower', 'photoSpot', 'huacaPucllana', 'giraffeStatue', 'welcomeMonument', 'nationalTheatre', 'angelColumn', 'gwanghwamunGate', 'heavenHall', 'observatoryHall', 'tableViewpoint', 'klLookout', 'menaraPavilion', 'plazaFountain', 'bandstand', 'stoneArch'];

/* First clear site on a fixed ring around the plaza. Margin retries at 7, then 5, then 3 (#155).
   Spawn (0, 10) stays 18 clear (#136). Roads, water, photo spots and earlier post-pass landmarks stay clear.
   Singapore also stays off the scenery side-street stubs, which have no collider of their own. */
export function addCityMonument(world, id, ctx) {
  const spec = CITY_MONUMENTS[id];
  if (!spec) return;
  const { lim, inLand, roadAsphalt, inSwim, inRiver, colliders, places } = ctx;
  /* A userData site that exists but is not an [x, z] array is a bug: fail loudly instead of skipping it. */
  const near = NEAR.map(k => {
    const v = world.userData[k];
    if (v !== undefined && !(Array.isArray(v) && v.length === 2)) throw new Error('city-monuments: bad userData.' + k + ' in ' + id);
    return v;
  }).filter(Array.isArray);
  const dry = (x, z) => inLand(x, z) && !inSwim(x, z) && !inRiver(x, z, 2);
  const sideStreet = id === 'singapore' && ((x, z) => Math.abs(x) < 12 || Math.abs(z) < 12 || Math.abs(z - 40) < 9 || Math.abs(x + 40) < 9); // #168: measured stubs on live: main roads +-5 m at x=0 and z=0, thin stubs +-2 m at z=40 and x=-40 (roadAsphalt 6 m margin below also applies); guard = stub half-width + ~7 m
  const blocked = (x, z, m) => {
    if (Math.abs(x) >= lim - 16 || Math.abs(z) >= lim - 16) return true;
    if (Math.hypot(x, z - 10) < 18) return true;
    if (Math.abs(x) < 8 && z < 16 && z > -14) return true;
    if (sideStreet && sideStreet(x, z)) return true;
    for (const [dx, dz] of [[0, 0], [3.2, 0], [-3.2, 0], [0, 3.2], [0, -3.2]]) if (!dry(x + dx, z + dz)) return true;
    if (roadAsphalt(x, z, 6)) return true;
    if (near.some(o => Math.hypot(x - o[0], z - o[1]) < 16)) return true;
    if (places.some(q => Math.hypot(x - q.x, z - q.z) < 12)) return true;
    if (colliders.some(c => c.hw !== undefined ? Math.abs(x - c.x) < m + c.hw && Math.abs(z - c.z) < m + c.hd : Math.hypot(x - c.x, z - c.z) < m + (c.r || 0))) return true;
    return false;
  };
  let site = null;
  for (const m of [7, 5, 3]) {
    const radii = m > 3 ? [36, 44, 52, 60, 68, 76, 84, 92] : [28, 36, 44, 52, 60, 68, 76, 84, 92, 100, 108];
    for (const shift of [0.41, 0.41 + Math.PI / 32]) {
      for (const rad of radii) {
        for (let k = 0; k < 32 && !site; k++) {
          const ang = k * (Math.PI / 16) + shift, x = Math.sin(ang) * rad, z = -26 + Math.cos(ang) * rad;
          if (!blocked(x, z, m)) site = [x, z];
        }
        if (site) break;
      }
      if (site) break;
    }
    if (site) break;
  }
  if (!site) return;
  const g = new Group();
  g.name = 'city-monument';
  g.position.set(site[0], 0, site[1]);
  g.rotation.y = Math.atan2(-site[0], -26 - site[1]);
  spec.build(g);
  world.add(g);
  world.userData[spec.key] = site;
  const dx = -site[0], dz = -26 - site[1], len = Math.hypot(dx, dz) || 1;
  let px = site[0] + dx / len * 7, pz = site[1] + dz / len * 7;
  if (Math.hypot(px, pz - 10) < 12 || places.some(q => Math.hypot(px - q.x, pz - q.z) < 10)) { px = site[0]; pz = site[1] + 6; }
  if (!dry(px, pz) || roadAsphalt(px, pz, 2)) { px = site[0]; pz = site[1] + 6; }
  if (!dry(px, pz) || roadAsphalt(px, pz, 2)) { px = site[0]; pz = site[1]; }
  places.push({ name: spec.place, x: px, z: pz, r: 9 });
  /* Solid landmarks get a small circle collider (players cannot walk through them). Gates, arches, porches and spans stay walk-through. */
  const cr = SOLID_R[id];
  if (cr) colliders.push({ x: site[0], z: site[1], r: cr, monument: true });
}
