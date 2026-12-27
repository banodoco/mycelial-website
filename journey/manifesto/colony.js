import * as THREE from 'three';
import { innerSize } from '../../visible-viewport.js';
import { connectedLineIndex } from './connected-lines.js';
import { COLONY_RETIREMENT_GLSL, COLONY_SEAT_RETIREMENT_GLSL, COLONY_SEAT_ARRIVAL_GLSL } from './retirement.js';
import { BODY_DISSOLVE_GLSL } from '../lib/body-dissolve.js';
import { aerialPlacements, aerialRevealJob, isAerialSeat, isMobileManifesto, manifestoPose, CAMERA_SECONDS } from './pose.js';
import { groundY, makeRng } from '../chapters/final/world.js';

// Prepared once with Final. Every instance shares the hero's actual buffers;
// only placement, uniform scale, yaw and light vary. No rim-only LOD species.
//
// THE AERIAL VIEW DRAWS A STRIDED SUBSET OF THOSE BUFFERS (2026-10-03 —
// Hannah: the Manifesto "feels laggy"). Measured at 1440x900: every one of
// the 560 bodies drew the hero's FULL strand set — 83.7M vertices a frame —
// and the flight ran at 11-14 fps (8.5 settled) against ~40 at the hero
// rest on the same machine; with the colony hidden it ran at the rest rate.
// From the aerial camera a body is 30-80 px tall, so most of those strands
// land on the same pixels. Each layer therefore draws through its own index
// that keeps every Nth strand / spark / body triangle — still the hero's
// own vertices, colours and shaders, just fewer of them. LOD_STRIDE is the
// knob; 1 restores the full set.
//   Measured per layer type (settled aerial pose, strides swept one at a
//   time): the additive STRAND layers are the whole cost — lines 1 -> 8 took
//   it from 10 to 16 fps, while meshes 1 -> 8 changed nothing. So the opaque
//   bodies keep every triangle (their occlusion stays exact) and only the
//   light-carrying layers thin out.
//   A body's glow is the SUM of its strands, so thinning alone dims the
//   colony: each kept strand / spark carries `stride` times the light
//   (uColonyGain), which keeps the colony's light per pixel where it was.
const LOD_STRIDE = { lines: 8, points: 3, mesh: 1 };

/* TWO TIERS BY SCREEN SIZE (2026-10-04 — Hannah: "lets try" level of detail,
   after measuring the settled aerial view at ~20M triangles, 2M segments and
   0.5M points a frame — about 30 ms of GPU work, the bulk of the Manifesto's
   frame). The bodies never move, and the flight's camera path is known
   (pose.js manifestoPose), so prepare() works out how tall each body ever
   gets on screen and splits them:
     NEAR — any body that reaches NEAR_PX on screen at any moment of the
            climb or the descent keeps the set above, exactly as before;
     FAR  — every other body draws the same layers, thinned again: strands
            by FAR_THIN more (light compensated the same way, so a pixel's
            glow holds), and the opaque shells through a CLUSTERED
            index. Its grid is sized against the tallest far body. Both
            tiers keep the same index throughout the flight so a cap
            cannot pop between silhouettes as the camera moves.
   The sparks are NOT thinned further: a quarter of them at four times the
   light read as a coarse speckle on the far caps in the side-by-side
   comparison, where thinner strands did not. Same buffers, same
   materials' shaders (no new programs), only new indices. */
const NEAR_PX = 70;
const FAR_THIN = 1;
// At 1440 × 900 this drops the settled colony from 6.95M triangles at
// 1.25 px to 3.77M. Keep the finer cap edges of 2 px over a 3 px grid.
const FAR_CELL_PX = 2;
const BODY_HEIGHT = 3.6;         // a body's height in hero units (stem foot to cap top)

/** An index over a triangle mesh with its vertices welded on a `cell` grid:
 *  every triangle is re-pointed at the FIRST vertex of each corner's cell,
 *  collapsed triangles and duplicates are dropped. No vertex is created or
 *  moved — the index only chooses which existing vertices to draw — so the
 *  shared attributes still serve both tiers. */
function clusteredIndex(source, cell) {
  const position = source.attributes.position;
  const base = source.index ? source.index.array : null;
  const count = base ? base.length : position.count;
  const rep = new Int32Array(position.count).fill(-1);
  const cells = new Map();
  const at = (i) => {
    if (rep[i] < 0) {
      // As in connectedLineIndex, pack three signed coordinates exactly.
      // Avoid allocating a string per vertex on the first flight.
      const x = Math.floor(position.getX(i) / cell), y = Math.floor(position.getY(i) / cell), z = Math.floor(position.getZ(i) / cell);
      const k = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 32768
        ? (x * 65536 + y) * 65536 + z : `${x},${y},${z}`;
      let r = cells.get(k);
      if (r === undefined) { r = i; cells.set(k, r); }
      rep[i] = r;
    }
    return rep[i];
  };
  // Reserve 0xffff for WebGL's fixed primitive restart index.
  const out = position.count <= 65535 ? new Uint16Array(count) : new Uint32Array(count);
  const seen = new Set();
  let o = 0;
  for (let t = 0; t + 2 < count; t += 3) {
    const a = at(base ? base[t] : t), b = at(base ? base[t + 1] : t + 1), c = at(base ? base[t + 2] : t + 2);
    if (a === b || b === c || a === c) continue;
    // Deduplicate without allocating and sorting an array per triangle.
    // The packed key is exact up to 2^17 vertices per layer.
    const lo = Math.min(a, b, c), hi = Math.max(a, b, c), mid = a + b + c - lo - hi;
    const sorted = position.count <= 131072
      ? (lo * position.count + mid) * position.count + hi : `${lo},${mid},${hi}`;
    if (seen.has(sorted)) continue;
    seen.add(sorted);
    out[o++] = a; out[o++] = b; out[o++] = c;
  }
  return new THREE.BufferAttribute(out.slice(0, o), 1);
}

/** An index over `source` that keeps every `stride`th primitive (`unit`
 *  indices each: 2 for segments, 1 for points, 3 for triangles). */
function stridedIndex(source, unit, stride) {
  const base = source.index ? source.index.array : null;
  const count = base ? base.length : source.attributes.position.count;
  const prims = Math.floor(count / unit);
  const kept = Math.ceil(prims / stride);
  const out = new Uint32Array(kept * unit);
  let o = 0;
  for (let p = 0; p < prims; p += stride) {
    for (let k = 0; k < unit; k++) {
      const v = p * unit + k;
      out[o++] = base ? base[v] : v;
    }
  }
  return new THREE.BufferAttribute(out.subarray(0, o), 1);
}

/** The registry slot the branch reads (manifesto/branch.js prewarm). */
export const AERIAL_COLONY = Symbol.for('mycelial.manifesto.aerialColony');

export function createAerialColony(sceneApi, seats, time) {
  const job = buildAerialColony(sceneApi, seats, time);
  let step;
  do { step = job.next(); } while (!step.done);
  return step.value;
}

export function* buildAerialColony(sceneApi, seats, time = { value: 0 }) {
  const random = makeRng(0x41e21a);
  const bodies = aerialPlacements(seats, random, groundY);
  yield;
  const group = new THREE.Group();
  group.name = 'manifesto-aerial-colony';
  group.visible = false;
  const gate = { value: 0 }, retiring = { value: 0 }, retirementStart = { value: 1 };
  const clock = { value: 0 }, portrait = { value: 0 };
  // the ring's own seats: 1 while aloft, easing to 0 through a Return while
  // Final's original ring comes back underneath them (see setSeatLight)
  const seatLight = { value: 1 }, seatRetiring = { value: 0 }, seatRetirementStart = { value: 1 };
  const seatGain = { value: 1 }, seatStagger = { value: 0 };
  // Per-body arrival windows in BODY order (the links read them that way);
  // the instanced attributes below are written in ARRIVAL order instead.
  let plan = null, purpose = null, culledSchedule = false;
  const fogNear = { value: 30 }, fogFar = { value: 150 };
  const poseBase = new Float32Array(bodies.flatMap(b => [b.x, b.gy, b.z, b.s]));
  const toneBase = new Float32Array(bodies.flatMap(b => [b.yaw, b.tone]));
  // Each tier owns its instance attributes; prepare() fills them.
  const tierOf = (name, thin) => ({
    name, thin, layers: [], starts: new Float32Array(0), drawn: -1,
    bodyIds: new Int32Array(0), activeIds: new Int32Array(bodies.length).fill(-1),
    poses: new THREE.InstancedBufferAttribute(poseBase.slice(), 4),
    tones: new THREE.InstancedBufferAttribute(toneBase.slice(), 2),
    arrivals: new THREE.InstancedBufferAttribute(new Float32Array(bodies.length * 2), 2),
  });
  const tiers = [tierOf('near', 1), tierOf('far', FAR_THIN)];
  const specimenBounds = new THREE.Sphere(new THREE.Vector3(), -1);
  const layerBounds = new THREE.Sphere();
  const viewFrustum = new THREE.Frustum(), viewMatrix = new THREE.Matrix4();
  const viewProjection = new THREE.Matrix4(), worldBody = new THREE.Sphere();
  let cullView = false;
  let purposeMode = false;
  // Convert the target grid spacing at the near/far cutoff to hero units.
  const farCell = BODY_HEIGHT * FAR_CELL_PX / NEAR_PX;
  // ONLY ARRIVED BODIES ARE DRAWN. A body before its window is already dark
  // (colonyArrival() = 0 discards every fragment) but still paid its full
  // vertex cost. prepare() sorts the instances by arrival start, so the
  // bodies that can be lit form a prefix. set() then submits only the
  // conservative in-view subset of that prefix, on phones and desktop.
  const header = `${COLONY_RETIREMENT_GLSL}
${COLONY_SEAT_RETIREMENT_GLSL}
${COLONY_SEAT_ARRIVAL_GLSL}

    attribute vec4 aColonyPose;
    attribute vec2 aColonyTone;
    attribute vec2 aColonyReveal;
    uniform float uColonySeconds;
    uniform float uColonyPortrait;
    uniform mat4 uColonyFrame;
    uniform float uColonyGate;
    uniform float uColonyGain;
    uniform float uColonySeatLight;
    uniform float uColonySeatGain;
    uniform float uColonySeatStagger;
    varying float vColonyLight;
    varying float vColonyFade;
    float colonyArrival() {
      return aColonyReveal.x < 0.
        ? mix(1., colonySeatArrival(uColonySeatLight, aColonyPose.xz), uColonySeatStagger)
        : smoothstep(aColonyReveal.x, aColonyReveal.x + aColonyReveal.y, uColonySeconds);
    }
    mat4 colonyMatrix() {
      float c = cos(aColonyTone.x), s = sin(aColonyTone.x), k = aColonyPose.w * mix(0.88, 1., colonyArrival());
      return mat4(vec4(c*k,0.,-s*k,0.),vec4(0.,k,0.,0.),vec4(s*k,0.,c*k,0.),vec4(aColonyPose.xyz,1.)) * uColonyFrame;
    }
  `;
  const connectedCaps = new WeakMap();
  function addTierLayer(source, frame, tier) {
    const src = source.material;
    if (!src || !(src.isMeshBasicMaterial || src.uniforms?.uProg || src.userData?.uWin)) return;
    if (!source.geometry.boundingSphere) source.geometry.computeBoundingSphere();
    specimenBounds.union(layerBounds.copy(source.geometry.boundingSphere).applyMatrix4(frame));
    const geometry = new THREE.InstancedBufferGeometry();
    // Attribute references are shared, never copied per body; only the
    // (strided) index is this layer's own — see LOD_STRIDE.
    for (const [key, attribute] of Object.entries(source.geometry.attributes)) geometry.setAttribute(key, attribute);
    const [unit, stride] = source.isLineSegments ? [2, LOD_STRIDE.lines * tier.thin]
      : source.isPoints ? [1, LOD_STRIDE.points] : [3, LOD_STRIDE.mesh];
    // Only the cap surface has two independent neighbouring directions.
    // Its graph must remain connected; striding its short edges made a
    // field of dotted caps during the desktop ascent.
    const tang = source.geometry.attributes.tang?.array;
    const tang2 = source.geometry.attributes.tang2?.array;
    const connectedCap = unit === 2 && tang && tang2 && tang.some((v, i) => v !== tang2[i]);
    let capIndex = null;
    if (connectedCap) {
      let indices = connectedCaps.get(source.geometry);
      if (!indices) connectedCaps.set(source.geometry, indices = new Map());
      if (!indices.has(stride)) indices.set(stride, connectedLineIndex(source.geometry, stride));
      capIndex = indices.get(stride);
    }
    if (capIndex) geometry.setIndex(capIndex.index);
    else if (unit === 3 && tier.name === 'far') {
      // the frame's scale carries hero units into this geometry's own
      geometry.setIndex(clusteredIndex(source.geometry, farCell / Math.max(1e-6, frame.getMaxScaleOnAxis())));
    } else {
      geometry.setIndex(stride > 1 ? stridedIndex(source.geometry, unit, stride) : source.geometry.index);
    }
    geometry.setAttribute('aColonyPose', tier.poses); geometry.setAttribute('aColonyTone', tier.tones);
    geometry.setAttribute('aColonyReveal', tier.arrivals);
    geometry.instanceCount = 0;   // set() draws each tier's arrived prefix
    const material = src.clone();
    /* intro.js's shellsRestore() state, PINNED, not inherited (as Final's
       cloneShellMat does). The colony is cloned at boot, while the hero's
       stem shell may still carry the growth's clip plane — and clone()
       shares the Plane itself, so every colony stem was sliced at whatever
       height the growth last left it (measured: 0.02, i.e. nearly the whole
       stem gone). Worse, clipping is applied only inside a real draw, so the
       boot warm-up compiled the UNclipped program and the clipped one linked
       on the first Manifesto frame: a shader compile mid-flight (2026-10-04,
       Hannah: "random lag when I move ... from Purpose into Manifesto"). */
    if (src.isMeshBasicMaterial) { material.opacity = 1; material.transparent = false; material.clippingPlanes = null; }
    // light compensation for the thinning (1 for the unthinned opaque bodies)
    const own = { uniforms: { uColonyFrame: { value: frame }, uColonyGate: gate, uColonyRetiring: retiring, uColonyRetirementStart: retirementStart, uColonySeconds: clock, uColonyPortrait: portrait,
      uColonyGain: { value: capIndex ? capIndex.gain : stride }, uColonySeatLight: seatLight, uColonySeatGain: seatGain,
      uColonySeatStagger: seatStagger, uColonySeatRetiring: seatRetiring, uColonySeatRetirementStart: seatRetirementStart } };
    function vertex(shader) {
      return (src.isMeshBasicMaterial ? 'varying vec3 vBodyDissolvePosition;\n' : '') + header + shader
        .replace(/\bmodelViewMatrix\b/g, '(modelViewMatrix * colonyMatrix())')
        .replace(/\bmodelMatrix\b/g, '(modelMatrix * colonyMatrix())')
        .replace('#include <project_vertex>', 'vec4 mvPosition = modelViewMatrix * colonyMatrix() * vec4(transformed,1.); gl_Position = projectionMatrix * mvPosition;')
        .replace('void main() {', `void main() {
          ${src.isMeshBasicMaterial ? 'vBodyDissolvePosition = (uColonyFrame * vec4(position, 1.0)).xyz + vec3(aColonyTone.x * 13.0);' : ''}
          vec4 centre = projectionMatrix * modelViewMatrix * vec4(aColonyPose.xyz,1.);
          vec2 screen = centre.xy / max(0.001, centre.w);
          float quiet = mix(smoothstep(-0.20,0.15,screen.x), smoothstep(0.05,0.4,screen.y), uColonyPortrait);
          // Existing Purpose seats crossfade separately from new arrivals.
          float seatBase = mix(uColonySeatLight, colonySeatArrival(uColonySeatLight, aColonyPose.xz), uColonySeatStagger);
          float seatRetire = uColonySeatLight > 0.000001
            ? colonySeatPresence(uColonySeatLight, aColonyPose.xz) / uColonySeatLight : 0.0;
          vColonyFade = aColonyReveal.x < 0. ? seatBase * seatRetire : colonyPresence(uColonyGate, aColonyPose.xz) * colonyArrival();
          float light = aColonyReveal.x < 0. ? vColonyFade * uColonySeatGain : vColonyFade;
          vColonyLight = uColonyGain * aColonyTone.y * light * mix(0.60,1.,quiet);`)
        .replace('float sz = psize', 'float sz = aColonyPose.w * psize')
        .replace('vFade = mix(1.0, 1.0 - exp(-gap), uFadeOn);', 'vFade = mix(1.0, max(0.20, 1.0 - exp(-gap)), uFadeOn);');
    }
    // Use the same stable body-space breakup as Purpose. Screen-coordinate
    // noise slid over the bodies during camera movement; this pattern stays
    // attached and reverses exactly on the existing arrival/return clock.
    const dissolve = src.isMeshBasicMaterial ? ' dissolveBody(vColonyFade);' : '';
    function fragment(shader) {
      return (src.isMeshBasicMaterial ? BODY_DISSOLVE_GLSL : '') + 'varying float vColonyLight;\nvarying float vColonyFade;\n' + shader.replace(/void main\(\)\s*\{/, `void main() { if(vColonyLight < 0.001) discard;${dissolve}`)
        .replace(/gl_FragColor = vec4\(vColor/g, 'gl_FragColor = vec4(vColor * vColonyLight')
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb *= vColonyLight;');
    }
    if (material.isShaderMaterial) {
      for (const key of Object.keys(src.uniforms)) material.uniforms[key] = src.uniforms[key];
      Object.assign(material.uniforms, own.uniforms, { uProg: { value: 2 }, fogNear, fogFar });
      material.vertexShader = vertex(src.vertexShader);
      material.fragmentShader = fragment(src.fragmentShader);
    } else {
      material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, own.uniforms);
        shader.vertexShader = vertex(shader.vertexShader);
        shader.fragmentShader = fragment(shader.fragmentShader);
      };
      material.customProgramCacheKey = () => 'manifesto-colony-body-dissolve-v3';
    }
    const object = source.isPoints ? new THREE.Points(geometry, material)
      : source.isMesh ? new THREE.Mesh(geometry, material) : new THREE.LineSegments(geometry, material);
    object.frustumCulled = false;
    tier.layers.push(object);
    group.add(object);
  }
  function* walk(root, parent) {
    root.updateMatrix();
    const frame = parent.clone().multiply(root.matrix);
    if (root.geometry) {
      for (const tier of tiers) {
        addTierLayer(root, frame, tier);
        yield;
      }
    } else for (const child of root.children) {
      if (child.geometry || child === sceneApi.groups.mushroom) yield* walk(child, frame);
    }
  }
  yield* walk(sceneApi.groups.stem, new THREE.Matrix4());
  yield* walk(sceneApi.groups.mushroom.parent, new THREE.Matrix4());
  // Bound every actual shell, strand and spark layer together. A generous
  // margin also covers animated tissue; crossing a screen edge never clips
  // a cap merely because its foot is already outside the frame.
  const bodyBounds = bodies.map(b => {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), p = specimenBounds.center;
    return new THREE.Sphere(new THREE.Vector3(
      b.x + b.s*(c*p.x+s*p.z), b.gy+b.s*p.y, b.z+b.s*(-s*p.x+c*p.z)),
    specimenBounds.radius*b.s*1.15 + .5);
  });

  function writeBody(tier, src, dst) {
    tier.arrivals.array[dst*2] = plan[src*2]; tier.arrivals.array[dst*2+1] = plan[src*2+1];
    for (let k = 0; k < 4; k++) tier.poses.array[dst*4+k] = poseBase[src*4+k];
    tier.tones.array[dst*2] = toneBase[src*2]; tier.tones.array[dst*2+1] = toneBase[src*2+1];
  }

  // The field and its conservative bounds are static. Only the two matrices,
  // arrival clock and gates below can change which instances/ranges we draw
  // for a given schedule. Camera changes at the same time (including resize
  // and a turn on the spot) must still invalidate the previous cull.
  const lastView = new THREE.Matrix4(), lastWorld = new THREE.Matrix4();
  let lastSeconds = null, lastGateOpen = false, lastBatches = false;
  function updateViewFrustum(seconds, batches) {
    const camera = sceneApi.camera;
    camera.updateMatrixWorld();
    group.updateWorldMatrix(true, false);
    // Twelve percent beyond the visible image is kept as an edge guard.
    viewProjection.copy(camera.projectionMatrix);
    viewProjection.elements[0] /= 1.12;
    viewProjection.elements[5] /= 1.12;
    viewMatrix.multiplyMatrices(viewProjection, camera.matrixWorldInverse);
    const gateOpen = gate.value > .001;
    if (seconds === lastSeconds && gateOpen === lastGateOpen && batches === lastBatches
      && viewMatrix.equals(lastView) && group.matrixWorld.equals(lastWorld)) return false;
    lastView.copy(viewMatrix);
    lastWorld.copy(group.matrixWorld);
    lastSeconds = seconds; lastGateOpen = gateOpen; lastBatches = batches;
    viewFrustum.setFromProjectionMatrix(viewMatrix);
    return true;
  }

  // A whole-attribute rewrite (prepare) must not inherit a partial range a
  // cull queued and the renderer has not yet consumed.
  function uploadWhole(attribute) {
    attribute.clearUpdateRanges();
    attribute.needsUpdate = true;
  }
  function drawBodies(tier, count) {
    if (tier.drawn === count) return;
    tier.drawn = count;
    for (const layer of tier.layers) {
      layer.geometry.instanceCount = count;
      // Three sets up every program and its uniforms even for zero instances.
      // The explicit GPU warm draw temporarily shows all layers.
      layer.visible = count > 0;
    }
  }
  function cullBodies(seconds) {
    for (const tier of tiers) {
      let count = 0, firstChanged = -1;
      for (let i = 0; i < tier.bodyIds.length && tier.starts[i] <= seconds; i++) {
        const src = tier.bodyIds[i];
        // New tissue cannot contribute before its global arrival gate.
        // Spores retain their independent, full-trajectory bounds.
        if (plan[src*2] >= 0 && gate.value <= .001) continue;
        worldBody.copy(bodyBounds[src]).applyMatrix4(group.matrixWorld);
        if (!viewFrustum.intersectsSphere(worldBody)) continue;
        if (tier.activeIds[count] !== src) {
          tier.activeIds[count] = src;
          writeBody(tier, src, count);
          if (firstChanged < 0) firstChanged = count;
        }
        count++;
      }
      if (firstChanged >= 0) {
        // Upload only the slots from the first change on (a body entering
        // the frame shifts the compacted tail; the head is unchanged).
        for (const attribute of [tier.arrivals, tier.poses, tier.tones]) {
          attribute.addUpdateRange(firstChanged * attribute.itemSize, (count - firstChanged) * attribute.itemSize);
          attribute.needsUpdate = true;
        }
      }
      drawBodies(tier, count);
    }
  }

  // Ground strands and complete spore trajectories have their own bounds:
  // a cap outside the frame can still send a visible runner or airborne spore
  // into it. Keep source attributes immutable; the draw index is written ONCE
  // per prepared flight, batches in arrival order (2026-11 — the stutter
  // toward the top: re-compacting it whenever the in-view set changed
  // re-uploaded the whole ground index mid-flight). A frame draws the one
  // contiguous run of that order that spans its arrived, in-view batches.
  function indexedBatches(geometry, batches) {
    const count = geometry.attributes.position.count;
    const index = new THREE.BufferAttribute(new Uint32Array(count), 1);
    for (let i = 0; i < count; i++) index.array[i] = i;
    geometry.setIndex(index);
    return { geometry, batches, index, order: Int32Array.from(batches, (_, i) => i),
      ends: new Uint32Array(batches.length), arrived: 0 };
  }
  /** The batch order for one flight, from its prepared starts. */
  function orderBatches(state, starts, intoIndex) {
    const order = Int32Array.from(state.batches, (_, i) => i).sort((a, b) => starts[a] - starts[b]);
    const ends = new Uint32Array(order.length);
    let o = 0;
    for (let k = 0; k < order.length; k++) {
      const batch = state.batches[order[k]];
      for (let j = 0; j < batch.count; j++) intoIndex[o++] = batch.first + j;
      ends[k] = o;
    }
    return { order, ends };
  }
  function batchInView(state, k) {
    worldBody.copy(state.batches[state.order[k]].bounds).applyMatrix4(group.matrixWorld);
    return viewFrustum.intersectsSphere(worldBody);
  }
  function cullBatches(state, seconds, enabled) {
    if (!enabled) {
      state.geometry.setDrawRange(0, 0);
      state.object.visible = false;
      return;
    }
    // arrivals only ever advance through the flight; a Return replays it
    let arrived = state.arrived;
    while (arrived > 0 && seconds <= state.starts[state.order[arrived - 1]]) arrived--;
    while (arrived < state.order.length && seconds > state.starts[state.order[arrived]]) arrived++;
    state.arrived = arrived;
    // The draw is contiguous. Once both ends have been found, nothing in
    // the interior can change either endpoint.
    let first = 0, last = arrived - 1;
    while (first <= last && !batchInView(state, first)) first++;
    while (last > first && !batchInView(state, last)) last--;
    const start = first > 0 && first <= last ? state.ends[first - 1] : 0;
    const count = first > last ? 0 : state.ends[last] - start;
    state.geometry.setDrawRange(start, count);
    state.object.visible = count > 0;
  }

  /* THE GROUND MAT GROWS BY PATCH, AND LIGHTS AS IT GROWS (2026-10-04 —
     Hannah: "when the ground network appears, it should just light up
     temporarily"; "more like a general feeling of different ground networks
     happening from orbit"). It used to join every body to its two nearest
     predecessors at 2.5% light — one even lattice nobody could see. Now
     each patch is its own web (every body joins its nearest elder in the
     patch), each patch's first body sends a runner to the nearest earlier
     node (another patch, a loner, the epilogue's seats or the hero), and
     some patches send a second. Every strand is drawn FROM the end that
     arrived first TO the one that arrives later: its tip travels across the
     ground, hot, and leaves a glow that settles to the mat's resting light
     — so a new body is reached by a running light that then dims. */
  // Choose the seeded strands first. Their lengths and endpoints are fixed
  // per strand, so they need not be recomputed at each of its 40 vertices.
  const strands = [];
  const bodyIndex = new Map(bodies.map((body,i) => [body,i]));
  const nodes = [{ x: 0, z: 0 }, ...seats, ...bodies.filter(b => b.tier === undefined).toSorted((a,b) => Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z))];
  const firstNew = seats.length + 1;
  const seenPatch = new Set();
  function strand(a, b, count, bendScale) {
    const length = Math.hypot(b.x-a.x, b.z-a.z);
    // a strand meanders in proportion to the ground it crosses
    const bendK = Math.max(0.12, length / 6) * 0.55 * bendScale;
    for (let k = 0; k < count; k++) {
      const phase = random() * Math.PI * 2, bend = (0.35 + random() * 0.7) * bendK;
      strands.push({ a, b, phase, bend, length });
    }
  }
  for (let i = firstNew; i < nodes.length; i++) {
    if (i % 8 === 0) yield;
    const b = nodes[i];
    let near = null, dNear = Infinity, n0 = null, n1 = null, d0 = Infinity, d1 = Infinity;
    for (let j = 0; j < i; j++) {
      const q = nodes[j], dx = q.x-b.x, dz = q.z-b.z;
      const sibling = b.patch >= 0 && q.patch === b.patch;
      // An axis distance alone can rule out a runner. Keep the original
      // hypot and strict comparisons for all possible winners and ties.
      if (!sibling && (Math.abs(dx) > d1 || Math.abs(dz) > d1)) continue;
      const d = Math.hypot(dx, dz);
      if (d <= 0.1) continue;
      if (sibling && d < dNear) { near = q; dNear = d; }
      if (d < d0) { n1 = n0; d1 = d0; n0 = q; d0 = d; }
      else if (d < d1) { n1 = q; d1 = d; }
    }
    if (near) strand(near, b, 2, 0.6);
    if (!near || !seenPatch.has(b.patch)) {
      // the patch's (or loner's) runner back into the wider mat
      // (only to ground it could plausibly have grown across: a runner
      // longer than that read from orbit as a straight wire over the dark)
      if (n0 && d0 < 18) strand(n0, b, 3, 1);
      if (n1 && d1 < 14 && b.patch >= 0 && random() < 0.45) strand(n1, b, 2, 1);
    }
    if (b.patch >= 0) seenPatch.add(b.patch);
  }
  // Write into the final buffers directly. Sample each bend once, including
  // its unrounded bound, and reuse each interior point for both segments.
  const STEPS = 20, strandVertices = STEPS * 2, vertexCount = strands.length * strandVertices;
  const points = new Float32Array(vertexCount * 3), colors = new Float32Array(vertexCount * 3);
  const paths = new Float32Array(vertexCount * 2), feet = new Float32Array(vertexCount * 4);
  const batchBox = new THREE.Box3(), batchPoint = new THREE.Vector3();
  const groundBatches = [];
  for (let i = 0; i < strands.length; i++) {
    if ((i & 31) === 0) yield;
    const { a, b, phase, bend, length } = strands[i];
    const first = i * strandVertices;
    const ia = bodyIndex.get(a) ?? -1, ib = bodyIndex.get(b) ?? -1;
    // A negative owner is the origin, even for links to existing seats.
    const ax = bodies[ia]?.x ?? 0, az = bodies[ia]?.z ?? 0;
    const bx = bodies[ib]?.x ?? 0, bz = bodies[ib]?.z ?? 0;
    batchBox.makeEmpty();
    let v = first;
    for (let j = 0; j <= STEPS; j++) {
      const t = j / STEPS, wave = Math.sin(t*Math.PI) * Math.sin(t*7+phase) * bend;
      const x = a.x + (b.x-a.x)*t + wave, z = a.z+(b.z-a.z)*t + wave*0.7;
      const y = groundY(x,z)+0.035;
      batchBox.expandByPoint(batchPoint.set(x, y, z));
      const copies = j === 0 || j === STEPS ? 1 : 2;
      for (let k = 0; k < copies; k++, v++) {
        points[v*3] = x; points[v*3+1] = y; points[v*3+2] = z;
        colors[v*3] = .32; colors[v*3+1] = .22; colors[v*3+2] = .10;
        paths[v*2] = t; paths[v*2+1] = length;
        feet[v*4] = ax; feet[v*4+1] = az; feet[v*4+2] = bx; feet[v*4+3] = bz;
      }
    }
    const bounds = batchBox.getBoundingSphere(new THREE.Sphere());
    bounds.radius += .5;
    groundBatches.push({ first, count: strandVertices, bounds, ia, ib, length });
  }
  const ground = new THREE.BufferGeometry();
  const links = new THREE.BufferAttribute(new Float32Array(vertexCount * 4), 4);
  ground.setAttribute('position', new THREE.BufferAttribute(points, 3));
  ground.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  ground.setAttribute('aColonyLink', links);
  ground.setAttribute('aColonyOwners', new THREE.BufferAttribute(feet, 4));
  ground.setAttribute('aColonyPath', new THREE.BufferAttribute(paths, 2));
  const groundDraw = indexedBatches(ground, groundBatches);
  yield;
  const groundMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
  groundMat.onBeforeCompile = shader => {
    shader.uniforms.uColonySeconds = clock;
    shader.uniforms.uColonyRetiring = retiring;
    shader.uniforms.uColonyRetirementStart = retirementStart;
    shader.uniforms.uColonyGate = gate;
    shader.vertexShader = `${COLONY_RETIREMENT_GLSL}
 attribute vec4 aColonyOwners; uniform float uColonyGate; attribute vec4 aColonyLink; attribute vec2 aColonyPath; uniform float uColonySeconds; varying float vColonyLink;
      float linkStart(vec2 window) { return window.x < 0. ? -1e3 : window.x; }
` + shader.vertexShader
      .replace('void main() {', `void main() {
        float sa = linkStart(aColonyLink.xy), sb = linkStart(aColonyLink.zw);
        // distance along the strand from the end that was there first
        float along = sb >= sa ? aColonyPath.x : 1. - aColonyPath.x;
        float travel = 0.9 + aColonyPath.y * 0.07;
        // depart from the earlier body once it exists, timed so the tip reaches
        // the later body right as it rises
        float depart = max(min(sa, sb), max(sa, sb) - travel);
        float span = max(0.25, max(sa, sb) - depart);
        float passed = uColonySeconds - depart - along * span;
        float grown = smoothstep(0., 0.2, passed);
        float flash = passed > 0. ? exp(-passed / 1.3) : 0.;
        vColonyLink = grown * (1. + 4. * flash) * min(colonyPresence(uColonyGate, aColonyOwners.xy), colonyPresence(uColonyGate, aColonyOwners.zw));`);
    shader.fragmentShader = 'varying float vColonyLink;\n' + shader.fragmentShader
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb *= vColonyLink;');
  };
  groundMat.customProgramCacheKey = () => 'manifesto-links-v2';
  groundDraw.object = new THREE.LineSegments(ground, groundMat);
  group.add(groundDraw.object);

  /* THE PATCHES THAT ARE SHEDDING (2026-10-04 — Hannah: "some of the random
     ones should be giving off spores as well... the spores flying through
     the sky being a part of it"; then "is that realistic now? In terms of
     how they actually spread?"). Shed the way a gilled mushroom sheds:
       - most spores DROP from under the cap at their terminal speed (a
         straight, steady fall), carried a little downwind as they go, and
         SETTLE — the faint glowing print round the foot of a shedding body;
       - a minority are caught in the cap's own small updraft, lift a
         little, and are taken by the wind across the colony, slowly rising.
     Neighbours shed together (a patch is wet or dry as one). Every spore
     belongs to its body: gated on that body's arrival window and on the
     colony's gate, it can neither precede its mushroom nor outlive it.
     Sprites keep one pixel band at any depth, so no plume is thicker for
     being nearer the camera. */
  const SPORE_FALL = 40, SPORE_LOFT = 14;
  const shedders = [];
  bodies.forEach((b, i) => { if (b.emits) shedders.push(i); });
  const sporeCount = shedders.length * (SPORE_FALL + SPORE_LOFT);
  const sporePos = new Float32Array(sporeCount * 3), sporeData = new Float32Array(sporeCount * 4);
  const sporeBody = new Float32Array(sporeCount * 2);
  const sporeGate = new THREE.BufferAttribute(new Float32Array(sporeCount * 2), 2);
  let si = 0;
  for (const i of shedders) {
    const b = bodies[i];
    for (let k = 0; k < SPORE_FALL + SPORE_LOFT; k++, si++) {
      // the body's foot; the shader finds the gills from its scale
      sporePos[si*3] = b.x; sporePos[si*3+1] = b.gy; sporePos[si*3+2] = b.z;
      const loft = k >= SPORE_FALL;
      sporeData[si*4] = random() * 1000;                                   // seed
      sporeData[si*4+1] = loft ? 70 + random() * 50 : 22 + random() * 14; // period
      sporeData[si*4+2] = random();                                        // phase
      sporeData[si*4+3] = loft ? 1 : 0;                                    // cohort
      sporeBody[si*2] = b.s; sporeBody[si*2+1] = b.yaw;
    }
  }
  const sporeGeo = new THREE.BufferGeometry();
  sporeGeo.setAttribute('position', new THREE.BufferAttribute(sporePos, 3));
  sporeGeo.setAttribute('aSpore', new THREE.BufferAttribute(sporeData, 4));
  sporeGeo.setAttribute('aSporeBody', new THREE.BufferAttribute(sporeBody, 2));
  sporeGeo.setAttribute('aSporeGate', sporeGate);
  const sporeBatches = shedders.map((owner, i) => {
    const b = bodies[owner], radius = 2.35 * b.s;
    // Full shader envelope, including updraft, 26-unit wind carry, lateral
    // oscillation and settled spores. Never use the owner's cap bound here.
    batchBox.min.set(b.x-radius-1.5, b.gy-.1, b.z-radius-1.5);
    batchBox.max.set(b.x+26+radius+1.5, b.gy+6.12*b.s+3.8, b.z+4.5+radius+1.5);
    return { first: i*(SPORE_FALL+SPORE_LOFT), count: SPORE_FALL+SPORE_LOFT,
      bounds: batchBox.getBoundingSphere(new THREE.Sphere()), owner };
  });
  const sporeDraw = indexedBatches(sporeGeo, sporeBatches);
  const sporeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uColonySeconds: clock, uColonyGate: gate, uColonyRetiring: retiring, uColonyRetirementStart: retirementStart, fogNear, fogFar },
    vertexShader: /* glsl */ `${COLONY_RETIREMENT_GLSL}
      attribute vec4 aSpore;       // seed, period, phase, cohort (0 drop, 1 lofted)
      attribute vec2 aSporeBody;   // the owner's scale, yaw
      attribute vec2 aSporeGate;   // the owner's arrival window
      uniform float uTime, uColonySeconds, uColonyGate, fogNear, fogFar;
      varying float vAlpha;
      varying vec3 vColor;
      float hash(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        // in once the body is up; gone before it goes
        float owner = smoothstep(aSporeGate.x + 0.6 * aSporeGate.y, aSporeGate.x + aSporeGate.y + 1.2, uColonySeconds);
        float t = fract(uTime / aSpore.y + aSpore.z);
        float h1 = hash(aSpore.x * 12.9898), h2 = hash(aSpore.x * 78.233 + 1.), h3 = hash(aSpore.x * 45.164 + 2.);
        float s = aSporeBody.x;
        vec3 wind = normalize(vec3(1.0, 0.0, 0.17));   // the field's one breeze, level
        vec3 side = vec3(-wind.z, 0., wind.x);
        // released from the gills: under the cap, anywhere between stem and margin
        float ang = h2 * 6.2832, rr = 2.35 * s * (0.18 + 0.72 * sqrt(h1));
        vec3 p = position + vec3(cos(ang) * rr, 3.15 * s * 0.80, sin(ang) * rr);
        float fall = p.y - position.y;
        float life;
        float glow = 1.0;
        if (aSpore.w < 0.5) {
          // terminal fall (linear: a spore is at terminal speed within a
          // millimetre), drifting downwind as it drops, then lying in the print
          float tf = 0.30;
          float k = clamp(t / tf, 0., 1.);
          p.y -= fall * k;
          p += wind * (0.25 + 1.6 * h3) * s * 3.0 * k + side * (h1 - 0.5) * 1.2 * s * k;
          p.y = max(p.y, position.y + 0.03);
          float settled = step(tf, t);
          glow = mix(1.0, 0.45, settled);
          life = smoothstep(0., 0.04, t) * (1. - smoothstep(0.55, 1., t));
        } else {
          // the cap's own small updraft, then the wind's
          float lift = smoothstep(0., 0.12, t);
          p.y += (0.4 + 0.8 * h1) * s * 3.0 * lift;
          float carry = smoothstep(0.06, 1., t);
          p += wind * (12. + 14. * h3) * carry + vec3(0., (1.2 + 2.0 * h2) * carry, 0.);
          p += (side * sin(uTime * 0.07 + aSpore.x) + vec3(0., 0.4 * cos(uTime * 0.05 + aSpore.x * 1.7), 0.)) * 1.4 * carry;
          life = smoothstep(0., 0.06, t) * (1. - smoothstep(0.65, 1., t));
          glow = 0.7;
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        float depth = -mv.z;
        float fogF = clamp((fogFar - depth) / max(1., fogFar - fogNear), 0., 1.);
        float tw = 0.8 + 0.2 * sin(uTime * 1.4 + aSpore.x * 7.);
        vAlpha = life * glow * owner * colonyPresence(uColonyGate, position.xz) * fogF * tw * 0.9;
        vColor = mix(vec3(1.0, 0.70, 0.36), vec3(1.0, 0.86, 0.60), h2);
        // one apparent size at any depth: a fixed pixel band
        gl_PointSize = clamp(0.22 * 300. / max(depth, 1.), 1.6, 2.6) * mix(1., 0.8, 1. - glow);
        gl_Position = projectionMatrix * mv;
        if (vAlpha < 0.002) gl_Position = vec4(2., 2., 2., 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.;
        float a = pow(max(0., 1. - d * d), 1.5);
        gl_FragColor = vec4(vColor * a * vAlpha, 1.);
      }
    `,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const sporePts = new THREE.Points(sporeGeo, sporeMat);
  sporePts.frustumCulled = false;
  sporeDraw.object = sporePts;
  group.add(sporePts);
  // Its programs are warmed with the rest of Final's hidden subtree (this
  // group lives inside Final's) — see warmHiddenChapters in journey.js.

  /** Which bodies ever stand NEAR_PX tall on screen, over the whole flight
   *  (the descent replays the same poses, so the climb covers both ways).
   *  The camera path is sampled every quarter second; a body counts only
   *  from its arrival (the ring's own seats from the start) and only while
   *  it is inside the frame. Body-by-body, so the job below can slice it. */
  const NEAR_SAMPLE = .25;
  function nearFrames(from, aspect, phone) {
    const frames = [];
    for (let t = 0; t <= CAMERA_SECONDS; t += NEAR_SAMPLE) {
      const pose = manifestoPose(from, t, aspect, phone);
      const { position: p, target: q } = pose;
      const n = Math.hypot(q.x-p.x, q.y-p.y, q.z-p.z);
      const fx = (q.x-p.x)/n, fy = (q.y-p.y)/n, fz = (q.z-p.z)/n;
      const h = Math.hypot(fx, fz), rx = -fz/h, rz = fx/h;
      frames.push({ p, fx, fy, fz, rx, rz, ux: -fy*rz, uy: fx*rz-fz*rx, uz: fy*rx,
        tangent: Math.tan(pose.fov * Math.PI / 360) });
    }
    return frames;
  }
  function isNearBody(b, arrival, frames, aspect, halfH) {
    // Phone plans exclude every body outside the sampled view union.
    // The final tier list excludes these same IDs.
    if (arrival > CAMERA_SECONDS) return false;
    const height = b.s * BODY_HEIGHT;
    // The first sample with t + .25 >= arrival in the quarter-second grid.
    for (let i = Math.max(0, Math.ceil(arrival / NEAR_SAMPLE) - 1); i < frames.length; i++) {
      const f = frames[i];
      const x = b.x-f.p.x, y = b.gy+height/2-f.p.y, z = b.z-f.p.z;
      const depth = x*f.fx + y*f.fy + z*f.fz;
      // a body the camera is inside or right beside is as near as it gets
      if (depth <= height) return true;
      // Distant bodies cannot qualify even if they project into the frame.
      const scale = depth*f.tangent;
      if (!(height / scale * halfH >= NEAR_PX)) continue;
      const nx = (x*f.rx + z*f.rz) / (scale*aspect);
      const ny = (x*f.ux + y*f.uy + z*f.uz) / scale;
      if (Math.abs(nx) > 1.1 || Math.abs(ny) > 1.1) continue;
      return true;
    }
    return false;
  }

  /* THE FLIGHT IS PREPARED AHEAD, AND ONCE (2026-11 — the hitch as the
     Manifesto camera takes off). Everything prepare() derives is a pure
     function of the opening pose, the aspect and the window height, and it
     used to run in full on the press itself (26-49 ms on a server CPU, a
     multiple of that on a phone), then re-upload ~0.85 MB of unchanged
     links and gates on every open. It is now a resumable job, keyed by
     those inputs: prewarm() advances it in budgeted slices at rest. A
     cold opening needs only the existing seats at first. The rest can be
     prepared in slices until the field lights (see openingSeats).
     The job works in scratch arrays and commits them in one step, because
     a phone's Purpose draws through the same plan and tiers meanwhile. */
  const keyOf = (from, aspect) => [from.position.x, from.position.y, from.position.z,
    from.target.x, from.target.y, from.target.z, from.fov, from.roll || 0,
    from.fieldCenter?.x ?? 0, from.fieldCenter?.z ?? 0, aspect, isMobileManifesto(aspect)]
    .map(v => (+v).toFixed(4)).join(',') + `|${innerSize().height ?? 900}`;
  let job = null, prepared = null, opening = null;
  const OPENING_BUDGET_MS = 2;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  function newJob(from, aspect, key) {
    // Keep an opening's camera path fixed if a resize lands between slices.
    return { key, from, aspect, phone: isMobileManifesto(aspect), stage: 0, i: 0,
      reveal: null, plan: new Float32Array(bodies.length * 2),
      near: null, frames: null, halfH: (innerSize().height ?? 900) / 2,
      links: null, gates: null, groundIndex: null, sporeIndex: null, result: null };
  }
  // Each stage does a bounded unit and returns true when it is complete.
  const STAGES = [
    // The reveal plan, resumable (pose.js aerialRevealJob): it was one
    // indivisible call, ~15 ms cold and 5-14 ms warm on a phone, over any
    // slice budget; now it stops between body runs once the slice is spent.
    (j, until) => {
      j.reveal ||= aerialRevealJob(bodies, j.from, j.aspect, j.plan, j.phone);
      return j.reveal.step(() => now() > until);
    },
    (j, until) => {
      j.links ||= new Float32Array(links.array.length);
      j.groundStarts ||= new Float64Array(groundBatches.length);
      for (; j.i < groundBatches.length; j.i++) {
        const { first, count, ia, ib, length } = groundBatches[j.i];
        const a = ia < 0 ? -1 : j.plan[ia*2], da = ia < 0 ? 1 : j.plan[ia*2+1];
        const b = ib < 0 ? -1 : j.plan[ib*2], db = ib < 0 ? 1 : j.plan[ib*2+1];
        const sa = a < 0 ? -1e3 : a, sb = b < 0 ? -1e3 : b;
        const travel = .9 + length * .07;
        j.groundStarts[j.i] = Math.max(Math.min(sa, sb), Math.max(sa, sb) - travel);
        for (let k = first * 4; k < (first + count) * 4; k += 4) {
          j.links[k] = a; j.links[k+1] = da; j.links[k+2] = b; j.links[k+3] = db;
        }
        if ((j.i & 31) === 31 && now() > until) { j.i++; return false; }
      }
      j.i = 0;
      return true;
    },
    (j) => {
      j.gates ||= new Float32Array(sporeGate.array.length);
      j.sporeStarts = sporeBatches.map(({ first, count, owner }) => {
        const start = j.plan[owner*2], duration = j.plan[owner*2+1];
        for (let k = first; k < first + count; k++) {
          j.gates[k*2] = start; j.gates[k*2+1] = duration;
        }
        return start + .6 * duration;
      });
      j.groundIndex ||= new Uint32Array(groundDraw.index.array.length);
      j.sporeIndex ||= new Uint32Array(sporeDraw.index.array.length);
      j.groundOrder = orderBatches(groundDraw, j.groundStarts, j.groundIndex);
      j.sporeOrder = orderBatches(sporeDraw, j.sporeStarts, j.sporeIndex);
      return true;
    },
    (j, until) => {
      j.frames ||= nearFrames(j.from, j.aspect, j.phone);
      j.near ||= new Uint8Array(bodies.length);
      for (; j.i < bodies.length; j.i++) {
        if (j.seats && isAerialSeat(bodies[j.i])) continue;
        j.near[j.i] = isNearBody(bodies[j.i], j.plan[j.i*2], j.frames, j.aspect, j.halfH) ? 1 : 0;
        if ((j.i & 15) === 15 && now() > until) { j.i++; return false; }
      }
      j.i = 0;
      return true;
    },
    (j) => {
      const order = bodies.map((_, i) => i).filter(i => j.plan[i*2] <= CAMERA_SECONDS)
        .sort((a, b) => j.plan[a*2] - j.plan[b*2]);
      // each body's tier, from the tallest it gets on screen on this flight
      j.tiers = tierSchedules(j, order);
      return true;
    },
    // commit: the shared draw data, in one step
    (j) => {
      if (j.links !== links.array) links.array.set(j.links);
      if (j.gates !== sporeGate.array) sporeGate.array.set(j.gates);
      if (j.groundIndex !== groundDraw.index.array) groundDraw.index.array.set(j.groundIndex);
      if (j.sporeIndex !== sporeDraw.index.array) sporeDraw.index.array.set(j.sporeIndex);
      uploadWhole(links); uploadWhole(sporeGate);
      uploadWhole(groundDraw.index); uploadWhole(sporeDraw.index);
      prepared = { key: j.key, plan: j.plan, tiers: j.tiers, warmTried: false,
        ground: { starts: j.groundStarts, ...j.groundOrder }, spores: { starts: j.sporeStarts, ...j.sporeOrder } };
      return true;
    },
  ];
  function runJob(j, until) {
    // A seek or a direct prepare() finishes synchronously. Unstarted
    // stages can write into the final arrays without another scratch copy.
    // A sliced job must leave the previous complete flight intact.
    if (until === Infinity) {
      j.links ||= links.array;
      j.gates ||= sporeGate.array;
      j.groundIndex ||= groundDraw.index.array;
      j.sporeIndex ||= sporeDraw.index.array;
    }
    while (j.stage < STAGES.length) {
      if (!STAGES[j.stage](j, until)) return false;
      j.stage++;
      if (now() > until) return j.stage >= STAGES.length;
    }
    return true;
  }
  function applyBatches(state, stored) {
    state.starts = stored.starts;
    state.order = stored.order; state.ends = stored.ends; state.arrived = 0;
  }
  function schedule(ids, arrivals) {
    return { bodyIds: Int32Array.from(ids), starts: Float32Array.from(ids, src => arrivals[src*2]) };
  }
  function tierSchedules(j, order) {
    return tiers.map(tier => schedule(order.filter(i => !!j.near[i] === (tier.name === 'near')), j.plan));
  }
  // With the field gate at zero, only the original seats can draw. They
  // are the stable prefix of the full plan (all start at -1, in source
  // order). Use their actual flight tiers from frame one, including when
  // entering from another chapter. Share the samples with the full job.
  function openingSeats(j) {
    if (!j.seats) {
      j.frames ||= nearFrames(j.from, j.aspect, j.phone);
      j.near ||= new Uint8Array(bodies.length);
      const ids = [];
      bodies.forEach((b, i) => {
        if (!isAerialSeat(b)) return;
        j.plan[i*2] = -1; j.plan[i*2+1] = 1;
        j.near[i] = isNearBody(b, -1, j.frames, j.aspect, j.halfH) ? 1 : 0;
        ids.push(i);
      });
      j.seats = { plan: j.plan, tiers: tierSchedules(j, ids) };
    }
    return j.seats;
  }
  function useSchedule(source, culling) {
    lastSeconds = null;
    // Reopening the same flight can retain the compacted prefix. A
    // phone's Purpose schedule or an unculled draw changes those slots.
    const samePlan = plan === source.plan && culledSchedule === culling;
    plan = source.plan;
    culledSchedule = culling;
    tiers.forEach((tier, t) => {
      const { bodyIds, starts } = source.tiers[t];
      tier.bodyIds = bodyIds; tier.starts = starts;
      if (samePlan) return;
      tier.activeIds.fill(-1); tier.drawn = -1;
      // With a real camera, cullBodies writes the visible prefix on the
      // very next set(). Writing every instance here only to overwrite it
      // again on that same frame needlessly dirties all three buffers.
      if (!culling) {
        bodyIds.forEach((src, dst) => writeBody(tier, src, dst));
        uploadWhole(tier.arrivals); uploadWhole(tier.poses); uploadWhole(tier.tones);
      }
    });
  }
  function usePrepared() {
    opening = null;
    // The flight's own frames upload whatever changes from here on.
    syncWarmContext();
    warmed = true;
    useSchedule(prepared, cullView);
    applyBatches(groundDraw, prepared.ground);
    applyBatches(sporeDraw, prepared.spores);
  }
  function purposeSchedule() {
    const arrivals = new Float32Array(bodies.length * 2), ids = [];
    bodies.forEach((b, i) => {
      if (!isAerialSeat(b)) return;
      arrivals[i*2] = b.reveal; arrivals[i*2+1] = .14;
      ids.push(i);
    });
    ids.sort((a, b) => arrivals[a*2] - arrivals[b*2]);
    // Background caps share the far shells and full light layers.
    return { plan: arrivals, tiers: tiers.map(tier => schedule(tier.name === 'far' ? ids : [], arrivals)) };
  }
  /** The colony's buffers, first-sight uploads included, sent to the GPU
   *  ahead of the flight: one draw of the real scene (so every program
   *  variant matches the frame's) through a camera that sees only the
   *  colony's layer, into the queue's one-pixel target, with every instance count and
   *  draw range at zero — the bindings upload, nothing is drawn. */
  const WARM_LAYER = 31;
  let warmCamera = null, warmed = false, warmReport = null;
  // Three replaces its property map on context restoration. The CPU
  // plan and geometry survive, but the cached uploads and attempts do not.
  let warmProperties;
  function syncWarmContext() {
    const properties = sceneApi.renderer?.properties;
    if (properties === warmProperties) return;
    warmProperties = properties;
    warmed = false;
    warmReport = null;
    if (prepared) prepared.warmTried = false;
  }
  group.traverse(o => { if (o !== group) o.layers.enable(WARM_LAYER); });
  function warmDraw(target) {
    const r = sceneApi.renderer, scene = sceneApi.scene, camera = sceneApi.camera;
    if (!r || typeof r.render !== 'function' || !scene || !camera) return false;
    warmCamera ||= camera.clone(false);
    warmCamera.copy(camera, false);
    warmCamera.layers.set(WARM_LAYER);
    const objects = group.children;
    const saved = objects.map(o => [o.visible, o.geometry.instanceCount, o.geometry.drawRange.start, o.geometry.drawRange.count, o.frustumCulled]);
    const groupVisible = group.visible;
    const previous = r.getRenderTarget(), scissorTest = r.getScissorTest(), autoClear = r.autoClear;
    const scissor = r.getScissor(new THREE.Vector4());
    // A hidden chapter above the colony hides it from any draw: shown for
    // this one too (a prewarm that ran while Purpose was still hidden drew
    // nothing yet called itself warmed, the "geometries 0" of 2026-11).
    const hiddenAbove = [];
    for (let a = group.parent; a && a !== scene; a = a.parent) if (!a.visible) { hiddenAbove.push(a); a.visible = true; }
    try {
      group.visible = true;
      for (const o of objects) {
        // every buffer, whether or not this view frames it
        o.visible = true; o.frustumCulled = false;
        if (o.geometry.isInstancedBufferGeometry) o.geometry.instanceCount = 0;
        else o.geometry.setDrawRange(0, 0);
      }
      r.setRenderTarget(target);
      r.autoClear = false;
      r.setScissorTest(true);
      r.setScissor(0, 0, 1, 1);
      // three registers a geometry, and its own dispose listener, on the
      // first draw that projects it: count the colony's, not the renderer's
      // total (a 0 there read as "nothing warmed" when Purpose's own warm
      // draws had already uploaded them)
      const onGpu = () => objects.filter(o => o.geometry._listeners?.dispose?.length).length;
      const before = onGpu();
      r.render(scene, warmCamera);
      const after = onGpu();
      warmReport = { objects: objects.length, onGpu: after, newlyOnGpu: after - before, at: now() };
      // warmed only when every buffer is there; otherwise asked again
      return after === objects.length;
    } finally {
      // Restore scene state even if the driver fails during the rebind.
      group.visible = groupVisible;
      for (const a of hiddenAbove) a.visible = false;
      objects.forEach((o, i) => {
        const [visible, instances, start, count, culled] = saved[i];
        o.visible = visible; o.frustumCulled = culled;
        if (o.geometry.isInstancedBufferGeometry) o.geometry.instanceCount = instances;
        else o.geometry.setDrawRange(start, count);
      });
      r.autoClear = autoClear;
      try { r.setScissor(scissor); r.setScissorTest(scissorTest); }
      finally { r.setRenderTarget(previous); }
    }
  }

  let pendingPrepare = null;
  function applyPrepared(aspect) {
    usePrepared();
    portrait.value = aspect < 0.9 ? 1 : 0;
  }

  const api = {
    group,
    // the placements, for layers that dress the same field (sky.js plumes)
    bodies,
    /** Advance the flight's preparation for this opening pose by about
     *  `budgetMs`, then (in a later call) upload its buffers. Idempotent and
     *  abandonable: a different pose restarts it, and prepare() completes
     *  whatever is left. Returns true once nothing is left to do. */
    prewarm(from, aspect, budgetMs = 8, planOnly = false, getWarmTarget) {
      const key = keyOf(from, aspect);
      if (prepared?.key === key) {
        if (planOnly) return true;
        syncWarmContext();
        // Try once per buffer publication. A round trip through another
        // aspect can rebuild the same pose with new GPU data.
        if (!warmed && !prepared.warmTried) {
          prepared.warmTried = true;
          // A software renderer skips speculative draws, but keeps the
          // CPU plan and text preparation. Explicit QA calls can still
          // request a warm draw without the page's rest queue.
          const target = getWarmTarget ? getWarmTarget() : sceneApi.composer?.readBuffer || null;
          if (!getWarmTarget || target) warmed = warmDraw(target);
        }
        return true;
      }
      if (!job || job.key !== key) job = newJob(from, aspect, key);
      if (runJob(job, now() + budgetMs)) {
        job = null; warmed = false;
        return planOnly;
      }
      return false;
    },
    /** Prepare for a live flight. When `budgetMs` is finite and the flight is
     *  not yet prewarmed, advance in bounded slices across frames without
     *  running a second slice in the same frame or mutating the prior view
     *  before atomic publication. */
    prepare(from, aspect, { budgetMs = Infinity, openingOnly = false } = {}) {
      const key = keyOf(from, aspect);
      if (prepared?.key !== key) {
        if (pendingPrepare?.key === key) {
          return false;
        }
        pendingPrepare = null;
        if (!job || job.key !== key) job = newJob(from, aspect, key);
        if (openingOnly && sceneApi.camera) {
          purposeMode = false;
          cullView = true;
          portrait.value = aspect < 0.9 ? 1 : 0;
          opening = job;
          useSchedule(openingSeats(job), true);
          return true;
        }
        const deadline = Number.isFinite(budgetMs) ? now() + Math.max(0, budgetMs) : Infinity;
        if (!runJob(job, deadline)) {
          const sliceBudget = Number.isFinite(budgetMs) ? Math.max(4, budgetMs) : 8;
          pendingPrepare = { key, aspect, budgetMs: sliceBudget, skipOnce: true };
          return false;
        }
        job = null;
      }
      pendingPrepare = null;
      purposeMode = false;
      cullView = !!sceneApi.camera;
      applyPrepared(aspect);
      return true;
    },
    get isPreparing() {
      return !!pendingPrepare;
    },
    advancePrepare() {
      if (!pendingPrepare) return true;
      if (pendingPrepare.skipOnce) {
        pendingPrepare.skipOnce = false;
        return false;
      }
      if (prepared?.key === pendingPrepare.key) {
        const { aspect } = pendingPrepare;
        pendingPrepare = null;
        purposeMode = false;
        cullView = !!sceneApi.camera;
        applyPrepared(aspect);
        return true;
      }
      if (job && job.key === pendingPrepare.key) {
        if (!runJob(job, now() + pendingPrepare.budgetMs)) {
          return false;
        }
        job = null;
        const { aspect } = pendingPrepare;
        pendingPrepare = null;
        purposeMode = false;
        cullView = !!sceneApi.camera;
        applyPrepared(aspect);
        return true;
      }
      pendingPrepare = null;
      return true;
    },
    cancelPrepare() {
      pendingPrepare = null;
    },
    /** Purpose reuses only its existing background seats, never the extra
     * Manifesto field. Same hero buffers, same materials, visible instances
     * only. prepare() restores the full branch schedule on Manifesto entry. */
    setPurpose(amount, pull, near, far) {
      opening = null;
      retiring.value = 0; seatRetiring.value = 0;
      if (amount <= .001 && !purposeMode) return;
      if (!purposeMode) {
        purposeMode = true;
        purpose ||= purposeSchedule();
        useSchedule(purpose, true);
      }
      group.visible = amount > .001;
      gate.value = amount; seatLight.value = 0; seatStagger.value = 0;
      clock.value = pull; portrait.value = 1;
      fogNear.value = near; fogFar.value = far;
      if (updateViewFrustum(pull, false)) cullBodies(pull);
      groundDraw.object.visible = false; sporeDraw.object.visible = false;
    },
    /** QA: how many bodies each tier holds on the prepared flight. */
    get lod() { return { near: tiers[0].starts.length, far: tiers[1].starts.length }; },
    get drawn() { return { near: tiers[0].drawn, far: tiers[1].drawn }; },
    /** QA: the last warm draw (the colony's objects on the GPU after it). */
    get warm() {
      const current = warmProperties === sceneApi.renderer?.properties;
      return { prepared: prepared?.key || null, warmed: current && warmed, report: current ? warmReport : null };
    },
    setSeatLight(v, retreat = false, originalLight = 0, stagger = false) {
      const next = Math.max(0, Math.min(1, v));
      if (retreat && !seatRetiring.value) seatRetirementStart.value = Math.max(next, seatLight.value);
      seatRetiring.value = Math.max(0, Math.min(1, Number(retreat)));
      seatLight.value = next;
      seatStagger.value = stagger ? 1 : 0;
      // At coverage t the opaque shell also masks about t of the fading
      // ring. Restore t * originalLight in the tissue, keeping the actual
      // shell coverage and the rest of the field on their existing clocks.
      seatGain.value = 1 + originalLight;
    },
    set(progress, near, far, seconds, retreat = false) {
      if (pendingPrepare && !api.advancePrepare()) {
        return false;
      }
      // Do no extra work on the press, frozen frames or an early Return.
      // A seek or reduced-motion jump must have the complete plan on its
      // first lit frame, even when it skipped every opening slice.
      if (opening && (progress > 0 || (!retreat && seconds > 0 && seconds !== lastSeconds))) {
        if (runJob(opening, progress > 0 ? Infinity : now() + OPENING_BUDGET_MS)) {
          if (job === opening) job = null;
          usePrepared();
        }
      }
      if (retreat && !retiring.value) retirementStart.value = Math.max(progress, gate.value);
      retiring.value = retreat ? 1 : 0;
      /* The ring's own seats stand in for Final's ring from the branch's
        first frame (Final hides its ring lines the moment it opens), so
        the colony is drawn whenever they are lit — not only once the
        arrivals' gate opens a second later. Waiting for the gate left the
        ring dimmed for that second and then switched the copies on at full
        light: the jolt on pressing Manifesto (2026-10-04). Unarrived
        bodies cost nothing here — they are past the drawn prefix. */
      group.visible = progress > 0 || seatLight.value > 0.001;
      gate.value = progress;
      clock.value = seconds;
      if (cullView) {
        if (updateViewFrustum(seconds, progress > 0)) {
          cullBodies(seconds);
          cullBatches(groundDraw, seconds, progress > 0);
          cullBatches(sporeDraw, seconds, progress > 0);
        }
      }
      else for (const tier of tiers) {
        let count = 0;
        while (count < tier.starts.length && tier.starts[count] <= seconds) count++;
        drawBodies(tier, count);
      }
      groundMat.opacity = 0.07;
      fogNear.value = near; fogFar.value = far;
    },
  };
  // The live colony, for the Manifesto branch's ahead-of-press warm-up: the
  // branch reaches Final only through its setManifesto field contract, and
  // importing this module would pull three into the branch's own graph.
  globalThis[AERIAL_COLONY] = api;
  return api;
}
