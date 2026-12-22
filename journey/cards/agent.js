// agent — Otto (github.com/banodoco/otto): "Building agent org structures".
//
// PROSE-FREE, deliberately: the card's name, one-liner, body and link label
// all live in content/content.js (`nodes.agent`) and its href is read from
// `content.card.link`, so the copy cannot live in two places. This module
// owns the stage only.
//
// The stage renders Otto's development org template as an architectural
// schematic in the shared warm dark-panel instrument palette:
//   panel #24211b · card #2c2822 · hairline #4a4337 · gold #f0c274 ·
//   amber #ed6b23 · parchment #f3eee4 · muted #aca395 · soft sage #9fbcd0.
//
// Hierarchy (5 tiers):
//   1. Owner (authority)
//   2. Release Lead (cross-lane delivery)
//   3. Lane Orch × 2 (deploy & supervise managers)
//   4. Manager × 3 (own project quality & proof)
//   5. Workers + Reviewer (RS/R independent verdict)
//
// Motion is CSS-only and gated on `.ot-live`: warm golden-amber delegation
// pulses descend from Owner down to Workers, while an independent soft-sage
// verification pulse lights up Reviewer (RS/R) and returns verified proof up
// the right-hand rail to Release Lead and Owner. Under reduced motion and at
// rest, the schematic parks cleanly illuminated with zero timers.

import { REDUCE } from './runtime.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

let stageEl = null;

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function svgEl(tag, attrs = {}, text) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text != null) n.textContent = text;
  return n;
}

// Structural connectors + animated delegation & verification pulse paths.
// All coordinates are in the 326 × 190 viewBox with symmetrical centers at x=157.
const DELEGATE_EDGES = [
  // Tier 1 Owner (157,31) -> Tier 2 Release Lead (157,45)
  { d: 'M157 31 V45', len: 14, cls: 'ot-pulse-t1' },
  // Tier 2 Release Lead (157,67) -> Tier 3 Lane Orch A (95,82) & B (219,82)
  { d: 'M157 67 V73 Q157 76 154 76 H98 Q95 76 95 79 V82', len: 76, cls: 'ot-pulse-t2' },
  { d: 'M157 67 V73 Q157 76 160 76 H216 Q219 76 219 79 V82', len: 76, cls: 'ot-pulse-t2' },
  // Tier 3 Lane Orch A (95,103) -> Manager 1 (57,119) & Manager 2 (157,119)
  { d: 'M95 103 V108 Q95 111 92 111 H60 Q57 111 57 114 V119', len: 54, cls: 'ot-pulse-t3' },
  { d: 'M95 103 V108 Q95 111 98 111 H154 Q157 111 157 114 V119', len: 78, cls: 'ot-pulse-t3' },
  // Tier 3 Lane Orch B (219,103) -> Manager 3 (257,119)
  { d: 'M219 103 V108 Q219 111 222 111 H254 Q257 111 257 114 V119', len: 54, cls: 'ot-pulse-t3' },
  // Tier 4 Managers -> Tier 5 Workers (57 & 157) and Reviewer (257)
  { d: 'M57 140 V157', len: 17, cls: 'ot-pulse-t4' },
  { d: 'M157 140 V157', len: 17, cls: 'ot-pulse-t4' },
  { d: 'M257 140 V157', len: 17, cls: 'ot-pulse-t4' },
];

// Independent verification return paths (soft sage #9fbcd0):
// Reviewer (300,168.5) -> right return rail x=313 -> Release Lead (225,56) & Owner (217,20).
const VERIFY_PATHS = [
  { d: 'M300 168.5 H310 Q313 168.5 313 165.5 V59 Q313 56 310 56 H227', len: 212, cls: 'ot-verify-lead' },
  { d: 'M313 60 V23 Q313 20 310 20 H219', len: 134, cls: 'ot-verify-owner' },
];

function buildDiagram() {
  const svg = svgEl('svg', {
    class: 'ot-svg',
    viewBox: '0 0 326 190',
    'aria-hidden': 'true',
    focusable: 'false',
  });

  // Subtle architectural dot grid + arrowhead + warm/sage glow defs
  const defs = svgEl('defs');
  const pat = svgEl('pattern', {
    id: 'ot-grid',
    width: 14,
    height: 14,
    patternUnits: 'userSpaceOnUse',
  });
  pat.appendChild(svgEl('circle', { cx: 1, cy: 1, r: 0.55, fill: '#4a4337', opacity: 0.42 }));
  defs.appendChild(pat);

  const gradOwner = svgEl('linearGradient', { id: 'ot-owner-fill', x1: '0', y1: '0', x2: '0', y2: '1' });
  gradOwner.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#383126' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#2b261f' }),
  );
  defs.appendChild(gradOwner);

  const gradRev = svgEl('linearGradient', { id: 'ot-rev-fill', x1: '0', y1: '0', x2: '0', y2: '1' });
  gradRev.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#273138' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#23282b' }),
  );
  defs.appendChild(gradRev);

  svg.appendChild(defs);

  // Background dot field
  svg.appendChild(svgEl('rect', { x: 0, y: 0, width: 326, height: 190, fill: 'url(#ot-grid)' }));

  // Base structural connectors
  const baseEdges = svgEl('g', { class: 'ot-edges-base', fill: 'none' });
  for (const edge of DELEGATE_EDGES) {
    baseEdges.appendChild(svgEl('path', { class: 'ot-edge', d: edge.d }));
  }
  // Workers -> Reviewer horizontal audit inspection link
  baseEdges.appendChild(svgEl('path', { class: 'ot-edge-audit', d: 'M182 168.5 H194' }));
  // Right-hand independent verification return rails
  for (const vp of VERIFY_PATHS) {
    baseEdges.appendChild(svgEl('path', { class: 'ot-edge-verify', d: vp.d }));
  }
  // Crisp return chevrons into Release Lead and Owner
  baseEdges.appendChild(svgEl('path', { class: 'ot-arrow-verify', d: 'M230.5 53.6 L226.5 56 L230.5 58.4' }));
  baseEdges.appendChild(svgEl('path', { class: 'ot-arrow-verify', d: 'M222.5 17.6 L218.5 20 L222.5 22.4' }));
  svg.appendChild(baseEdges);

  // Animated delegation & verification light-pulse overlays (activated by .ot-live)
  const pulseLayer = svgEl('g', { class: 'ot-pulses', fill: 'none' });
  for (const edge of DELEGATE_EDGES) {
    pulseLayer.appendChild(svgEl('path', {
      class: `ot-pulse ${edge.cls}`,
      d: edge.d,
      pathLength: edge.len,
      style: `--len:${edge.len}`,
    }));
  }
  for (const vp of VERIFY_PATHS) {
    pulseLayer.appendChild(svgEl('path', {
      class: `ot-verify-pulse ${vp.cls}`,
      d: vp.d,
      pathLength: vp.len,
      style: `--len:${vp.len}`,
    }));
  }
  svg.appendChild(pulseLayer);

  // Micro caption on the verification rail
  svg.appendChild(svgEl('text', {
    class: 'ot-rail-note',
    x: 274,
    y: 51.5,
    'text-anchor': 'middle',
  }, 'verified proof'));

  // ---- Tier 1: Owner (authority) ----
  const gOwner = svgEl('g', { class: 'ot-node ot-node-owner' });
  gOwner.appendChild(svgEl('rect', {
    class: 'ot-box ot-box-owner',
    x: 97, y: 9, width: 120, height: 22, rx: 3.5,
    fill: 'url(#ot-owner-fill)',
  }));
  gOwner.appendChild(svgEl('circle', { class: 'ot-pip ot-pip-gold', cx: 108, cy: 20, r: 2.3 }));
  gOwner.appendChild(svgEl('text', { class: 'ot-lbl ot-lbl-owner', x: 116, y: 22.8 }, 'OWNER'));
  gOwner.appendChild(svgEl('text', { class: 'ot-sub ot-sub-gold', x: 208, y: 22.5, 'text-anchor': 'end' }, 'authority'));
  svg.appendChild(gOwner);

  // ---- Tier 2: Release Lead (cross-lane delivery) ----
  const gLead = svgEl('g', { class: 'ot-node ot-node-lead' });
  gLead.appendChild(svgEl('rect', {
    class: 'ot-box ot-box-lead',
    x: 89, y: 45, width: 136, height: 22, rx: 3.5,
  }));
  gLead.appendChild(svgEl('circle', { class: 'ot-pip ot-pip-amber', cx: 100, cy: 56, r: 2 }));
  gLead.appendChild(svgEl('text', { class: 'ot-lbl', x: 108, y: 58.8 }, 'RELEASE LEAD'));
  gLead.appendChild(svgEl('text', { class: 'ot-sub', x: 217, y: 58.5, 'text-anchor': 'end' }, 'delivery'));
  svg.appendChild(gLead);

  // ---- Tier 3: Lane Orch × 2 ----
  const orches = [
    { x: 45, tag: 'A', cls: 'ot-node-orch-a' },
    { x: 169, tag: 'B', cls: 'ot-node-orch-b' },
  ];
  for (const o of orches) {
    const g = svgEl('g', { class: `ot-node ot-node-orch ${o.cls}` });
    g.appendChild(svgEl('rect', {
      class: 'ot-box ot-box-orch',
      x: o.x, y: 82, width: 100, height: 21, rx: 3,
    }));
    g.appendChild(svgEl('text', { class: 'ot-lbl', x: o.x + 10, y: 95.3 }, 'LANE ORCH'));
    g.appendChild(svgEl('rect', {
      class: 'ot-pill-gold',
      x: o.x + 78, y: 86.5, width: 14, height: 12, rx: 2,
    }));
    g.appendChild(svgEl('text', {
      class: 'ot-pill-txt-gold',
      x: o.x + 85, y: 95,
      'text-anchor': 'middle',
    }, o.tag));
    svg.appendChild(g);
  }

  // ---- Tier 4: Manager × 3 ----
  const managers = [
    { x: 14, id: '1' },
    { x: 114, id: '2' },
    { x: 214, id: '3' },
  ];
  for (const m of managers) {
    const g = svgEl('g', { class: `ot-node ot-node-mgr ot-node-mgr-${m.id}` });
    g.appendChild(svgEl('rect', {
      class: 'ot-box ot-box-mgr',
      x: m.x, y: 119, width: 86, height: 21, rx: 3,
    }));
    g.appendChild(svgEl('circle', { class: 'ot-pip ot-pip-warm', cx: m.x + 10, cy: 129.5, r: 1.75 }));
    g.appendChild(svgEl('text', { class: 'ot-lbl ot-lbl-sm', x: m.x + 17, y: 132.2 }, 'MANAGER'));
    g.appendChild(svgEl('text', { class: 'ot-sub', x: m.x + 78, y: 132, 'text-anchor': 'end' }, m.id));
    svg.appendChild(g);
  }

  // ---- Tier 5 Left: Workers (bounded execution pods) ----
  const gWorkers = svgEl('g', { class: 'ot-node ot-node-workers' });
  gWorkers.appendChild(svgEl('rect', {
    class: 'ot-box ot-box-workers',
    x: 14, y: 157, width: 168, height: 23, rx: 3.5,
  }));
  gWorkers.appendChild(svgEl('text', { class: 'ot-lbl ot-lbl-sm', x: 24, y: 171.2 }, 'WORKERS'));
  // Three miniature worker pods inside the Workers bay
  for (let i = 0; i < 3; i++) {
    const wx = 86 + i * 30;
    gWorkers.appendChild(svgEl('rect', {
      class: `ot-pod ot-pod-${i + 1}`,
      x: wx, y: 162, width: 25, height: 13, rx: 2,
    }));
    gWorkers.appendChild(svgEl('circle', {
      class: `ot-pod-dot ot-pod-dot-${i + 1}`,
      cx: wx + 6.5, cy: 168.5, r: 1.45,
    }));
    gWorkers.appendChild(svgEl('text', {
      class: 'ot-pod-txt',
      x: wx + 17, y: 170.8,
      'text-anchor': 'middle',
    }, `w${i + 1}`));
  }
  svg.appendChild(gWorkers);

  // ---- Tier 5 Right: Reviewer (RS/R independent verdict) ----
  const gRev = svgEl('g', { class: 'ot-node ot-node-reviewer' });
  gRev.appendChild(svgEl('rect', {
    class: 'ot-box ot-box-reviewer',
    x: 194, y: 157, width: 106, height: 23, rx: 3.5,
    fill: 'url(#ot-rev-fill)',
  }));
  gRev.appendChild(svgEl('circle', { class: 'ot-pip ot-pip-sage', cx: 204, cy: 168.5, r: 2 }));
  gRev.appendChild(svgEl('text', { class: 'ot-lbl ot-lbl-sm ot-lbl-rev', x: 211, y: 171.2 }, 'REVIEWER'));
  gRev.appendChild(svgEl('rect', {
    class: 'ot-pill-sage',
    x: 267, y: 162.5, width: 27, height: 12, rx: 2,
  }));
  gRev.appendChild(svgEl('text', {
    class: 'ot-pill-txt-sage',
    x: 280.5, y: 170.8,
    'text-anchor': 'middle',
  }, 'RS/R'));
  svg.appendChild(gRev);

  return svg;
}

export default {
  build(stage, content) {
    stageEl = stage;
    stage.classList.add('ot');

    // Slim instrument chrome header: template id + 2-dot flow legend
    const bar = el('div', 'ot-bar');
    bar.setAttribute('aria-hidden', 'true');
    const idWrap = el('span', 'ot-bar-id');
    idWrap.append(el('span', 'ot-bar-mark'), el('span', 'ot-bar-name', 'dev-template'));

    const legend = el('span', 'ot-legend');
    const legDel = el('span', 'ot-leg-item');
    legDel.append(el('span', 'ot-leg-dot ot-leg-gold'), document.createTextNode('delegate'));
    const legVer = el('span', 'ot-leg-item');
    legVer.append(el('span', 'ot-leg-dot ot-leg-sage'), document.createTextNode('verify'));
    legend.append(legDel, legVer);
    bar.append(idWrap, legend);

    const canvas = el('div', 'ot-canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.appendChild(buildDiagram());

    const link = content.card.link;
    const door = document.createElement('a');
    door.className = 'ot-door card-door card-cta';
    door.href = link.href;
    door.target = '_blank';
    door.rel = 'noopener noreferrer';
    door.tabIndex = -1;   // popover-tier.js promotes controls to tabbable on pin
    door.textContent = `${link.label.toUpperCase()} →`;

    stage.append(bar, canvas, door);
  },

  activate() {
    if (REDUCE.matches || !stageEl) return;   // still schematic under reduced motion
    stageEl.classList.add('ot-live');
  },

  deactivate() {
    if (stageEl) stageEl.classList.remove('ot-live');
  },
};
