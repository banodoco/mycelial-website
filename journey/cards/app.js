// app — Astrid (astrid.haus): "Agent-native creative tooling".
//
// PROSE-FREE, deliberately: the card's name, one-liner, body and link label
// all live in content/content.js (`nodes.app`) and its href is read from
// `content.card.link`, so the copy cannot live in two places. This module
// owns the stage only.
//
// A single dark instrument stage with a refined `App | Agent` segmented toggle
// in the top-right chrome bar, switching cleanly with zero height shift
// between:
//   - App: miniaturized Astrid video editor (16:9 study player, sphere + slate
//     block, 28 s timeline ruler, "Light study" 3-clip track, sky playhead).
//   - Agent: miniaturized Astrid terminal transcript (install command + first
//     light-study request with smooth typewriter & spinner playback).
//
// The toggle is a VIEW switch, never a copy switch: it swaps those two panes
// and nothing else, so `Agent-native creative tooling` stays the card's one
// description in both positions.
//
// Palette: panel #24211b · chrome #2c2822 · hairline #4a4337 · well #1b1915 ·
// paper #f4f1e9 · ink #f3eee4 · muted #aca395 · ochre #c27e3b · slate #7b939a ·
// playhead sky #38bdf8 · Astrid orange #ed6b23.
//
// Both views share one stage element (build() called once) and one footer door
// (`OPEN ASTRID →` to https://astrid.haus). activate()/deactivate() run or stop
// whichever tab is currently selected and park still under prefers-reduced-motion.

import { REDUCE } from './runtime.js';

const CLIPS = [
  { label: 'First light' },
  { label: 'Passing shapes' },
  { label: 'A quiet finish' },
];
const SEQUENCE_S = 28;
const TICKS = [[0, '0:00'], [10, '0:10'], [20, '0:20']];

const SCRIPT = [
  { kind: 'user',  prompt: '$', text: 'curl -fsSL https://astrid.haus/install | sh' },
  { kind: 'agent', glyph: '✓', text: 'Astrid is ready', spin: 760 },
  { kind: 'user',  prompt: '›', text: 'make a quiet 28-second light study' },
  { kind: 'agent', glyph: '·', text: 'generating anchor images', tool: 'qwen_image × 3', spin: 620 },
  { kind: 'agent', glyph: '·', text: 'animating the anchors', tool: 'animated_video × 3', spin: 620 },
  { kind: 'agent', glyph: '✓', text: 'timeline ready on astrid.haus', spin: 380 },
];

const CHAR_MS = 21;
const LINE_GAP_MS = 260;
const FIRST_LINE_GAP_MS = 70;
const TYPED_HOLD_MS = 240;
const SPIN_MS = 420;
const HOLD_MS = 2500;
const FADE_MS = 360;

let stageEl = null;
let appPaneEl = null;
let agentPaneEl = null;
let tabButtons = [];
let bodyEl = null;
let feedEl = null;

let activeTab = 'app';
let cardActive = false;

// Agent terminal playback state
let curTxt = null;
let curCursor = null;
let agentRunning = false;
let agentToken = 0;
let agentTimer = null;

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function cursorEl() {
  return el('span', 'ast-cursor');
}

function follow(instant) {
  if (!bodyEl) return;
  const top = bodyEl.scrollHeight;
  if (instant || REDUCE.matches) bodyEl.scrollTop = top;
  else bodyEl.scrollTo({ top, behavior: 'smooth' });
}

function clearAgent() {
  if (!feedEl || !bodyEl) return;
  feedEl.classList.remove('ast-out');
  feedEl.textContent = '';
  bodyEl.scrollTop = 0;
  curTxt = null;
  curCursor = null;
}

function startUser(item) {
  const line = el('div', 'ast-line ast-user on');
  const gutter = el('span', 'ast-gutter', item.prompt);
  curTxt = el('span', 'ast-text');
  curCursor = cursorEl();
  line.append(gutter, curTxt, curCursor);
  feedEl.appendChild(line);
  follow();
}

function typeChar(ch) {
  if (!curTxt) return;
  curTxt.textContent += ch;
  follow();
}

function endUser() {
  if (curCursor) curCursor.remove();
  curCursor = null;
  curTxt = null;
}

function addAgent(item) {
  const line = el('div', 'ast-line ast-agent');
  const glyph = el('span', 'ast-gutter ast-glyph ast-spin');
  const text = el('span', 'ast-text', item.text);
  line.append(glyph, text);
  if (item.tool) line.append(el('span', 'ast-tool', item.tool));
  feedEl.appendChild(line);
  requestAnimationFrame(() => line.classList.add('on'));
  follow();
}

function settleAgentLine(item) {
  const glyph = feedEl?.lastElementChild?.querySelector('.ast-glyph');
  if (!glyph) return;
  glyph.classList.remove('ast-spin');
  glyph.textContent = item.glyph;
  follow();
}

function addIdlePrompt() {
  const line = el('div', 'ast-line ast-user on');
  curCursor = cursorEl();
  line.append(el('span', 'ast-gutter', '›'), curCursor);
  feedEl.appendChild(line);
  follow();
}

function settleAgent() {
  clearAgent();
  for (const item of SCRIPT) {
    if (item.kind === 'user') {
      const line = el('div', 'ast-line ast-user on');
      line.append(el('span', 'ast-gutter', item.prompt), el('span', 'ast-text', item.text));
      feedEl.appendChild(line);
    } else {
      const line = el('div', 'ast-line ast-agent on');
      line.append(el('span', 'ast-gutter ast-glyph', item.glyph), el('span', 'ast-text', item.text));
      if (item.tool) line.append(el('span', 'ast-tool', item.tool));
      feedEl.appendChild(line);
    }
  }
  addIdlePrompt();
  follow(true);
}

function buildScript(quickStart) {
  const steps = [[0, clearAgent]];
  SCRIPT.forEach((item, index) => {
    const gap = index === 0 && quickStart ? FIRST_LINE_GAP_MS : LINE_GAP_MS;
    if (item.kind === 'user') {
      steps.push([gap, () => startUser(item)]);
      for (const ch of item.text) steps.push([CHAR_MS, () => typeChar(ch)]);
      steps.push([TYPED_HOLD_MS, endUser]);
    } else {
      steps.push([gap, () => addAgent(item)]);
      steps.push([item.spin ?? SPIN_MS, () => settleAgentLine(item)]);
    }
  });
  steps.push([LINE_GAP_MS, addIdlePrompt]);
  steps.push([HOLD_MS, () => feedEl.classList.add('ast-out')]);
  steps.push([FADE_MS, () => {}]);
  return steps;
}

function playAgent(steps, i = 0) {
  if (!agentRunning) return;
  if (i >= steps.length) {
    playAgent(buildScript(false), 0);
    return;
  }
  const t = agentToken;
  const [ms, fn] = steps[i];
  agentTimer = setTimeout(() => {
    if (t !== agentToken) return;
    fn();
    playAgent(steps, i + 1);
  }, ms);
}

function startAgent(quickStart = false) {
  if (REDUCE.matches) {
    settleAgent();
    return;
  }
  if (agentRunning) return;
  agentRunning = true;
  agentToken++;
  clearAgent();
  playAgent(buildScript(quickStart), 0);
}

function stopAgent({ reset = true } = {}) {
  agentRunning = false;
  agentToken++;
  if (agentTimer) {
    clearTimeout(agentTimer);
    agentTimer = null;
  }
  if (reset) {
    if (REDUCE.matches) settleAgent();
    else clearAgent();
  }
}

function syncActiveMotion(quickAgentStart = false) {
  if (!stageEl) return;
  if (!cardActive || REDUCE.matches) {
    stageEl.classList.remove('ap-live');
    stopAgent({ reset: !REDUCE.matches });
    if (REDUCE.matches) settleAgent();
    return;
  }
  if (activeTab === 'app') {
    stopAgent({ reset: true });
    stageEl.classList.add('ap-live');
  } else {
    stageEl.classList.remove('ap-live');
    startAgent(quickAgentStart);
  }
}

function selectTab(nextTab, { focus = false } = {}) {
  if (nextTab !== 'app' && nextTab !== 'agent') return;
  const changed = activeTab !== nextTab;
  activeTab = nextTab;

  for (const btn of tabButtons) {
    const on = btn.dataset.tab === activeTab;
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    if (focus && on) btn.focus();
  }

  if (appPaneEl) {
    appPaneEl.hidden = activeTab !== 'app';
    appPaneEl.classList.toggle('is-on', activeTab === 'app');
  }
  if (agentPaneEl) {
    agentPaneEl.hidden = activeTab !== 'agent';
    agentPaneEl.classList.toggle('is-on', activeTab === 'agent');
  }

  if (stageEl) stageEl.dataset.mode = activeTab;
  if (changed) syncActiveMotion(true);
}

export default {
  build(stage, content) {
    stageEl = stage;
    stage.classList.add('ap');
    stage.dataset.mode = 'app';

    // Shared top chrome bar: window dots + wordmark on left, tactile
    // `App | Agent` segmented control anchored in the top-right corner.
    const bar = el('div', 'ap-bar');
    const meta = el('div', 'ap-bar-meta');
    meta.setAttribute('aria-hidden', 'true');
    const dots = el('span', 'ast-dots');
    for (let i = 0; i < 3; i++) dots.appendChild(el('span', 'ast-dot'));
    meta.append(dots, el('span', 'ast-title', 'astrid'));

    const seg = el('div', 'ap-seg');
    seg.setAttribute('role', 'tablist');
    seg.setAttribute('aria-label', 'Astrid view');

    const tabs = [
      { id: 'app', label: 'App' },
      { id: 'agent', label: 'Agent' },
    ];
    tabButtons = tabs.map(({ id, label }) => {
      const btn = el('button', `ap-tab${id === 'app' ? ' is-on' : ''}`, label);
      btn.type = 'button';
      btn.id = `ap-tab-${id}`;
      btn.dataset.tab = id;
      btn.tabIndex = -1;   // popover-tier.js promotes button, a on pin
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', id === 'app' ? 'true' : 'false');
      btn.setAttribute('aria-controls', `ap-pane-${id}`);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectTab(id);
      });
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          selectTab(id === 'app' ? 'agent' : 'app', { focus: true });
        }
      });
      seg.appendChild(btn);
      return btn;
    });

    bar.append(meta, seg);

    // Fixed-height view bay: both views occupy the exact same geometry so
    // toggling never shifts the popover or triggers a resize jump.
    const views = el('div', 'ap-views');

    // ---- App view: miniaturized Astrid video editor ----
    appPaneEl = el('div', 'ap-view ap-view-app is-on');
    appPaneEl.id = 'ap-pane-app';
    appPaneEl.setAttribute('role', 'tabpanel');
    appPaneEl.setAttribute('aria-labelledby', 'ap-tab-app');

    const panel = el('div', 'ap-panel');
    panel.setAttribute('aria-hidden', 'true');

    const preview = el('div', 'ap-preview');
    const paper = el('div', 'ap-paper');
    paper.append(el('span', 'ap-block'), el('span', 'ap-sphere'));
    preview.append(paper);

    const tl = el('div', 'ap-tl');

    const ruler = el('div', 'ap-ruler');
    const scale = el('div', 'ap-scale');
    for (const [sec, text] of TICKS) {
      const tick = el('span', 'ap-tick', text);
      tick.style.setProperty('--t', (sec / SEQUENCE_S).toFixed(4));
      scale.append(tick);
    }
    ruler.append(scale);

    const track = el('div', 'ap-track');
    track.append(el('span', 'ap-track-label', 'Light study'));
    const clips = el('div', 'ap-clips');
    CLIPS.forEach((c, i) => clips.append(el('div', `ap-clip ap-clip-${i + 1}`, c.label)));
    track.append(clips);

    const sweep = el('div', 'ap-sweep');
    sweep.append(el('span', 'ap-head'));

    tl.append(ruler, track, sweep);
    panel.append(preview, tl);
    appPaneEl.appendChild(panel);

    // ---- Agent view: miniaturized Astrid terminal transcript ----
    agentPaneEl = el('div', 'ap-view ap-view-agent');
    agentPaneEl.id = 'ap-pane-agent';
    agentPaneEl.setAttribute('role', 'tabpanel');
    agentPaneEl.setAttribute('aria-labelledby', 'ap-tab-agent');
    agentPaneEl.hidden = true;

    bodyEl = el('div', 'ast-body');
    bodyEl.setAttribute('aria-hidden', 'true');
    feedEl = el('div', 'ast-feed');
    bodyEl.appendChild(feedEl);
    agentPaneEl.appendChild(bodyEl);

    views.append(appPaneEl, agentPaneEl);

    // Shared footer door — primary website link always accessible on both views
    const link = content.card.link;
    const door = document.createElement('a');
    door.className = 'ap-door card-door card-cta';
    door.href = link.href;
    door.target = '_blank';
    door.rel = 'noopener noreferrer';
    door.tabIndex = -1;   // popover-tier.js promotes controls to tabbable on pin
    door.textContent = `${link.label.toUpperCase()} →`;

    stage.append(bar, views, door);
    settleAgent();   // parked on the finished transcript until activated
  },

  activate() {
    cardActive = true;
    syncActiveMotion(false);
  },

  deactivate() {
    cardActive = false;
    if (stageEl) stageEl.classList.remove('ap-live');
    stopAgent({ reset: !REDUCE.matches });
  },
};
