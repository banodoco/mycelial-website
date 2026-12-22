// Run the real chapter animator without a renderer. Only the canvas backing
// the sprite textures and the interface to the shared spore driver are stubs.
import { register } from 'node:module';

register('./three-loader.mjs', import.meta.url);
const THREE = await import('three');
const { poseAt } = await import('../../journey/director.js');
const { createInspire } = await import('../../journey/chapters/inspire/index.js');

export function inspireScene(gate, reduced = { matches: false }, journeyFrame = () => null) {
  const mushroom = new THREE.Group();
  // main.js's authored tilt and the organism's static compensation.
  mushroom.rotation.x = -0.14;
  mushroom.rotation.z = -0.03;
  mushroom.position.z = -mushroom.rotation.x * 3.2;
  new THREE.Group().add(mushroom);
  mushroom.updateMatrixWorld();
  const camera = new THREE.PerspectiveCamera();
  const { innerWidth: w = 1280, innerHeight: h = 800 } = globalThis.window || {};
  function place(p) { camera.position.copy(poseAt(p, undefined, undefined, w / h, w).pos); }
  place(0.2);
  let animate, frame;
  globalThis.matchMedia = () => reduced;
  globalThis.document = {
    createElement: () => ({ getContext: () => ({
      createRadialGradient: () => ({ addColorStop() {} }),
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      fillRect() {}, putImageData() {},
    }) }),
  };
  const chapter = createInspire({
    camera, scene: new THREE.Scene(), groups: { mushroom }, frame: journeyFrame,
    consts: { CAP_Y: 3, CAP_R: 3 },
    addAnimator(name, fn) { if (name === 'spike-plumes') animate = fn; },
    spores: { setDriver: () => ({ drive(input) { frame = input; } }) },
  });
  chapter.bindLandingGate(gate);
  chapter.setArmed(true);
  chapter.setReveal(1, 1, 1);
  function tick(dt = 1 / 60) {
    animate(0, dt);
    return frame;
  }
  return { chapter, camera, place, tick, lips: chapter.extraRoots[0].children };
}
