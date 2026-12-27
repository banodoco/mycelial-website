import { PORTRAIT_SPRITE } from '../../../assets/contributor-portraits/manifest.js';
import { reportPageError } from '../../../page-error.js';

/** Starts the single sprite request used by every photo atlas.
 *
 * The portrait set is an enhancement. A network request that never emits
 * either image event must not hold the whole journey's readiness promise. */
export function loadPortraitSprite(timeoutMs = 10000, forWorker = false) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    let settled = false, loaded = false;
    let request, blob, localUrl;
    function releaseUrl() {
      if (localUrl) URL.revokeObjectURL(localUrl);
      localUrl = null;
    }
    const timer = setTimeout(() => {
      if (settled) return;
      // Some image decoders can stall after load. The image is already
      // drawable, so keep the same fallback as a rejected decode.
      if (loaded) return complete();
      settled = true;
      request?.abort();
      releaseUrl();
      reject(new Error('portrait sprite timed out'));
    }, timeoutMs);
    const finish = (fn) => (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    /* Decoded OFF the main thread before anyone draws it (2026-11, hitch
       pass): a loaded <img> is otherwise decoded synchronously inside the
       first atlas bake's drawImage. A refused decode still resolves — the
       bake then decodes as it always did. */
    const complete = finish(() => {
      releaseUrl();
      resolve({ sheet: image, blob });
    });
    image.onload = async () => {
      if (settled || loaded) return;
      loaded = true;
      try { await image.decode?.(); }
      catch (e) { if (!settled) reportPageError('[owned] portrait sprite decode refused (drawn undecoded)', e); }
      complete();
    };
    const direct = () => {
      if (settled) return;
      releaseUrl();
      blob = null;
      image.onerror = finish(() => reject(new Error('portrait sprite failed to load')));
      image.src = PORTRAIT_SPRITE.url;
    };
    // Keep the original JPEG for the workers. Creating and transferring
    // another full-size bitmap from the live <img> can stall each landing.
    // Both paths share a single download. A blocked fetch or blob URL falls
    // back to the original image route within the same readiness deadline.
    if (!forWorker || !/^https?:/.test(PORTRAIT_SPRITE.url) || !globalThis.fetch
        || !globalThis.AbortController || !URL.createObjectURL) return direct();
    request = new AbortController();
    fetch(PORTRAIT_SPRITE.url, { signal: request.signal }).then(response => {
      if (!response.ok) throw new Error('portrait sprite unavailable');
      return response.blob();
    }).then(data => {
      if (settled) return;
      blob = data;
      image.onerror = direct;
      localUrl = URL.createObjectURL(data);
      image.src = localUrl;
    }).catch(direct);
  });
}
