import { createMyceliumPainter } from './mycelium-painter.js';

let painter, generation;
self.onmessage = ({ data }) => {
  if (data.canvases) {
    if (typeof requestAnimationFrame !== 'function') throw Error('Worker frames unavailable');
    painter = createMyceliumPainter(...data.canvases, () => self.postMessage(generation));
    for (const canvas of data.canvases) canvas.addEventListener('contextrestored', () => self.postMessage('restored'));
    self.postMessage('started');
  }
  if (data.size) {
    generation = data.size.generation;
    painter.resize(data.size);
  } else painter.visibility(data.hidden);
};
