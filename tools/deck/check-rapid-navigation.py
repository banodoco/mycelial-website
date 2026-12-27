"""Exercise the real deck on Chromium. Requires playwright and Pillow.

Run python3 serve.py, then python3 tools/deck/check-rapid-navigation.py.
Use --cycles 1 for a quicker check. Portrait uses touch emulation, not iOS.
"""
import argparse
import io
import json
import shutil
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright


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
    masked: !!current.querySelector('.dt-copy-hidden,.dt-copy-overlay,.vc-spreading,.gap-spreading,.as-spreading,.fw-spreading'),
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
  const scene = ['.vc-tile', '.workflow-box.wf-ready', '.gp-dot', '.ac canvas', '.as-panel',
    '.st-plane', '.pa-canvas', '.fl canvas', '.fw-canvas', '.fw-canvas', '.fw-canvas'][deckNav.to];
  const layers = [...document.querySelectorAll(scene)];
  const count = layers.filter(visible).length;
  return { scene, count, heading: visible(active.querySelector('h1')),
    settled: active.matches('[data-settled]:not([inert])'), overview: !!document.querySelector('#overview.on'),
    stale: document.querySelectorAll('[data-deck-present], [data-deck-failed], .dt-copy-overlay, ' +
      '.slide.on :is(.dt-copy-hidden,.vc-spreading,.gap-spreading,.as-spreading,.fw-spreading)').length };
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

    def check(n, deep_link=False):
        state = page.evaluate(STATE)
        assert not errors and not state['errors'], (errors, state)
        # A return to the opening clears the fragment. An explicit #1 link stays intact.
        fragment = f'#{n}' if n != 1 or deep_link else ''
        assert (state['slide'], state['count'], state['saved'], state['hash']) == (n, 1, n, fragment), (n, state)
        if state['snapped']:
            assert not state['masked'] and not state['artifacts'], (n, state)
            assert n != 5 or state['editor'], ('interrupted visit has an empty editor', state)

    def go(n):
        page.evaluate("n => location.hash = '#' + n", n)
        page.wait_for_function('n => deckNav.to + 1 === n && deckNav.terminal', arg=n)
        check(n, deep_link=True)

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
        if pixels:
            ink = heading_pixels(page)
            assert ink > 100, (n, 'insufficient heading pixels', ink)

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
                n = step(n, direction, buttons=True)
                page.wait_for_timeout(125)
            endpoint(n, fast=n < 9, pixels=True)

        go(5)
        step(5, 1)
        page.keyboard.press('o')
        page.wait_for_selector('#overview.on')
        step(6, -1)
        page.set_viewport_size(dict(width=viewport['width'] + 10, height=viewport['height']))
        endpoint(5, pixels=True)

        go(1)
        n = 1
        for cycle in range(options.cycles):
            for direction in [1, -1]:
                for _ in range(10):
                    n = step(n, direction)
                endpoint(n, pixels=cycle == 0)
        print(json.dumps(dict(device=device, inputs=count, interruptedFinishMs=timings,
                              reverseHeadingPixels=ink)), flush=True)
    except Exception:
        print(device, page.evaluate(STATE), errors, flush=True)
        page.screenshot(path=str(options.out / f'rapid-failure-{device}.png'))
        raise
    finally:
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:8137/mycelial/index.html')
    parser.add_argument('--chromium', default=shutil.which('chromium'))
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
