import assert from 'node:assert/strict';
import test from 'node:test';
import { CONTENT } from '../content/content.js';
import { contributorUpdates } from '../journey/contributor-updates.js';
import { createCardTier } from '../journey/ui/card-tier.js';
import { createLabelPolicies } from '../journey/ui/label-policies.js';
import { ownerOf, releaseInput } from '../journey/ownership.js';
import { installVendorResolver } from '../tools/render-report-lib.mjs';
import { imageLoader, makeFakeLeg, makeFakePalette, makeFakeSubstrate } from '../tools/test-portrait-harness.mjs';

installVendorResolver();
const { buildPortraitField } = await import('../journey/chapters/owned/portraits.js');

function element() {
  const classes = new Set(), attrs = new Map(), children = [];
  return {
    children, style: {}, isConnected: true,
    set textContent(value) { this.text = value; children.length = 0; },
    appendChild(child) { children.push(child); },
    prepend(child) { children.unshift(child); },
    querySelector(selector) { return children.find(child => '#' + child.id === selector); },
    setAttribute(name, value) { attrs.set(name, value); },
    getAttribute(name) { return attrs.get(name); },
    removeAttribute(name) { attrs.delete(name); },
    classList: {
      contains: key => classes.has(key), toggle: (key, on) => on ? classes.add(key) : classes.delete(key),
      add: key => classes.add(key), remove: key => classes.delete(key),
    },
  };
}

test('a sheet retarget cancels the previous drag and any delayed dismissal', t => {
  t.mock.method(document, 'createElement', element);
  const shell = { card: element(), grip: element(), close: { focus() {} }, body: element() };
  shell.card.getBoundingClientRect = () => ({ height: 240 });
  const timers = new Set(), events = {}, dismissed = [];
  const clear = clearTimeout;
  t.mock.method(globalThis, 'clearTimeout', id => { if (!timers.delete(id)) clear(id); });
  const tier = createCardTier({
    shell, hotspots: [], reduceMotion: { matches: false }, sheetQuery: { matches: true },
    owner: {
      listen(target, key, fn) { if (target === shell.grip) events[key] = fn; },
      timer(fn) { timers.add(fn); return fn; },
    },
    place() {}, announce() {}, onClose() { dismissed.push(tier.nodeId()); },
    hotState: { disarm() {} }, focusReturn: { remember() {} },
    selection: { reveal() {}, setCommitted() {} },
  });
  t.after(() => releaseInput(shell.card));
  const mount = i => tier.mount(CONTENT.contributors[i].id, { pinned: true, trigger: {} });
  const fire = (type, clientY) => events[type]({ pointerId: 7, clientY, preventDefault() {} });
  const drag = () => { fire('pointerdown', 0); fire('pointermove', 120); };
  const flush = () => { for (const fn of timers) { timers.delete(fn); fn(); } };
  mount(0);
  drag();
  fire('pointerup', 120);
  mount(1);
  flush();
  assert.deepEqual(dismissed, [], 'an old release cannot close the next profile');
  drag();
  mount(2);
  fire('pointermove', 140);
  fire('pointerup', 140);
  flush();
  assert.equal(shell.card.style.transform, '');
  assert.deepEqual(dismissed, [], 'the old pointer cannot drag the new sheet');
  drag();
  fire('pointerup', 120);
  flush();
  assert.deepEqual(dismissed, [CONTENT.contributors[2].id]);
});

test('a late photo deal and a promoted remix refresh chips and open cards only at publication', async t => {
  const previous = CONTENT.contributors;
  const rows = CONTENT.contributors = structuredClone(previous);
  const original = document.createElement;
  document.createElement = tag => tag === 'canvas' ? original(tag) : element();
  document.getElementById = () => ({});
  imageLoader.mode = 'hang';
  t.after(() => {
    CONTENT.contributors = previous;
    document.createElement = original;
    delete document.getElementById;
    imageLoader.mode = 'success';
  });
  const field = buildPortraitField({
    contributors: rows, nodeCount: rows.length, leg: makeFakeLeg(),
    palette: makeFakePalette(), substrate: makeFakeSubstrate(), exposure: 1, photosEnabled: true,
  });
  t.after(() => field.dispose());
  const label = row => row.name + ' · ' + row.role;
  const hotspots = rows.map(({ id }) => ({ id, chapter: 'owned', btn: element() }));
  const visibility = { labelPolicy(id) {
    return { label: label(rows.find(row => row.id === id)), chip: 'none' };
  } };
  const policies = createLabelPolicies({ hotspots, chapters: { owned: { visibility } } });
  for (const h of hotspots) policies.register(h);
  policies.resolve();

  const shell = { card: element(), grip: element(), close: element(), body: element() };
  let entries = 0, focus = 0, changes = 0;
  shell.close.focus = () => { focus++; };
  const sheetQuery = { matches: false };
  const tier = createCardTier({
    shell, hotspots, reduceMotion: { matches: true }, sheetQuery,
    owner: { listen() {}, timer() { entries++; } }, place() {},
    hotState: { disarm() {} }, focusReturn: { remember() {} },
    selection: { reveal() {}, setCommitted() {} },
  });
  t.after(() => releaseInput(shell.card));
  contributorUpdates(rows).addEventListener('change', () => {
    changes++;
    policies.refreshContributors(rows);
    tier.refreshContributor();
  });
  const checkCard = () => {
    const [heading, tag, body] = shell.body.children;
    assert.equal(heading.text, rows[0].name);
    assert.equal(tag.text, rows[0].role);
    assert.equal(body.text, rows[0].blurb);
    if (rows[0].avatar) {
      const { url, col, row, cols, rows: count } = rows[0].avatar;
      const avatar = heading.children[0].style;
      assert.equal(avatar.backgroundImage, `url("${url}")`);
      assert.equal(avatar.backgroundPosition, `${col / (cols - 1) * 100}% ${row / (count - 1) * 100}%`);
    }
    for (const [i, h] of hotspots.entries()) assert.equal(h.btn.getAttribute('aria-label'), label(rows[i]));
  };
  const first = hotspots[0];
  tier.mount(first.id, { pinned: false });
  checkCard();
  imageLoader.images.at(-1).onload();
  assert.ok(await field.photosReady);
  assert.equal(changes, 1);
  checkCard();
  assert.equal(first.btn.getAttribute('aria-describedby'), 'j-card-d0 j-card-d1');
  assert.equal(tier.isPinned(), false);
  sheetQuery.matches = true;
  tier.mount(first.id, { pinned: true, trigger: first.btn });
  shell.card.classList.add('dragging');
  shell.card.style.transform = 'translateY(22px)';
  field.prepareRemix();
  field.remix();
  field.tickSwap(.5);
  assert.equal(changes, 1);
  checkCard();
  field.tickSwap(1);
  assert.equal(changes, 2);
  checkCard();
  assert.equal(tier.isPinned(), true);
  assert.equal(ownerOf(shell.card).modal, true);
  assert.equal(shell.card.getAttribute('aria-labelledby'), 'j-card-h');
  assert.ok(shell.card.classList.contains('dragging'));
  assert.equal(shell.card.style.transform, 'translateY(22px)');
  assert.equal(entries, 1);
  assert.equal(focus, 1);
});
