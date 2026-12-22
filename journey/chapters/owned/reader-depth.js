import * as THREE from 'three';
import { rng } from '../../lib/helpers.js';
import { makeFadePulseMat } from './substrate.js';

// Each section starts at the real portrait sites and branches to the next
// set below it. A section is deeper than the farthest visible half-frustum.
const DROP = 12;
const STEPS = 22;
const STRANDS = 15;

function growThreads(geometry, nodes) {
  const random = rng(8345);
  const count = nodes.length * STRANDS * STEPS * 2;
  for (const [name, size] of [['position', 3], ['aAlong', 1], ['aStrand', 1]]) {
    if (!geometry.hasAttribute(name))
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size));
  }
  const { position, aAlong, aStrand } = geometry.attributes;
  let index = 0;
  for (const { pos: start } of nodes) {
    // Filaments in each bundle share a bend, then separate as they travel.
    const neighbours = nodes.map(n => n.pos).sort((a, b) => start.distanceToSquared(a) - start.distanceToSquared(b));
    const bend = random() * Math.PI * 2;
    for (let j = 0; j < STRANDS; j++) {
      const seed = random();
      const end = neighbours[Math.floor(j / 3) % neighbours.length];
      const phase = bend + 0.9 * Math.floor(j / 3);
      const width = 0.8 + random() * 1.7;
      const twist = (random() - 0.5) * 1.3;
      for (let step = 0; step <= STEPS; step++) {
        const t = step / STEPS;
        const arc = Math.sin(Math.PI * t);
        const angle = phase + t * (2.2 + twist) + 0.14 * Math.sin(17 * t + seed);
        const r = arc * (width + 0.22 * Math.sin(seed * 19 + t * 9) + random() * 0.12);
        const x = start.x + (end.x - start.x) * t + r * Math.cos(angle);
        const y = start.y + (end.y - DROP - start.y) * t;
        const z = start.z + (end.z - start.z) * t + r * Math.sin(angle);
        const copies = step === 0 || step === STEPS ? 1 : 2;
        for (let v = 0; v < copies; v++) {
          position.setXYZ(index, x, y, z);
          aAlong.setX(index, t);
          aStrand.setX(index++, seed);
        }
      }
    }
  }
  position.needsUpdate = aAlong.needsUpdate = aStrand.needsUpdate = true;
  geometry.computeBoundingSphere();
}

export function createReaderDepth(scene, group, portraits, gold) {
  const baseYaw = group.rotation.y;
  const geometry = new THREE.BufferGeometry();
  growThreads(geometry, portraits.nodes);
  const material = makeFadePulseMat(gold, { baseOpacity: 0.073, twinkle: 0.48, fogDensity: 0.044 });
  const surface = group.children.slice();
  const extension = new THREE.Group();
  extension.name = 'owned-deep-roots';
  group.add(extension);

  // The reader can expand to hundreds of screens. Keep just the sections
  // intersecting the view, sharing every buffer, shader and portrait atlas.
  const sections = [-1, 0, 1].map(() => {
    const lines = new THREE.LineSegments(geometry, material);
    const orbs = new THREE.Group();
    for (const layer of portraits.orbLayers) orbs.add(layer.clone(false));
    extension.add(lines, orbs);
    return { lines, orbs };
  });
  return {
    get surfaceVisible() { return scene.position.y + group.position.y < DROP * 2; },
    recompose() { growThreads(geometry, portraits.nodes); },
    setDepth(distance, underground = 1) {
      // The ground, stem and spores are siblings of the roots. Translating
      // only the roots lifted their opaque ceiling past the stationary
      // ground, exposing a bright second horizon on the first scroll.
      // Move the scene relative to the journey camera, so the surface and
      // its underside stay together without changing the navigation pose.
      scene.position.y = distance;
      if (underground < 1) {
        // On departure bring the surface back as the roots fade. Beyond a
        // full section it is already out of view, even on a long article.
        scene.position.y = Math.min(distance, DROP) * underground ** 2;
      }
      group.position.y = distance - scene.position.y;
      group.rotation.y = baseYaw + Math.sin(distance * 0.24) * 0.105;
      // Stop submitting the surface meshes once even the most distant
      // end of the network has risen above the lens.
      for (const layer of surface) layer.visible = distance < DROP * 2;
      extension.visible = distance > 0;
      if (!extension.visible) return;
      const here = Math.floor(distance / DROP);
      for (let i = 0; i < sections.length; i++) {
        const { lines, orbs } = sections[i];
        const level = here + i - 1;
        const offset = level * DROP;
        lines.position.y = orbs.position.y = -offset;
        lines.visible = level >= 0;
        // Level zero already has the chapter's interactive portraits.
        orbs.visible = level > 0 && Math.abs(distance - offset) < DROP;
      }
    },
    tick(time, presence) {
      material.uniforms.uTime.value = time;
      material.uniforms.uFade.value = Math.min(1, (scene.position.y + group.position.y) / 2) * presence;
    },
  };
}
