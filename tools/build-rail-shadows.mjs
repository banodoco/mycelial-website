// Run with Node after changing the row's symbols or their painted sizes.
// The PNG holds only two soft alpha masks per mark. The artwork, colour,
// animation and interaction states remain live in the page.
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { NAV_ROW_ITEMS } from '../journey/layout/rail-geometry.js';
import { SYMBOLS, VIEW_BOX } from '../journey/symbols/data.js';

const row = NAV_ROW_ITEMS.map(({ chapter, size }) => ({
  parts: SYMBOLS[chapter].parts,
  width: size === 'major' ? 30 : chapter === 'mission' ? 23 : 24,
}));
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
try {
  const page = await browser.newPage();
  const png = await page.evaluate(({ symbols, viewBox }) => {
    const tile = 56, scale = 4;
    function canvas(width, height) {
      const el = document.createElement('canvas');
      el.width = width;
      el.height = height;
      return el.getContext('2d');
    }
    const atlas = canvas(tile * symbols.length, tile * 2);
    atlas.imageSmoothingQuality = 'high';
    symbols.forEach(({ parts, width }, i) => {
      const side = tile * scale;
      const ink = canvas(side, side);
      ink.translate((tile - width) * scale / 2, (tile - width) * scale / 2);
      const unit = width * scale / Number(viewBox.split(' ')[2]);
      ink.scale(unit, unit);
      ink.lineCap = ink.lineJoin = 'round';
      for (const { p, c } of parts) {
        if (p) ink.stroke(new Path2D(p));
        if (c) {
          ink.beginPath();
          ink.arc(...c, 0, Math.PI * 2);
          ink.fill();
        }
      }
      // The second drop-shadow sees both the stroke and its dark backing.
      const shadow = canvas(side, side);
      shadow.filter = 'blur(' + 2 * scale + 'px)';
      shadow.globalAlpha = .9;
      shadow.drawImage(ink.canvas, 0, 0);
      atlas.drawImage(shadow.canvas, i * tile, 0, tile, tile);
      shadow.filter = 'none';
      shadow.globalAlpha = 1;
      shadow.drawImage(ink.canvas, 0, 0);
      const glow = canvas(side, side);
      glow.filter = 'blur(' + 5 * scale + 'px)';
      glow.drawImage(shadow.canvas, 0, 0);
      atlas.drawImage(glow.canvas, i * tile, tile, tile, tile);
    });
    return atlas.canvas.toDataURL().split(',')[1];
  }, { symbols: row, viewBox: VIEW_BOX });
  await writeFile(new URL('../assets/brand/rail-shadows.png', import.meta.url), Buffer.from(png, 'base64'));
} finally {
  await browser.close();
}
