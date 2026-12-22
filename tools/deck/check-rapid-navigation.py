"""Exercise the real deck on Chromium. Requires playwright and Pillow.

Run python3 serve.py, then python3 tools/deck/check-rapid-navigation.py.
Use --cycles 1 for a quicker check. Portrait uses touch emulation, not iOS.
"""
import argparse
import io
import json
import os
import shutil
import time
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright


def find_chromium():
    # CHROMIUM_PATH / CHROME_PATH win; then this machine's PATH; then the macOS
    # bundle, so the script still runs on a Mac that sets no environment.
    for name in ('CHROMIUM_PATH', 'CHROME_PATH'):
        path = os.environ.get(name)
        if path and Path(path).exists():
            return path
    for name in ('chromium', 'chromium-browser', 'google-chrome-stable', 'google-chrome'):
        found = shutil.which(name)
        if found:
            return found
    mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    return mac if Path(mac).exists() else None


# The deck's rapid-input window (mycelial/index.html BURST_MS). A step inside it
# snapshots; a step after it plays a paced animated replacement.
BURST_MS = 450

# Capture the destination on each input, even when a later key would hide a
# missed reversal. Measure from delivery to avoid counting test runner delays.
OBSERVER = """() => {
  window.probe = { errors: [], clicks: [], ends: [] };
  for (const type of ['deck-failure', 'deck-watchdog', 'deck-scene-fault'])
    addEventListener(type, e => probe.errors.push([type, e.detail]));
  addEventListener('deck-transaction', e => {
    if (e.detail.reason === 'recover') probe.errors.push(['recovery', e.detail]);
    if (e.detail.reason === 'finish') probe.ends.push([deckNav.generation, performance.now()]);
  });
  const input = e => {
    if (e.type === 'click' ? !e.target.closest('#prevBtn,#nextBtn') :
        !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    probe.clicks.push(performance.now());
  };
  addEventListener('keydown', input, true);
  addEventListener('click', input, true);
}"""

STATE = """() => {
  const active = document.querySelectorAll('.slide.on');
  const current = active[0];
  return { slide: [...document.querySelectorAll('.slide')].indexOf(current) + 1,
    count: active.length, hash: location.hash, saved: history.state.deckSlide,
    snapped: deckNav.superseded, errors: probe.errors,
    masked: !!current.querySelector('.dt-copy-hidden,.dt-copy-overlay,.vc-spreading,.gap-spreading,.as-spreading,.fw-spreading,.st-spreading'),
    artifacts: document.querySelectorAll('.gp-run,.ac-seed,.as-core-flight').length,
    editor: !!current.querySelector('.as-msg') && !!current.querySelector('.as-clip.is-ready') };
}"""

# Slide 6's open desktop card intentionally replaces one of its five flags.
# Check the actual planes instead. The last three slides share one canvas.
PAINT = """() => {
  const active = document.querySelector('.slide.on');
  const visible = el => {
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height || box.bottom <= 0 || box.top >= innerHeight ||
        box.left >= innerWidth || box.right <= 0) return false;
    if (el.tagName === 'CANVAS' && (el.width <= 1 || el.height <= 1)) return false;
    for (let node = el; node; node = node.parentElement) {
      const css = getComputedStyle(node);
      if (css.visibility !== 'visible' || css.display === 'none' || +css.opacity < .1) return false;
    }
    return true;
  };
  // Slide 2 (index 1) parks the legacy field canvas at 1x1 once settled; what
  // it actually shows then is the live workflow ring, which is .wf-ready.
  const scene = ['.vc-tile', '.workflow-box.wf-ready', '.gp-dot', '.ac canvas', '.as-panel',
    '.st-plane', '.pa-canvas', '.fl canvas', '.fw-canvas', '.fw-canvas', '.fw-canvas'][deckNav.to];
  const layers = [...document.querySelectorAll(scene)];
  const count = layers.filter(visible).length;
  return { scene, count, heading: visible(active.querySelector('h1')),
    settled: active.matches('[data-settled]:not([inert])'), overview: !!document.querySelector('#overview.on'),
    canvas: (() => { const c = active.querySelector('.ff-canvas'); return c ? [c.width, c.height] : null; })(),
    stale: document.querySelectorAll('[data-deck-present], [data-deck-failed], .dt-copy-overlay, ' +
      '.slide.on :is(.dt-copy-hidden,.vc-spreading,.gap-spreading,.as-spreading,.fw-spreading,.st-spreading)').length };
}"""


def heading_pixels(page):
    # A fully transparent radial text fill still has a nonempty DOM bounding box.
    # Count light ink in the actual title area against the dark network.
    box = page.locator('.slide.on .split > :first-child h1').first.bounding_box()
    assert box, 'missing heading box'
    image = Image.open(io.BytesIO(page.screenshot(clip=box))).convert('L')
    return sum(image.histogram()[160:])


def run(browser, options, phone):
    viewport = dict(width=390, height=844) if phone else dict(width=1440, height=900)
    page = browser.new_page(viewport=viewport, is_mobile=phone, has_touch=phone)
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(f'({OBSERVER})()')
    count, timings = 0, []
    device = 'portrait' if phone else 'desktop'

    def check(n, hash=None):
        # The deck never writes a position fragment: an inbound #N (or a step)
        # navigates, then is consumed so the URL bar stays clean. history.state
        # carries the position, so reload and Back/Forward still land on n.
        want = hash if hash is not None else ''
        state = page.evaluate(STATE)
        assert not errors and not state['errors'], (errors, state)
        assert (state['slide'], state['count'], state['saved']) == (n, 1, n), (n, state)
        assert state['hash'] == want, (n, state, want)
        if state['snapped']:
            assert not state['masked'] and not state['artifacts'], (n, state)
            assert n != 5 or state['editor'], ('interrupted visit has an empty editor', state)

    def go(n):
        page.evaluate("n => location.hash = '#' + n", n)
        page.wait_for_function('n => deckNav.to + 1 === n && deckNav.terminal', arg=n)
        check(n, '')

    def step(n, direction, buttons=False):
        nonlocal count
        if buttons:
            box = page.locator('#nextBtn' if direction > 0 else '#prevBtn').bounding_box()
            click = page.touchscreen.tap if phone else page.mouse.click
            click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
        else:
            page.keyboard.press('ArrowRight' if direction > 0 else 'ArrowLeft')
        count += 1
        check(n + direction)
        return n + direction

    def endpoint(n, fast=False, pixels=False):
        page.wait_for_function('n => deckNav.to + 1 === n && deckNav.terminal', arg=n, timeout=6000)
        if fast:
            ms = page.evaluate("""() => {
              const end = probe.ends.find(([g]) => g === deckNav.generation);
              return end && Math.round(end[1] - probe.clicks.at(-1));
            }""")
            assert ms is not None and 0 <= ms < 1000, (n, 'slow interrupted turn', ms)
            timings.append(ms)
        # Allow outgoing CSS fades and an extra frame for stale writers.
        page.wait_for_timeout(650)
        check(n)
        state = page.evaluate(PAINT)
        assert state['settled'] and state['heading'] and not state['stale'] and not state['overview'], (n, state)
        assert state['count'] >= {5: 2, 6: 5}.get(n, 1), (n, state)
        if n == 2:
            # Settled slide 2 shows the workflow ring; the legacy field canvas is
            # parked at 1x1, and the scene count above already reads the ring.
            assert state['canvas'] == [1, 1], (n, 'field canvas must be parked', state)
        if pixels:
            ink = heading_pixels(page)
            assert ink > 100, (n, 'insufficient heading pixels', ink)

    def cadence():
        # A step taken after the 450 ms burst window, with the previous turn
        # still running, must play a paced animated replacement — never a snap.
        # The 7→8 leg holds the longest turn, so the pause always lands mid-flight.
        held = {}
        for delay in (600, 1000, 1500):
            go(7)
            step(7, 1)
            assert page.evaluate('!deckNav.terminal'), (delay, 'the 7→8 turn already finished')
            page.wait_for_timeout(delay)
            held[delay] = page.evaluate('!deckNav.terminal')
            assert held[delay], (delay, 'the turn did not stay active for the pause')
            step(8, 1)
            assert page.evaluate('deckNav.superseded') is False, (delay, 'paced step snapped')
            assert not page.evaluate("document.documentElement.hasAttribute('data-deck-snap')"), \
                (delay, 'paced step set data-deck-snap')
            page.wait_for_timeout(250)
            assert page.evaluate('!deckNav.terminal'), (delay, 'paced replacement finished instantly')
            endpoint(9)
        # A burst stepped 125 ms apart must snap through rather than re-animate,
        # and settle with no recovery. Pacing it in-page measures the deck's own
        # clock, not the harness's round-trip latency: the first fresh turn is
        # paced, and every step the deck sees inside the window must snap.
        go(1)
        snaps = page.evaluate("""async () => {
          const next = document.getElementById('nextBtn'), out = [];
          let last = performance.now();
          for (let k = 0; k < 6; k++) {
            if (k) await new Promise((resolve) => setTimeout(resolve, 125));
            const at = performance.now();
            next.click();
            out.push({ to: deckNav.to + 1, superseded: deckNav.superseded, gap: at - last });
            last = at;
          }
          return out;
        }""")
        assert [s['to'] for s in snaps] == [2, 3, 4, 5, 6, 7], snaps
        assert snaps[0]['superseded'] is False, ('a fresh turn is paced', snaps)
        assert all(s['superseded'] for s in snaps[1:] if s['gap'] < BURST_MS), \
            ('a step inside the 450 ms window must snap', snaps)
        assert snaps[-1]['gap'] < BURST_MS and snaps[-1]['superseded'] is True, \
            ('the burst must still be snapping at its end', snaps)
        endpoint(7, fast=True)
        return held


    try:
        # A normal reverse should show the incoming title while the illustration moves.
        page.goto(options.url + '#7')
        page.wait_for_function('window.deckNav?.terminal')
        step(7, -1, buttons=True)
        page.wait_for_timeout(850)
        assert page.evaluate('!deckNav.terminal'), 'the reverse animation was skipped'
        ink = heading_pixels(page)
        assert ink > 100, ('7→6 heading missing during handoff', ink)
        endpoint(6, pixels=True)

        # Interrupt the opening without waiting for its intro.
        page.goto(options.url)
        page.wait_for_function('window.deckNav?.intro')
        step(1, 1)
        step(2, -1)
        endpoint(1, fast=True, pixels=True)

        # Include both directions through the editor, an interrupted wheel
        # morph, and a return to each remaining picture after a reversal.
        paths = [(5, [1, -1, 1, -1]), (5, [1, 1, -1, -1]), (3, [1, 1]),
                 (5, [-1, 1]), (9, [1, 1, -1, -1]), (7, [-1, 1])]
        paths.extend((n, [1, -1]) for n in (2, 3, 4, 8, 10))
        for start, path in paths:
            go(start)
            n = start
            for direction in path:
                t0 = time.monotonic()
                n = step(n, direction, buttons=True)
                rem = int(125 - (time.monotonic() - t0) * 1000)
                if rem > 0:
                    page.wait_for_timeout(rem)
            endpoint(n, fast=n < 9, pixels=True)

        go(5)
        step(5, 1)
        page.keyboard.press('o')
        page.wait_for_selector('#overview.on')
        step(6, -1)
        page.set_viewport_size(dict(width=viewport['width'] + 10, height=viewport['height']))
        endpoint(5, pixels=True)

        held = cadence()

        go(1)
        n = 1
        for cycle in range(options.cycles):
            for direction in [1, -1]:
                for _ in range(10):
                    n = step(n, direction)
                endpoint(n, pixels=cycle == 0)
        print(json.dumps(dict(device=device, inputs=count, interruptedFinishMs=timings,
                              reverseHeadingPixels=ink, pacedTurnHeld=held)), flush=True)
    except Exception:
        print(device, page.evaluate(STATE), errors, flush=True)
        page.screenshot(path=str(options.out / f'rapid-failure-{device}.png'))
        raise
    finally:
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:8137/mycelial/index.html')
    parser.add_argument('--chromium', default=find_chromium())
    parser.add_argument('--cycles', type=int, default=5)
    parser.add_argument('--out', type=Path, default=Path('/tmp/mycelial-rapid'))
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        chrome = playwright.chromium.launch(executable_path=args.chromium)
        try:
            for mobile in [False, True]:
                run(chrome, args, mobile)
        finally:
            chrome.close()
