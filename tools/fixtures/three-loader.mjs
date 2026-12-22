// The site's import map for renderer-free tests, including on Node 20.
export function resolve(specifier, context, nextResolve) {
  if (specifier === 'three') {
    return { url: new URL('../../vendor/three/three.module.js', import.meta.url).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
