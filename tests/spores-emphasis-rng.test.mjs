import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import * as THREE from '../vendor/three/three.module.js';
import { EXITS } from '../inspire-exits.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, '..');
const THREE_URL = pathToFileURL(join(REPO_ROOT, 'vendor/three/three.module.js')).href;
const SPORES_DIR = join(REPO_ROOT, 'organism');
const SPORES_SRC = readFileSync(join(SPORES_DIR, 'spores.js'), 'utf8');

function makeRandGauss(seed) {
  let s = seed >>> 0;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  let spare = null;
  const gauss = () => {
    if (spare !== null) { const v = spare; spare = null; return v; }
    let u1 = 0;
    while (u1 === 0) u1 = rand();
    const u2 = rand();
    const r = Math.sqrt(-2 * Math.log(u1));
    const theta = 2 * Math.PI * u2;
    spare = r * Math.sin(theta);
    return r * Math.cos(theta);
  };
  return { rand, gauss };
}

function makeCtx(seed) {
  const { rand, gauss } = makeRandGauss(seed);
  const camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 100);
  camera.position.set(0.4, 3.1, 9.6);
  camera.lookAt(0, 2, 0);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return {
    rand,
    gauss,
    pushC: (arr, v) => { arr.push(v, v * 0.92, v * 0.81); },
    makePoints: (pp, pc, ps) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pp), 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pc), 3));
      geometry.setAttribute('psize', new THREE.BufferAttribute(new Float32Array(ps), 1));
      return { geometry, material: { defines: {}, uniforms: {} } };
    },
    capUnderPt: (u, a) => new THREE.Vector3(
      Math.cos(a) * u * 2.1, 0.4 + Math.sin(a) * u * 1.2, Math.sin(a * 0.5) * u * 1.7,
    ),
    capUnderY: (u, a) => 0.4 + Math.sin(a) * u * 1.2,
    mushroom: new THREE.Group(),
    tiltX: 0.045,
    leanZ: 0.021,
    scene: { children: [], add(o) { this.children.push(o); } },
    rimRad: az => 3.15 + 0.12 * Math.sin(az * 1.7),
    rimYoff: az => 0.04 * Math.cos(az * 0.9),
    LEAN_DIR: 0.31,
    CAP_R: 3.15,
    CAP_H: 1.65,
    CAP_Y: 4.52,
    breeze: t => Math.sin(t * 0.47) * 0.31,
    camera,
    addAnimator: () => () => {},
    swayCos: 1,
    swaySin: 0,
  };
}

function snap(sys) {
  const g = sys.sporePts.geometry;
  return {
    pos: Array.from(g.attributes.position.array),
    col: Array.from(g.attributes.color.array),
    siz: Array.from(g.attributes.psize.array),
  };
}

async function loadSpores(stageDir, src, label) {
  const rewritten = src
    .replaceAll("'three'", `'${THREE_URL}'`)
    .replace(/from '(\.\.?\/[^']+)'/g, (_, rel) => `from '${pathToFileURL(join(SPORES_DIR, rel)).href}'`);
  const file = join(stageDir, `${label}.mjs`);
  writeFileSync(file, rewritten);
  return import(pathToFileURL(file).href);
}

function runEmphasis(mod) {
  const sys = mod.createSpores(makeCtx(42));
  sys.shedSpores(24);
  const seat = sys.setDriver({ exits: EXITS });
  seat.prime();
  const before = snap(sys);
  seat.drive({
    eff: [0.85, 0.75, 0.65],
    time: 1.25,
    matrixWorld: new THREE.Matrix4(),
    leanScale: 1,
    transform: 1,
  });
  return { before, after: snap(sys) };
}

test('organism/spores.js initEmphasis() uses makeRng(9127) deterministically', async t => {
  const stageDir = mkdtempSync(join(tmpdir(), 'spores-rng-'));
  t.after(() => rmSync(stageDir, { recursive: true, force: true }));

  const currentMod = await loadSpores(stageDir, SPORES_SRC, 'current');
  const mutatedSrc = SPORES_SRC.replace('const randT = makeRng(9127);', 'const randT = makeRng(9128);');
  assert.notEqual(mutatedSrc, SPORES_SRC, 'expected makeRng(9127) anchor in organism/spores.js');
  const mutatedMod = await loadSpores(stageDir, mutatedSrc, 'mutated');

  const first = runEmphasis(currentMod);
  const second = runEmphasis(currentMod);
  const mutated = runEmphasis(mutatedMod);

  assert.deepEqual(first.after, second.after, 'emphasis output must be byte-identical across fresh instances');
  assert.notDeepEqual(first.before, first.after, 'drive() must visibly update spore attributes after prime()');
  assert.notDeepEqual(first.after, mutated.after, 'changing makeRng(9127) to 9128 must change emphasis output');
});
