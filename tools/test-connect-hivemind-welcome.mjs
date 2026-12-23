// Hivemind's welcome: its hub marker keeps the route's own front and crisp head,
// while its distant web rises with the whole three-beat arrival. Builds the real
// chapter once per arc / view (both are read at module load, so one process each).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { installVendorResolver } from './render-report-lib.mjs';

const VIEWS = ['arc=a', 'arc=c', 'arc=orig', 'connect=classic'];
const view = process.argv[2];
if (!view) {
  for (const v of VIEWS) {
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), v], { stdio: 'inherit' });
  }
  process.exit(0);
}

installVendorResolver();
globalThis.location = { search: `?photos=0&${view}` };
const { fetchController } = await import('./test-portrait-harness.mjs');
const geom = file => readFileSync(new URL('../static/geom/' + file, import.meta.url));
fetchController.mode = 'manifest-ok';
fetchController.manifest = JSON.parse(geom('manifest.json'));
fetchController.bins = { 'static/geom/connect.bin': Uint8Array.from(geom('connect.bin')).buffer };
await (await import('../journey/lib/baked.js')).ready;
globalThis.innerWidth = 390;
globalThis.innerHeight = 844;
document.addEventListener = () => {};
document.querySelectorAll = () => [];
document.getElementById = () => null;
window.addEventListener = () => {};
const THREE = await import('three');
const { createFramePublisher } = await import('../journey/frame/publication.js');
const { createConnect } = await import('../journey/chapters/connect/index.js');
const { CONNECT_ROT_Y } = await import('../journey/chapters/connect/camera.js');
const { rotXZ } = await import('../journey/lib/rot-y.js');

const ground = new THREE.Group();
for (let i = 0; i < 7; i++) {
  const obj = new THREE.Object3D();
  obj.material = { opacity: 1, userData: { uWin: {} } };
  ground.add(obj);
}
const api = {
  scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(),
  renderer: { domElement: new EventTarget() }, controls: { target: new THREE.Vector3() },
  groups: { ground, mushroom: new THREE.Group(), stem: new THREE.Group() }, addAnimator() {},
};
api.frame = createFramePublisher(api).frame;
const connect = createConnect(api);
const meshes = connect.group.children.filter(o => o.material?.uniforms?.uHivemindWelcome);
assert.equal(meshes.length, 2, 'strands and points share the welcome');
const strands = meshes.find(o => o.isLineSegments), points = meshes.find(o => o.isPoints);
const welcome = strands.material.uniforms.uHivemindWelcome.value;
assert.equal(points.material.uniforms.uHivemindWelcome.value, welcome);

/* The disc is compared against group-LOCAL vertices, so it must hold the
   unrotated hub and only the group transform may carry it to the marker. */
const node = connect.visibility.nodeWorld('hivemind');
const [wx, wz] = rotXZ(welcome.x, welcome.y, CONNECT_ROT_Y);
assert.ok(Math.hypot(wx - node.x, wz - node.z) < 1e-6, `${view} welcome disc misses its marker`);

const { position, aA, aB } = strands.geometry.attributes;
const [lx, lz] = rotXZ(node.x, node.z, -CONNECT_ROT_Y);
assert.ok(Math.hypot(welcome.x - lx, welcome.y - lz) < 1e-6, `${view} welcome is not group-local`);
let hubAlong = Infinity, hubTop = -1;
for (let i = 0; i < position.count; i++) {
  if (aA.getW(i) !== -1 || aB.getW(i) !== 1) continue;
  hubAlong = Math.min(hubAlong, aA.getX(i));
  hubTop = Math.max(hubTop, aA.getX(i));
}
assert.ok(Math.abs(welcome.w - (hubAlong + 0.02)) < 1e-6, `${view} along cutoff ${welcome.w} vs hub ${hubAlong}`);
assert.ok(hubTop < welcome.w, `${view} hub convergence reaches past the cutoff`);
assert.equal(welcome.z, 3.2);

// Run each shader's own far expression over its own vertices.
const smoothstep = (a, b, x) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
function farOf(material) {
  const body = material.vertexShader.match(/far = (step\(uHivemindWelcome[\s\S]*?);\n/)[1]
    .replace('distance(placed.xz, uHivemindWelcome.xy)', 'dist')
    .replaceAll('uHivemindWelcome.', 'w.');
  return new Function('w', 'along', 'dist', 'step', 'smoothstep', `return ${body};`);
}
function check(label, geometry, material, alongOf, routeOf) {
  const far = farOf(material), at = geometry.attributes.position;
  let near = 0, distant = 0;
  for (let i = 0; i < at.count; i++) {
    if (routeOf(i) !== 1) continue;
    const along = alongOf(i), dist = Math.hypot(at.getX(i) - welcome.x, at.getZ(i) - welcome.y);
    const f = far(welcome, along, dist, (edge, x) => (x < edge ? 0 : 1), smoothstep);
    if (along < welcome.w || dist <= 1.2) {
      assert.equal(f, 0, `${view} ${label} near-hub vertex ${i} left its own front`);
      if (dist <= 1.2) near++;
    } else if (dist >= welcome.z) {
      assert.equal(f, 1, `${view} ${label} distant vertex ${i} still flashes with the hub`);
      distant++;
    }
  }
  assert.ok(near > 0 && distant > 0, `${view} ${label} near ${near} distant ${distant}`);
  return distant;
}
const distant = check('strand', strands.geometry, strands.material, i => aA.getX(i), i => aB.getW(i));
const { aP, aR } = points.geometry.attributes;
check('point', points.geometry, points.material, i => aP.getX(i), i => aR.getX(i));

// Far vertices take the three-beat average, lose the head, and ignore hover.
for (const { material } of meshes) {
  assert.match(material.vertexShader, /litMask = mix\(litMask, \(uLit\.x \+ uLit\.y \+ uLit\.z\) \/ 3\.0, far\);/);
}
const source = strands.material.vertexShader;
assert.match(source, /tip \*= 1\.0 - far;/);
assert.ok(source.indexOf('routeAmp = mix(routeAmp, uHairAmp, far);') > source.indexOf('routeAmp = uRouteAmp.z'),
  'hover lift is removed after it is chosen');
console.log(`PASS Hivemind welcome (${view}): disc on marker, ${distant} distant strand vertices follow the whole arrival.`);
