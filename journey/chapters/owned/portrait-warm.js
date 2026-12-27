import { atlasFromRows } from './portrait-atlas.js';

// On browsers without a usable worker, yield between cells. A short idle
// period can be retried, but keep the original deadline on a busy machine.
export function queueCell(callback, timeout) {
  const idle = typeof requestIdleCallback === 'function' && typeof cancelIdleCallback === 'function';
  const due = performance.now() + timeout;
  let handle;
  function schedule() {
    handle = idle ? requestIdleCallback(run, { timeout: Math.max(1, Math.ceil(due - performance.now())) })
      : setTimeout(run, 16);
  }
  function run(deadline) {
    if (deadline && !deadline.didTimeout && deadline.timeRemaining() < 2 && performance.now() < due) {
      schedule();
      return;
    }
    callback();
  }
  schedule();
  return () => { if (idle) cancelIdleCallback(handle); else clearTimeout(handle); };
}

// The initial photo is required even if Ownership isn't the active chapter.
// Complete that sheet promptly, while avoiding a 16-cell task on decoding.
export function warmFirstSheet(painter, receive, reject) {
  let cancel = queueCell(step, 80);
  function step() {
    try {
      if (painter.step()) receive(painter.finish());
      else cancel = queueCell(step, 80);
    } catch (error) {
      painter.cancel();
      reject(error);
    }
  }
  return () => { cancel(); painter.cancel(); receive(null); };
}

export function canWarmOffThread() {
  return typeof Worker === 'function' && typeof createImageBitmap === 'function'
    && typeof OffscreenCanvas === 'function' && !!OffscreenCanvas.prototype.getContext;
}

/** Paint up to two sheets or prepare the current deal's hover cells.
 * The owner can take over at any time, including during image decoding. */
export function warmOffThread({ columns, cell, busts, photos, hover, source }, receive, fallback) {
  const keys = [];
  if (busts) keys.push('bust');
  if (photos) keys.push('photo');
  // Shared bundle chunks live at a different depth from this module.
  // A tab with an older import map must keep its own release's worker.
  const workerURL = globalThis.__runtimeBase
    ? new URL('journey/chapters/owned/portrait-worker.js', new URL(globalThis.__runtimeBase, document.baseURI))
    : new URL('./portrait-worker.js', import.meta.url);
  const worker = new Worker(workerURL, { type: 'module' });
  let active = true;
  const timeout = setTimeout(fail, 5000);
  function cancel() {
    if (!active) return;
    active = false;
    clearTimeout(timeout);
    worker.terminate();
  }
  function fail() {
    if (!active) return;
    cancel();
    fallback();
  }
  worker.onerror = event => {
    event.preventDefault();
    fail();
  };
  worker.onmessageerror = fail;
  worker.onmessage = ({ data }) => {
    if (!active) return;
    if (hover) {
      cancel();
      if (Array.isArray(data) && data.length === hover.length) receive('hover', data, true);
      else fallback();
      return;
    }
    const key = keys.shift();
    const cells = key === 'bust' ? busts.length : photos.length;
    if (data?.width !== columns * cell || data.height !== Math.ceil(cells / columns) * cell) {
      fail();
      return;
    }
    let texture;
    try {
      texture = atlasFromRows(data);
    } catch {
      fail();
      return;
    }
    if (!keys.length) cancel();
    receive(key, texture, !keys.length);
  };
  // Keep the original sprite usable for a press, hover or selection.
  async function send() {
    if (typeof Blob === 'function' && source instanceof Blob) {
      worker.postMessage({ columns, cell, busts, photos, hover, blob: source });
      return;
    }
    const sheet = source ? await createImageBitmap(source) : null;
    if (!active) { sheet?.close(); return; }
    try {
      worker.postMessage({ columns, cell, busts, photos, hover, sheet }, sheet ? [sheet] : []);
    } catch (error) {
      sheet?.close();
      throw error;
    }
  }
  send().catch(fail);
  return cancel;
}
