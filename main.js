// main.js — THE page entry (M5 shell step: index.html is markup + this one
// module). Everything that lived in index.html's two inline <script type=
// "module"> blocks is here, in the order it ran: the hero scene init
// (responsive compositions, callout trackers, QA params), then the journey
// bootstrap (input policy, delayed boot, intro fast-forward wiring). The
// old DOM input shield is GONE — replaced by the organism's input-policy
// API (organism.js setInputPolicy, item 6); the intro fast-forward's local
// time transform lives in organism/intro.js accelerate(), and this file
// merely wires its trigger events. Styles moved to hero.css +
// journey/site.css. Zero behaviour change intended anywhere in this move.

import { CAPTURE, NOINTRO, INTROAT, HL, LIT, BODY_SERIF, NOWARM } from './flags.js';
import { visibleViewport, visibleSize } from './visible-viewport.js';
/* THREE.JS IS NO LONGER IN THIS FILE'S STATIC GRAPH (Lane B, 2B), and the
   three lines below are what used to put it there. Measured: the eager
   graph behind main.js was 1,796,214 bytes, of which 1,304,820 is
   three.module.js — and the module body could not run until all of it had
   arrived and evaluated. Everything this file wires for the visitor waited
   behind that: the error channel, the skip link, the reduced-motion style
   suppression, the ?introat hook, and the logo's capture-phase click, which
   is the one hero control index.html's own entry barrier does not already
   hold a press for. What remains static is ~60 KB of leaves.

   REMOVING organism.js ALONE WOULD HAVE BOUGHT 15.8% AND NOTHING ELSE:
   lens.js and baked.js each carry `import * as THREE from 'three'` of their
   own, so the 1.27 MB came straight back. All three had to move together or
   none of them was worth moving.

   WHAT IT COSTS, MEASURED, BECAUSE A SPLIT IS NOT FREE. A dynamic import is
   invisible to the preload scanner, so the heavy roots are now discovered
   when this body runs rather than when this file is parsed. On a 6x CPU /
   2 Mbps cold load that puts the mushroom about a second later on a
   fifty-six second load, and the page's own listeners about fifty-three
   seconds earlier. Both numbers are in the lane's evidence.

   MODULEPRELOAD WAS TRIED AND REJECTED, twice, and the reason is worth
   leaving here so nobody re-adds it as an obvious win. Hints for three.js
   and the organism restore the parallel fetch — and cost NINE SECONDS of
   first paint at 400 kbps, because a preload hint outranks nothing and this
   page's three render-blocking stylesheets are 330 KB. `fetchpriority=low`
   on the same hints still cost six. Bandwidth at the bottom of the range is
   not a scheduling problem and cannot be hinted away: the CSS has to land
   before anything is on screen at all.

   The baked-geometry fetch still starts the moment its module evaluates,
   which is now here rather than during import resolution; it keeps its
   runway before the chapter builds could want it, and is awaited (bounded)
   in journey/boot/handoff.js's loadJourney, which is handed the promise
   rather than starting its own — see the note in its header.

   The journey's film grade (journey/lens.js) is created at scene init
   rather than at journey boot — see THE GRADE IS ON FROM THE FIRST FRAME
   below. */
window.__macroEntry?.startupProgress?.();
/* ── ROUND 1 TUNING (Astra) ───────────────────────────────────────────
   ONE read of the URL, shared by everything downstream: the macro
   first-paint entry (`__macroEntry.configure`, before the heavy graph is
   even fetched), the scene's desktop composition truck, the growth
   schedule the intro and the audio both follow, and the two stylesheet
   variables the ambient spill centre and the macro callout delays read.
   `?tune=1` only ENABLES the HUD — the values it edits ARE these defaults,
   so a tuned visit and an ordinary one run the same code path.
   Skip/freeze flags are NOT touched here: ?tune=1 must never imply
   ?nointro, ?capture or ?introat. */
const T = getTuning();
window.__macroEntry?.configure?.(T, desktopShift);
/* MAY AN EXIT DESTROY THE FIRST-PAINT ENTRY? (V1/V7; see PARK / DISPOSE in
   organism/macro-entry.js.) The ONLY thing that knows is the URL, and the
   page reads it once, here, before the entry's flight is even half over:
   `?tune=1` puts a SCRUBBER over that flight, so the entry must PARKE on every
   exit — a retirement would zero the six canvases the panel still has to drag
   t = 0 back into. A bare `/` has no such reader and retires for real. This
   used to be answered by a probe the panel installed on the entry
   (`setExitProbe`) and read back at each exit; one boolean set from the one
   authority is the same decision with no second source to disagree with. */
window.__macroEntry?.setRetainOnExit?.(T.enabled);
/* The hero entry choreography's own length, declared HERE because three
   readers above and below depend on it: the ?introat freeze maps 0..1 onto
   it, the scene is built with it, and the bare-path #macro-entry backstop
   below retires the entry on it. It sat beside `introAt` until 2026-12-20,
   when the backstop's `else` branch — which runs in the same module body —
   read it before that line and threw `Cannot access 'INTRO_S' before
   initialization`, taking the whole boot with it. */
const INTRO_S = heroSpores.mode === 'macro' ? T.growthDur : 5.025;

/* ── ?tune=1 — THE PANEL IS MOUNTED HERE, BEFORE THE SCENE EXISTS ─────
   The mount used to sit at the foot of this file, AFTER the scene graph
   had been fetched, parsed and constructed. That is the wrong side of a
   replay: every Replay Intro destroys the document, and the replacement
   panel then waited on the whole boot before it could reappear — which
   reads as the HUD having been lost. Mounting the module here, on the
   same read of the URL that produced T and before createScene, keeps the
   panel independent of WebGL readiness and of sceneApi's existence.

   Nothing here touches sceneApi, so the panel works before it exists;
   the live composition path arrives later as `previewShift` (assigned at
   the foot of this file, once applyHeroShift can see the scene). Until
   then previewShift is null and the callback is a no-op, which is
   exactly right: the composition sliders have no camera to move yet.

   A bare `/` still fetches none of this — the dynamic import is inside
   the T.enabled guard, so no module, style, element or listener exists
   unless ?tune=1 asked for it. */
let previewShift = null;
/* ── THE TRANSPORT (Astra R2, 2026-12-20) ─────────────────────────────
   The panel was written against a ONE-SHOT intro: its timing sliders edit
   the URL and Replay, because a duration cannot be applied to a scene that
   has already grown. The transport is the other half — not "run it again
   with different numbers" but "show me any instant of it", forward or
   backward — and that IS possible in place, because every sequence-owned
   clock is now a pure function of ONE position (Astra §2).

   THE CONTROLLER ITSELF LIVES IN journey/boot/tune-transport.js, for the
   same reason every other machine left this file: its own header carries the
   timeline, the evaluator and the transport semantics, and main.js's job
   here is only to hand it the owners it already holds — the scene handle,
   the entry, the live mode, and openingView(), the page's ONE opening solve.

   IT IS BUILT LAZILY, ONCE THE SCENE EXISTS (Astra §2.E "disabled until its
   complete evaluator is available"). The panel mounts at the top of this
   file, before createScene; until `tuneTransport.start()` runs it renders
   its inert state and cannot mutate an unavailable scene. Nothing here is
   built unless ?tune=1 asked for it. */
let tuneTransport = null;
let tuneHud = null;
let tuneTransportP = null;

/** Build and bind the tuning transport, once. Called after createScene and
 *  after the HUD has mounted; idempotent. THE MODULE IS FETCHED HERE, not at
 *  the top of the file: it is the ?tune=1 controller and a bare `/` must
 *  never parse it (V7). Both call sites (the HUD mount and the post-scene
 *  hook) share the one promise, so exactly one fetch and one build happen. */
function startTuneTransport() {
  if (!T.enabled || !sceneApi) return tuneTransport;
  if (tuneTransport) return tuneTransport;
  if (tuneTransportP) return tuneTransportP;
  tuneTransportP = import('./journey/boot/tune-transport.js').then(({ createTuneTransport }) => {
    tuneTransport = createTuneTransport({
      tuning: T,
      scene: () => sceneApi,
      entry: () => window.__macroEntry ?? null,
      mode: () => heroMode.resolve(),
      // The transport re-solves the opening camera on EVERY frame, so it must
      // read the LIVE composition — the same one a slider preview just wrote
      // (see liveTuning) — or its next frame takes the preview back.
      openingView: (mode, progress) => openingView(mode, progress),
      /* THE CAMERA'S OWNER, ASKED THE ONE WAY THIS PAGE ALREADY ASKS IT
         (Astra R2; audit §2.A). `sceneApi.releaseIntroCamera` is cleared the
         moment the journey takes the view — by the growth animator at the end
         of its climb, and by journey/director.js on the first chapter
         navigation. While it is non-null the intro (and therefore this
         transport) owns the camera; once it is null the director does, and a
         transport frame must re-state the specimen WITHOUT yanking the
         visitor back to Mission. */
      directorOwned: () => !sceneApi?.releaseIntroCamera,
      introSeconds: INTRO_S,
      hud: tuneHud,
      sound,
      // Every seek is a position, and a position that jumped is a frame whose
      // temporal history belongs to the old one — so the TAA history is
      // invalidated on a DISCONTINUOUS seek, exactly as a resize or a lost
      // context does (Astra §2.C "Temporal render history"). Playback is
      // continuous and takes no invalidation.
      invalidateHistory: () => sceneApi?.invalidateFrameHistory?.(),
    });
    // Bind the panel to the controller (it mounted before the scene existed),
    // then register the ONE advance callback on the scene's own frame loop.
    tuneHud?.bind?.(tuneTransport);
    tuneTransport?.start({ hud: tuneHud, addAnimator: sceneApi?.addAnimator });
    // The tuning-only inspection surface (§3): real rendered state, never a
    // copy of the requested inputs.
    window.__tuneInspect = () => tuneTransport?.inspect?.() ?? null;
    // The transport handle itself, for the same readers: the panel drives it
    // through its own buttons, and a QA probe (or a future panel) needs the
    // verbs rather than the numbers. ?tune=1 only, by construction.
    window.__tuneTransport = tuneTransport;
    return tuneTransport;
  }).catch(err => { console.warn('[tune]', err); return null; });
  return tuneTransportP;
}

if (T.enabled) {
  import('./journey/boot/tune-hud.js')
    .then(({ mountTuneHUD }) => {
      tuneHud = mountTuneHUD({
        tuning: T,
        transport: null, // bound below, once the scene exists
        onCompositionPreview: d => previewShift?.(d),
      });
      startTuneTransport();
    })
    .catch(err => console.warn('[tune]', err));
}
/* ── A BARE `/` RETIRES THE ENTRY ON EVERY EXIT IT CAN REACH (V7) ─────
   #macro-entry is a PRELOAD — a handful of painted depth planes that hold
   first paint while Three builds — not a layer of the page. Its flight runs
   `T.growthDur` AFTER the release, and organism/macro-entry.js only retires it
   on the way past the handoff (`grow`, driven by heroSpores.syncCamera) or on
   the pre-release shortcut (`strike`, wired inside the `sceneApi && !skipIntro`
   block below). So the one path that used to leave it mounted for the life of
   the visit is a scene that never arrived: a failed WebGL context, or a boot
   the visitor scrolled past.

   THE PAGE'S BACKSTOP IS NOW THE FAILURE ITSELF, NOT A STOPWATCH (Astra R2;
   audit B1 follow-on). A `setTimeout(INTRO_S * 1000 + 2000)` used to sit here
   guessing when an entry had outstayed its welcome — and it raced: on a slow
   load it fired while the scene was still arriving and retired an entry the
   handoff was about to hand off, and on a fast load it was dead weight. A
   failure is a fact the page can see, so it is where the retirement lives now:
   the scene's own `catch` below calls `window.__macroEntry.dismiss()`
   explicitly, and every successful path retires through the handoff as it
   always did. Zero timer, zero race. */

/** Publish the composition variables hero.css reads — the specimen-side
 *  spill centre and the macro growth's extra callout delay. Called on boot
 *  and on every settled resize; ?tune=1's composition sliders preview
 *  through the same function with a draft tuning (applyHeroShift below). */
function applyHeroVars(tuning) {
  const { width, height } = visibleSize();
  const shift = desktopShift(width, height, tuning);
  const style = document.documentElement.style;
  style.setProperty('--hero-left', (shift.x * 100).toFixed(3) + '%');
  style.setProperty('--hero-up', (shift.y * 100).toFixed(3) + '%');
  /* The hero COPY's own scale. One custom property, read only by `.hero h1`,
     `.hero .sub` and the hero cues — never by the logo or the nav rail, which
     are page chrome. At 1.00 every rule below computes as it did before. */
  style.setProperty('--hero-text-scale', String(Number.isFinite(tuning.heroTextScale)
    ? tuning.heroTextScale : 1));
  /* The callout entry delays are authored at the 5.775 s hero length; macro
     growth runs for T.growthDur, so the three delays shift by the difference
     (0 in every non-macro mode, where the lengths already agree). */
  style.setProperty('--growth-extra', heroSpores.mode === 'macro'
    ? Math.max(0, tuning.growthDur - 5.775).toFixed(3) + 's'
    : '0s');
}
applyHeroVars(T);
// Start alongside the scene imports. By the time the entire journey graph
// has loaded, a slow CPU can no longer finish a worker before Ownership is
// constructed. Neither the imports nor the pixels gate the first frame.
function startSilhouettes() {
  if (NOWARM || typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function') return null;
  let open = true;
  let take;
  Promise.all([import('./journey/chapters/owned/portraits.js'), import('./content/content.js')])
    .then(([portraits, content]) => {
      if (open) take = portraits.prepareBusts(content.CONTENT.contributors);
    }).catch(() => {}); // optional work, normal imports report any failures
  return seeds => {
    open = false;
    const consume = take;
    take = null;
    return consume?.(seeds);
  };
}
const takeBusts = startSilhouettes();
const organismModuleP = import('./organism/organism.js');
const lensModuleP = import('./journey/lens.js').catch(err => {
  console.error('[glowshroom] lens failed to load', err);
  return null;
});
const bakedModuleP = import('./journey/lib/baked.js');
const bakedGeomReady = bakedModuleP.then((m) => m.ready);
/* THE FOUR OWNERS THIS FILE COMPOSES (B01). Everything that is left below is
   the page's own wiring — listeners, query params, the hero's furniture — and
   every machine this file used to inline now has a name and a header:

     boot/scene-note.js   the failure story: one visitor-facing note with a
                          working exit, and the ?debug=1 error channel.
     boot/hero-mode.js    the viewport mode and the five tables keyed by it —
                          compositions, the Mission truck, world anchors, the
                          live trackers, the `mode-*` class on <body>.
     boot/entry-queue.js  the chapter a control queued before the journey
                          booted, and the one place it is drained.
     boot/handoff.js      journey preparation -> intro release -> activation,
                          including the protected preboot -> live rail swap.

   WHAT DID NOT MOVE, and why, because "then why is this file still 300 lines"
   is a fair question. The annotation rail below is 130 lines of hero furniture
   geometry whose every constant carries a measurement; its only automated eye
   is the capture set, which hides `.callouts` by design, so a render check
   cannot see it at all. It is also the page's own hero rather than the
   journey's. Moving it would have bought a shorter file and no proof. */
import { createSceneNote, NOTE } from './journey/boot/scene-note.js';
import { createHeroMode, growthView } from './journey/boot/hero-mode.js';
import { createEntryQueue } from './journey/boot/entry-queue.js';
import { createJourneyHandoff } from './journey/boot/handoff.js';
import { heroSpores } from './organism/hero-spores.js';
import { attachSoundscape } from './journey/audio/soundscape.js';
import { attachHeroCues } from './hero-cues.js';
import { getTuning, createTuning, desktopShift, isDeskComposed, scaleFov } from './journey/boot/tune.js';
// NOTE: journey/boot/tune-transport.js is NOT imported here. It is the
// ?tune=1 controller, and a bare `/` must fetch no part of it (V7 — "no
// tuning controller import"). It is reached only through the dynamic import
// inside startTuneTransport() below, which is guarded by T.enabled.
// Fetch/parse the full journey graph during the quiet preparation frame. The
// previous late import began only after the 7.6s hero timer and moved a whole
// module waterfall into the settled scene.
const journeyModuleP = import('./journey/journey.js');

const note = createSceneNote();
const logoLink = document.querySelector('.logo');
const setLogoAway = (away) => {
  if (logoLink) logoLink.classList.toggle('logo-away', away);
};
// A queued request is intent, not a camera transition. The live logo morph
// owns departure once the journey can actually start moving.
const entryQueue = createEntryQueue();

/* ================================================================
   J05 — THE PAGE-LIFETIME REGISTER. Read this before adding a listener,
   a timer or an observer to this file.
   ================================================================
   Order J05 ("document and test page-lifetime singleton handlers separately
   from journey recreation") classifies every registration in this module.
   The classification is the deliverable; almost nothing here is converted,
   because a page-lifetime listener legitimately never detaches
   (`runtime-design/lifecycle.md` §5.3). The executable half is
   `tools/test-page-lifetime.mjs`, which scans this file's text and drives
   the two regions that can be driven out of a browser.

   B01 MOVED ONE SITE OUT OF THIS FILE AND NOT THE OTHER THIRTEEN, and the
   line it drew is the one this register already describes. Every PAGE and
   GATED registration below is page wiring and stayed here, because that is
   what this file is for. The single BOUNDED registration — the intro input
   capture — went with the machine that takes it back off,
   `journey/boot/handoff.js`, since a lifecycle split from its owner is
   exactly how a leak gets written. Section B of the suite now scans BOTH
   files and requires the union to be the same site set it always was: the
   register did not lose a site, it gained a file.

   THE THREE CLASSES, and the rule that separates them:

     PAGE      installed once when this module evaluates, lives until the
               document does, and is never taken back off. Legitimate. The
               property that matters is ONE INSTALL PER PAGE MODULE, which
               ESM's module cache delivers as long as no importer names a
               module under a second specifier form — area D of the suite is
               the row that would notice.
     GATED     PAGE, but behind a QA flag, so an ordinary visitor installs
               nothing. `?introat` is the only one.
     BOUNDED   installed and later taken back off by the module that owns
               it. There is exactly ONE, and it is the intro input capture,
               now in journey/boot/handoff.js beside its own remover.

   PAGE NOW MEANS TWO MOMENTS, NOT ONE (Lane B, 2B). "Installed once when
   this module evaluates" used to be a single instant, because the whole
   1.8 MB static graph resolved before the first statement ran. The heavy
   roots are dynamic imports now and there is one top-level await in the
   middle of this file, so the register splits either side of it:
     · BEFORE the await, on ~60 KB of leaves — the two window error hooks,
       the skip link, the ?introat load hook, and the explore CTA and logo
       clicks, which were lifted above it precisely so a home control does
       not wait on three.js to answer a press.
     · AFTER it, once a scene exists — the canvas's two webglcontext hooks
       (they need the canvas), the resize hook, the callouts' three sites
       (they light regions of a specimen), and the serif keydown.
   Every one is still installed exactly once and never taken back off, and
   the class of each is unchanged. What moved is WHEN, and for five of them
   that is the whole of this order's user-visible effect.

   THE REGISTER — 13 listener sites, by class (16 until 2026-08-30, 14 until
   the resize hook became a visible-viewport subscription; the
   callout entry below carries the two the Equip promotion deleted):

     PAGE      window error / unhandledrejection — the error CHANNEL is
               journey/boot/scene-note.js's; these two sites hand it each
               event's message and are registered here because they are
               page-lifetime window listeners like every other line below.
     PAGE      the skip link's click
     GATED     the `?introat` load hook — inside `if (introAt !== null)`
     PAGE      the canvas's webglcontextlost / webglcontextrestored pair,
               and the 2.5s grace timer the first one arms
     PAGE      the hero re-frame on a settled change of the visible viewport
               (visibleViewport.subscribeSettled — a subscription, not a
               listener site: the module owns the window/visualViewport
               listeners and the 150 ms debounce, fix/visible-canvas)
     PAGE      the explore CTA's capture-phase click
     PAGE      the logo link's click
     PAGE      the three callouts' mouseenter / mouseleave and their tag
               navigation. THREE SITES — it was five until 2026-08-30, when
               Equip stopped being deferred and gave up both of its special
               cases (a preventDefault-only click and a hoverless-device
               toggle) for the same tag navigation the other two already
               had. The three sit inside a loop over three callouts, so the
               live registration count is larger than the site count and a
               census that conflates the two is wrong in this file
               specifically.
     PAGE      the `b` serif-A/B keydown. SEE THE FINDING BELOW.
     BOUNDED   the intro input capture — one site, six event types, taken
               back off by stopIntroInputCapture() on every exit path. IN
               journey/boot/handoff.js, which carries this same note.

   FINDING, RECORDED NOT FIXED: the serif keydown is the shipped page's only
   UNGATED QA key hook. It is installed for every visitor and then decides
   at dispatch time, where `journey/dial.js` was moved the other way by J04c
   — gated at REGISTRATION so a plain load registers nothing (J-H19). The
   two are the same kind of QA affordance and they are now inconsistent.
   Making them consistent moves a registration, which is a behaviour change,
   so Wave 3 records it and does not take it.

   AND WHAT IS PAGE-LIFETIME BUT IS NOT A LISTENER:

     `readyState` (journey/boot/handoff.js) holds the journey's public
     handle and `state.ready` is its un-awaited preparation promise. Both
     are written once, for the one journey this page ever builds, and both
     live until the document does unless startup fails, when the handoff
     retires the handle. THIS USED TO BE RECORDED AS A HAZARD —
     "a disposed journey stays reachable from readyState" — against a
     recreation nobody had ordered. The disposal machinery it was a hazard
     to is gone (docs/code-health/DISPOSAL-REMOVED.md) and the hazard is
     gone with it: this page boots one journey and the visitor's teardown
     is the tab closing.
   ================================================================ */
addEventListener('error', (e) => {
  note.recordError(String((e && e.message) || 'window error'));
});
addEventListener('unhandledrejection', (e) => {
  const r = e && e.reason;
  note.recordError(String((r && r.message) || r || 'unhandled rejection'));
});

// --- a11y: skip link (M5) ---
// The journey owns the ENTIRE hash namespace, and as of 2026-08-11 it owns it
// by EMPTYING it: any hash that arrives is read once and stripped
// (journey/state.js clearRoute + its hashchange listener). So a plain native
// `href="#site-nav"` fragment jump would get stomped mid-flight — the
// browser's own "focus the fragment target" behaviour races the strip, and
// the visitor is left with neither the focus nor the fragment. Move focus
// programmatically instead; the href stays real markup (works with JS
// disabled, and is a correct fallback if this listener ever fails to attach)
// but a normal click never lets the browser touch location.hash.
const skipLink = document.querySelector('.skip-link');
if (skipLink) {
  skipLink.addEventListener('click', (e) => {
    const target = document.querySelector(skipLink.getAttribute('href'));
    if (!target) return;
    e.preventDefault();
    target.focus({ preventScroll: true });
  });
}

/* The hero's composition, its world anchors and its live tracker set are
   all keyed by one thing — which breakpoint band this viewport is in — so
   they are one owner now. journey/boot/hero-mode.js carries the five tables
   and their measurement provenance verbatim, plus the two functions that
   read them and the single write site `current` has.

   THE ORDER BELOW IS LOAD-BEARING and is the order this file always used:
   construct (resolve the mode, build the three trackers off its anchors) ->
   build the scene from viewFor(current) with those trackers -> mount(),
   which publishes the `mode-*` class to <body> AFTER the scene exists. */
const heroMode = createHeroMode();
// The box the hero was composed for; the settled re-frame below catches up
// if it moves before that subscription exists (visible-viewport.js `since`).
const heroBuiltFor = visibleSize();
const TRACKS = heroMode.tracks;
const calloutGroup = document.querySelector('.callouts');
function holdCalloutPositions() {
  return calloutGroup && (calloutGroup.inert
    || (calloutGroup.style.opacity !== '' && +calloutGroup.style.opacity < 0.999));
}
// Wait for one complete projection before the trackers can hold it.
let calloutsPlaced = false;
const holdTracker = () => calloutsPlaced && holdCalloutPositions();
for (const track of Object.values(TRACKS)) track.holdPosition = holdTracker;

// --- scene init ---
// The entry choreography (see the ENTRY comment in hero.css) hangs off the
// scene's grow-in; honor reduced-motion, and let ?nointro=1 skip the
// whole sequence for design-review screenshots of the settled page.
// ?capture=<p> (M5) implies nointro: a frozen still has no choreography.
const captureQ = CAPTURE;
const skipIntro = matchMedia('(prefers-reduced-motion: reduce)').matches
  || NOINTRO
  || captureQ !== null;
if (skipIntro) {
  const st = document.createElement('style');
  st.textContent = '#stage, .spill, nav, .sound-toggle, h1 .hl, .ui .hero h1::after, .sub, .cta, .hero-cues, .co, .co * { animation: none !important; }';
  document.head.appendChild(st);
}

// ?introat=P freezes the page half of the choreography at progress P (0..1);
// the scene half freezes itself off the same param (see introStateAt)
const introAt = INTROAT;
if (introAt !== null) {
  addEventListener('load', () => {
    const ms = Math.min(1, Math.max(0, parseFloat(introAt) || 0)) * INTRO_S * 1000;
    for (const a of document.getAnimations()) { a.currentTime = ms; a.pause(); }
  });
}

/* THE PAGE'S OWN HERO CONTROLS ARE WIRED BEFORE THE SCENE IS WAITED ON
   (Lane B, 2A). These two blocks used to sit several hundred lines below,
   after `if (sceneApi)` had already run — which was invisible while the
   organism was a static import, because nothing in this file ran until the
   whole 1.8 MB graph had. Now that the scene is awaited, everything after
   the await inherits that wait, and a home control that answers a press
   only once three.js has landed is the exact defect index.html's entry
   barrier was added to close for the rail. Nothing about either listener
   changed; they moved, and the move is the point.
   ---------------------------------------------------------------- */
// The left CTA remains live while the right side is the empty WebGL frame.
// Capture it before journey.js's later bubble listener so an early click is a
// queued normal jump, never a temporary #/inspire URL write or a lost press.
// A press before the journey module has booted goes to the entry queue
// (journey/boot/entry-queue.js), which holds the intent the browser used to
// hold for us in the URL and asks boot to start departing at once.
const exploreCta = document.querySelector('.ui .cta');
if (exploreCta) {
  exploreCta.addEventListener('click', (e) => {
    if (window.journey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    entryQueue.request('inspire');
  }, true);
}

/* THE LOGO IS A HOME CONTROL (2026-08-12, Hannah: "Make clicking the logo in
   the top left also travel to the hero view.")

   THROUGH THE JOURNEY, NOT THROUGH THE URL. 239d6c7 removed hash routing
   outright — the ride writes nothing and the visitor's first Back still leaves
   the site — so this cannot be an href that navigates. It goes through
   window.journey.flyTo, the same handle the rail's tiles and the three hero
   callouts below already use, which means it inherits the whole jump for free
   and by construction rather than by re-implementation: the cylindrical arc
   (043a1f2), the destination copy keyed off the arrival (d1ecc23), the
   destination chapter suppressed through the blend (a8d4518), and the rail's
   active mark following chapterAt(p) on the next frame.

   NO isTouch GATE, AND NOTHING ON THE HERO HAS ONE ANY MORE. This paragraph
   used to contrast the logo with the callouts, one of which did something
   else entirely on touch: EQUIP's tag armed the region highlight instead of
   navigating, because it had no chapter to navigate to. Equip shipped on
   2026-08-30 and that gate went with it, so all four hero controls now act on
   the first press on every device — which is what this paragraph was arguing
   for. A home control is a home control on every device,
   and the keyboard gets it for nothing — this is a real <a> and Enter fires
   `click`, so pointer, touch and keyboard all arrive down this one path.

   ALREADY AT THE HERO — nothing extra is guarded here, and it took measuring
   to be sure of that rather than assuming it either way.
   The worry is real in principle: a jump hides the destination chapter's copy
   for the whole camera blend (a8d4518) and fades it in on arrival (d1ecc23),
   so a jump that travels almost nowhere would blank the hero copy you are
   already reading and hand it back a second later. Shot with the hero block's
   opacity sampled every 40ms, that is exactly what a click at p = 0.02 does:
   1.00 straight to 0.00, still 0.00 two seconds later.
   It is also not a state this site can be in. The scroll surface RESTS ONLY AT
   CHAPTER POSES — wheeled in from a cold load it settles at 0.0000 (10 and 16
   notches, hero copy still 1.00) or at the Inspire rest (24 notches and up),
   with nothing in between; p = 0.02 exists only under the QA ?p= flag, and the
   surface was actively settling out of it while it was being measured. So
   "already at the hero" always means p = 0 exactly, where directJumpTo's own
   1e-4 refusal fires first. Measured at the hero: camera position unchanged to
   four decimals with zero spread across the whole window, fov unchanged, hero
   copy pinned at 1.000, URL still clean.
   TWO NOTES ON THE READINGS ABOVE, both 2026-08-30. The Inspire rest was
   written here as 0.2600; Equip's arrival re-timed it to 0.2000 and the
   literal has been replaced by the name, because the CLAIM is "it rests at a
   chapter pose", not "it rests at that number". And the wheel readings can no
   longer be reproduced on this tree at all — travel is click-only now, so a
   cold load takes 40 notches and stays at 0.0000 (re-run 2026-08-30). They
   are kept as the dated measurement that settled the question, not offered as
   something to repeat. The press is a true no-op — which is
   the right answer for a home control you are already home in, and it costs no
   special case. If the ride ever gains free scrolling, this is the note to
   come back to. */
if (logoLink) {
  logoLink.addEventListener('click', (e) => {
    e.preventDefault();
    setLogoAway(false);
    if (window.journey) window.journey.flyTo('mission');
    else entryQueue.request('mission', { fast: false });
  });
}

// Explore cues the navigator from the first paint.
// Wired here with the other hero controls, before the scene is awaited: they
// appear with the copy, so a press during loading answers at once, and the
// handoff gives them the live rail as soon as it exists (hero-cues.js).
const sound = CAPTURE === null && introAt === null
  ? attachSoundscape(document.querySelector('.sound-toggle'), skipIntro || heroSpores.mode !== 'macro' ? null : () => heroSpores.preludeLandingStatus())
  : null;
const heroCues = attachHeroCues(document.querySelector('.ui .hero-cues'));

/* THE ONE PLACE THIS FILE WAITS. Everything above runs on ~60 KB of
   leaves; everything below needs a scene, so it needs three.js, and a
   top-level await is the honest way to say that — the statement order the
   rest of this file is written in survives unchanged, and no reader has to
   trace a callback to find out what still runs and when.
   A rejected module lands in the same catch as a thrown createScene, and
   the visitor gets the same note. */
// Start close to the crossing in the prelude. Pull the camera itself
// back as the stem climbs, ending at the exact Mission pose used by flight.
/** A tuning with the Hero scale pinned at its authored 1.00, used ONLY to
 *  read a mode's unscaled fov back out of heroMode.viewFor(). viewFor()
 *  applies the PAGE's tuning to the pose it returns, so asking it again for
 *  the authored field needs a configuration that carries no scale. */
const UNSCALED_TUNING = Object.freeze({ ...T, heroScale: 1 });

/* ── THE PAGE'S LIVE COMPOSITION (Astra R1; 2026-12-20) ──────────────
   `T` is the BOOT configuration: parsed once from the URL, cached and frozen,
   and — rightly — the numbers the one-shot intro is built from. The two
   COMPOSITION sliders (heroLeftVw, heroUpVh, heroScale, heroTextScale) are
   the exception: they are a pure function of viewport + camera + stylesheet,
   so the panel previews them in place, and the preview has to reach EVERY
   reader of the composition or the next writer silently takes them back.

   TWO READERS WERE READING `T` AND ONE WRITER WAS OVERWRITING IT (the bug
   this fixes):
     · heroMode.viewFor(mode, draft) already took a draft — but openingView()
       passed none, so it fell through to getTuning(), i.e. boot `T`;
     · tune-transport.js's evaluator calls sceneApi.setView(openingView(…))
       on EVERY frame, so a slider's preview survived 16 ms and was then
       clobbered back to the boot-time composition — which is exactly "the
       hero shift left doesn't work": the camera did move, once, and was
       undone before the next paint.
   So the live configuration lives HERE, every composition reader is handed
   it explicitly, and a slider preview updates it before re-solving. */
let liveTuning = T;

/** The opening pose at growth progress `progress`.
 *
 *  `heroScaleOverride` is the ?tune=1 draft's Hero scale, and it exists
 *  because `heroMode.viewFor()` reads the PAGE's cached configuration: a
 *  composition slider previews live, and the opening solve has to be
 *  re-derived at the draft size or the pullback would fly to a pose the
 *  slider has already left.
 *
 *  THE FOV IS REPLACED, NOT RESOLVED. Every other field of the pose is a
 *  world-space position the camera keeps; the fov is the one that decides
 *  how big the specimen READS, so it must come from the AUTHORED value
 *  (UNSCALED_TUNING) and be scaled exactly once. Chaining viewFor's own
 *  scaled fov would square the slider. `s === 1` (every bare `/`) returns
 *  the authored fov untouched — see scaleFov's own branch — so the shipped
 *  framing is bit-for-bit what it was. */
function openingView(mode, progress, heroScaleOverride, tuningOverride) {
  /* THE LIVE COMPOSITION, unless the caller named one (see liveTuning above).
     A ?tune=1 preview that has moved heroLeftVw/heroUpVh/heroScale must be
     what this solve reads — otherwise the transport's own per-frame call
     clobbers the camera back to the boot values 16 ms after the slider set
     them, which is the whole of the reported "hero shift left doesn't work". */
  const T = tuningOverride || liveTuning;
  const rest = heroMode.viewFor(mode, T);
  if (Number.isFinite(heroScaleOverride)) {
    const pose = openingView(mode, progress, undefined, T);
    return { ...pose, fov: scaleFov(heroMode.viewFor(mode, UNSCALED_TUNING).fov, heroScaleOverride) };
  }
  if (heroSpores.mode !== 'macro') return growthView(rest, mode, progress);
  if (mode === 'mobile') window.__macroEntry?.zoomText?.(progress, rest, sceneApi?.openingCap);
  else if (progress > 0) window.__macroEntry?.finishOpeningCopy?.();
  const pullback = .82;
  if (progress >= pullback) return { ...rest };
  const narrow = mode === 'mobile' || mode === 'tablet';
  const { width, height } = visibleSize();
  const u = Math.max(0, progress) / pullback;
  const w = 1 - Math.pow(1 - u, 1.48);
  const ease = w * w * w * (10 - 15 * w + 6 * w * w);
  const startZ = narrow ? 5.60 : 4.60;
  const tangent = Math.tan(rest.fov * Math.PI / 360);
  const startY = narrow ? 1.72 : .95;
  const distance = Math.hypot(startZ, .15);
  const macroContact = window.__macroEntry?.contact;
  const contactY = Number.isFinite(macroContact?.y) ? macroContact.y
    : (Number.isFinite(window.__macroEntry?.landingY) ? window.__macroEntry.landingY : (narrow ? .69 : .5));
  /* MATCH THE OPENING COMPOSITION AT THE ACTUAL LANDING CONTACT (Astra R1).
     The controls put the eye 0.15 world units to the right of its target, so
     the horizontal registration is a FIXED-POINT, not a multiplication: the
     eye's own offset changes the depth it reads, which changes the pan that
     would close it. Five iterations converge far inside the frame's
     precision. The old form hard-coded the NDC of the UNshifted `.69`
     landing (.38), which leaves the newly shifted desktop opening
     horizontally misregistered — reading only `contactY` fixes the vertical
     half and nothing else. Narrow and unshifted modes keep the exact solve
     they had. */
  let startX = 0;
  let pitch;
  /* THE REGISTRATION SOLVE APPLIES TO BOTH DESKTOP MODES — the same rule
     hero-mode.js trucks by (isDeskComposed). Keyed to the exact 'desktop'
     mode, a 1.25–1.55 window was shifted by the truck and NOT registered to
     it here, which is how the sliders could move the camera and still leave
     the canvas landing somewhere else. */
  if (isDeskComposed(width, height)) {
    const shift = desktopShift(width, height, T);
    const cx = Number.isFinite(macroContact?.x) ? macroContact.x : .69 - shift.x;
    const cy = Number.isFinite(macroContact?.y) ? macroContact.y : .5 - shift.y;
    const kx = (2 * cx - 1) * tangent * width / height;
    const ky = (1 - 2 * cy) * tangent;
    const footY = .02 * Math.sin(2) + .03 * Math.sin(5) + .05 * Math.sin(1);
    for (let i = 0; i < 5; i++) {
      const ahead = distance + .15 * startX / distance;
      const depth = Math.hypot(ahead, footY - startY) / Math.hypot(1, ky);
      startX = -kx * depth * distance / startZ;
    }
    pitch = Math.atan2(footY - startY, distance + .15 * startX / distance)
      - Math.atan(ky);
  } else {
    const horizontal = .38 * tangent * width / height;
    startX = narrow ? 0
      : -horizontal * Math.hypot(distance, startY - .031)
        / (startZ / distance + horizontal * .15 / Math.hypot(distance, startY - .031));
    pitch = Math.atan2(.031 - startY, distance + startX * .15 / distance)
      + Math.atan((2 * contactY - 1) * tangent);
  }
  const target = startY + Math.tan(pitch) * distance;
  const camZ = startZ * Math.pow(rest.camZ / startZ, ease);
  const depthSpan = rest.camZ - startZ;
  const depthMix = Math.abs(depthSpan) > 1e-6 ? (camZ - startZ) / depthSpan : ease;
  const blend = (from, to, t) => from + (to - from) * t;
  return {
    ...rest,
    camZ,
    panX: blend(startX, rest.panX, depthMix),
    camY: blend(startY, rest.camY, depthMix),
    targetY: blend(target, rest.targetY, ease),
  };
}

let sceneApi = null;
try {
  const { createScene } = await organismModuleP;
  window.__macroEntry?.startupProgress?.();
  sceneApi = await createScene({
    ...openingView(heroMode.current(),
      skipIntro ? 1 : (introAt === null ? 0 : Number(introAt))),
    container: document.getElementById('stage'),
    soundscape: sound,
    tiltX: -0.14,
    tuning: T,
    bg: 0x1c160b,
    quiet: { x: -5.2, z: 4.2, rx: 4.8, rz: 3.4, strength: 0.7 },
    trackers: [TRACKS.connect, TRACKS.inspire, TRACKS.equip],
    intro: skipIntro ? 0 : INTRO_S,
    deferIntro: !skipIntro && introAt === null,
    wantsFastEntry: entryQueue.wantsFast,
  });
  window.__macroEntry?.startupProgress?.();
  // The transport's evaluator is complete only now, with a live scene: bind
  // it so the panel's controls can act (Astra §2.E — disabled until ready).
  startTuneTransport();
  /* ── `?cam=1` — THE CAMERA STUDIO, FETCHED ON THE SAME TERM (Astra R2) ──
     The studio is a QA instrument over the SAME two owners the transport
     takes — the scene and the journey — so it is built here, where both
     exist, and never at the top of the file where the scene does not.

     ZERO FETCH, ZERO DOM, ZERO LISTENERS ON A BARE `/`: the dynamic import
     is the whole isolation, and it sits inside this one read of the URL. No
     module, style, element or listener exists unless `?cam=1` asked for one —
     the same contract journey/boot/tune-transport.js and
     journey/boot/tune-hud.js already live under (audit §2.F), and the reason
     neither of them is imported statically either. */
  if (new URLSearchParams(location.search).get('cam') === '1') {
    /* THE HANDLE IS PUBLISHED LATE, SO THE STUDIO WAITS FOR IT (Astra R2).
       `journeyModuleP` resolving is NOT the same as the journey existing: the
       module's `boot()` builds a handle and only journey.js's `activate()`
       publishes it as `window.journey` (see THE COMPATIBILITY GLOBAL there),
       and activation waits on the intro handoff — measured still unpublished
       8 s into a slow `?nointro=1&cam=1` load. Awaiting the MODULE namespace
       (whose `.ready` is undefined) therefore mounted nothing and returned
       null silently. The handle and its director are the two owners
       `mountCamStudio` needs, so this polls for BOTH rather than guessing a
       moment, and the module's own guard makes the call idempotent. */
    import('./journey/boot/cam-studio.js')
      .then(({ mountCamStudio }) => {
        const mount = () => {
          const j = window.journey;
          if (!j || !j.director || !sceneApi) return false;
          mountCamStudio({ sceneApi, journey: j, director: j.director, heroMode });
          return true;
        };
        if (mount()) return;
        const poll = setInterval(() => { if (mount()) clearInterval(poll); }, 250);
      })
      .catch(err => console.warn('[cam]', err));
  }
} catch (err) {
  document.body.classList.remove('scene-preparing');
  console.error('[glowshroom] scene failed to start', err);
  // The scene's own entry will never publish a prelude pulse now, so release
  // the soundscape's wait rather than stranding it on a landing that cannot
  // happen (see journey/audio/soundscape.js settle()).
  sound?.settle?.();
  /* SIX CANVASES MUST NOT OUTLIVE THE SCENE THEY WERE HOLDING FOR (V7). The
     entry retires through the handoff on every successful boot; a scene that
     never starts has no handoff, and until 2026-12-20 the only thing standing
     between that failure and a permanently mounted #macro-entry was a
     `setTimeout` at the top of this file — which raced slow loads and was
     dead weight on fast ones. The failure is right here, so the retirement is
     too: `dismiss()` is the entry's own honest exit, and it is a no-op on the
     `?tune=1` path (retainOnExit), where the panel still owns the canvases. */
  window.__macroEntry?.dismiss?.();
  note.show(NOTE.sceneFailed);
}

if (sceneApi && !skipIntro && (heroMode.current() === 'mobile' || heroSpores.mode === 'macro')) {
  // The scene's own growth clock drives the camera. Register before the
  // journey director so navigation can relinquish this writer synchronously.
  let releaseTilt;
  const followGrowth = () => {
    const mode = heroMode.resolve();
    const progress = sceneApi.intro.growthProgress;
    sceneApi.setView(openingView(mode, progress));
    if (progress >= 1) {
      releaseTilt();
      sceneApi.releaseIntroCamera = null;
    }
  };
  releaseTilt = sceneApi.addAnimator('hero-growth-camera', followGrowth);
  sceneApi.releaseIntroCamera = () => {
    window.__macroEntry?.finishOpeningCopy?.();
    releaseTilt();
    sceneApi.releaseIntroCamera = null;
    return heroMode.viewFor(heroMode.resolve(), liveTuning);
  };
}

if (sceneApi) {
  // A mobile tab can drop its WebGL context without warning and never restore
  // it (mobile Safari especially). Hold the fallback note behind a 2.5s grace
  // window: a restore inside it is invisible; a loss that outlives it gets the
  // static-tier fallback.
  //
  // THREE THINGS A LOSS EVENT OWES, and preventDefault() is only the first.
  //
  //  · STOP RENDERING. A lost context accepts composer.render() and charges
  //    full price for it — 181 composer passes measured across 3 s of forced
  //    loss, all of them into nothing. setRenderEnabled() gates the render
  //    alone; the loop, the clock and the animators keep running on purpose
  //    (organism/animation.js says why, and it is not a small why).
  //  · FORGET THE OLD FRAME. The TAA history texture does not survive the
  //    context, but nothing in the pass knows that, so the first restored
  //    frame would blend against garbage. Only a size change clears
  //    validHistory, hence the narrow invalidateFrameHistory() hook.
  //  · SPEAK AT MOST ONCE, AND ONLY FOR ITSELF. `lossToken` makes each loss
  //    the owner of its own grace timer: loss -> loss -> restore used to
  //    leave the FIRST loss's orphaned timer alive and able to raise the
  //    note on a page whose context had already come back. And the note
  //    surface is SHARED with sceneFailed/journeyFailed (journey/boot/
  //    scene-note.js — there is exactly one), so an unconditional hide() on
  //    restore could erase a message this path never wrote. Restore hides
  //    only what the loss path itself put up.
  const canvas = sceneApi.renderer.domElement;
  let restoreTimer = null;
  let lossToken = 0;
  let lossNoteOwner = null;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); // tell the browser it should attempt a restore
    const token = ++lossToken;
    sceneApi.setRenderEnabled(false);
    clearTimeout(restoreTimer);
    restoreTimer = setTimeout(() => {
      if (token !== lossToken) return; // a newer loss or a restore owns the story now
      lossNoteOwner = Symbol('context-loss');
      note.showTransient(NOTE.contextLost, lossNoteOwner);
    }, 2500);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lossToken++; // retire every armed timer, including one already fired
    clearTimeout(restoreTimer);
    restoreTimer = null;
    if (lossNoteOwner !== null) {
      note.hide(lossNoteOwner);
      lossNoteOwner = null;
    }
    // Order matters: clear the stale history BEFORE the first frame is
    // allowed to render, or that frame ships the smear.
    sceneApi.invalidateFrameHistory();
    sceneApi.setRenderEnabled(true);
  });
}

/* THE GRADE IS ON FROM THE FIRST FRAME (2026-08-16 — Hannah: "a weird shift
   like a filter has been added after the whole thing loads"). The film grade
   (journey/lens.js) used to arrive with journey boot, 7.6s+ after load, so
   the hero played its whole intro RAW and the approved graded look — every
   golden is shot with it — snapped on in one frame when the module landed
   (measured: a +2.2/255 warm step across the entire frame, the reported
   "filter"). The lens is a singleton now; creating it here puts the grade on
   the first painted frame, and boot's own createLens() call receives this
   same instance. Guarded like the scene itself: a lens that fails must not
   take the page down, and on a throw the singleton stays unset, so boot's
   call simply retries — the old arrive-with-the-journey path as fallback. */
if (sceneApi) {
  // FRAME-ORDER GUARD: the journey's contract is spine-animator-first (see
  // "THE SPINE'S ANIMATOR IS REGISTERED FIRST" in journey.js) — every later
  // registration (the lens's focus projection, the prebuilt chapters') must
  // read the camera AFTER the spine has written it. Creating the lens here,
  // before boot, would put its animator ahead of that slot, so the slot is
  // parked first: addAnimator with the same name replaces IN PLACE
  // (organism.js's documented semantics), so boot's real spine inherits this
  // position ahead of everything journey-side.
  sceneApi.addAnimator('journey', () => {});
  let introSettled = false;
  /* THE AUDIO HAS ONE CLOCK UNDER ?tune=1 (Astra R2; audit §2.B/§2.F).
     THE SIGNATURE IS `growth(intro, seconds, length)` — the SAME three
     arguments journey/boot/tune-transport.js's evaluator passes — and the
     `SCHEDULE` this call used to append as a fourth was being received by
     `length`, so the score was handed a tuning object where it wanted the
     growth's duration. That is the bug the shared call fixes: one caller, one
     signature, no fourth argument.

     WHO CALLS IT IS DECIDED ONCE, BY THE URL. A bare `/` has no transport, so
     this animator remains the audio's only clock and advances it frame by
     frame. Under `?tune=1` the transport owns every sequence-owned clock —
     including a seek BACKWARD, which must be heard as a rewind — so this
     animator stands down and drives `sound.update` alone (the ambience is a
     function of the scene frame, not of the growth). Two writers for one
     score is exactly the class of bug the one-clock refactor removed. */
  if (sound) sceneApi.addAnimator('soundscape', () => {
    const intro = sceneApi.intro;
    const growing = intro.started && !intro.complete;
    if (!T.enabled) {
      if (growing) sound.growth(intro, sceneApi.landingPulseSec(), INTRO_S);
      else if (intro.complete && !introSettled) {
        introSettled = true;
        sound.growth(intro, sceneApi.landingPulseSec(), INTRO_S);
      }
    }
    sound.update(sceneApi.frame?.(), sceneApi.groundY, growing && sceneApi.releaseIntroCamera ? sceneApi.camera.position : null);
  });
  // A pending grade must never block the growth gate. Install it during
  // preparation if available. Once the stalk is moving, leave a late
  // grade to journey boot so the colour cannot jump during the climb.
  lensModuleP.then(lens => {
    if (lens && !sceneApi.intro.started) lens.createLens(sceneApi);
  }).catch(err => console.error('[glowshroom] lens failed to start', err));
}

heroMode.mount();

// --- annotation rail: the three callout tags are ONE typographic system ---
// (2026-08-16) The old approach placed each tag with hand-tuned per-breakpoint
// CSS offsets, which is why the three labels never shared an edge, a leader
// length, or a vertical rhythm — and why CONNECT sat down in the root
// network's brightest noise. Now: every tag right-aligns to a single rail
// (the nav's content inset — the same edge the Discord control hangs from),
// every label floats in the dark band ABOVE its node, and every leader speaks
// one language: dot at the node, a 45° diagonal rise, then a horizontal run
// into the label at row height. INSPIRE's node sits at/right of the rail, so
// its diagonal rises until it clears the label's left edge and the horizontal
// runs back INTO it — same terminal, mirrored approach.
// The hero camera is bit-exact static (organism/furniture.js), so node screen
// positions are deterministic per viewport: this runs at boot / resize / mode
// change, never per frame.
const RAIL = {
  // rise: how far each label floats above its node (px, pre-.co-scale),
  // chosen so INSPIRE and CONNECT land in dark negative space. EQUIP has no
  // rise entry: its label hugs its node (a small 40px lift), because a label
  // pushed high "for rhythm" drags a huge empty bracket across the void —
  // seen and rejected on a 14" frame. `sep` is the floor on the EQUIP->
  // CONNECT label spacing (screen px): on short viewports where the stem
  // node and CONNECT's label crowd together, EQUIP lifts just enough to
  // keep that daylight, and no more.
  // `run` (2026-08-16, Hannah: "the labels generally feel too far right...
  // sloppy engineering"): on wide frames each label now sits a SHORT run
  // from its own node instead of right-railing to the nav inset — the
  // shared right rail dragged EQUIP's tag 370px from its stem, into the
  // viewport corner. One run length across the tags IS the shared system;
  // modes without `run` keep the nav-inset rail (narrow frames, where the
  // inset is already close to everything).
  // rise sign: positive floats the label ABOVE its node, negative hangs it
  // BELOW (INSPIRE on wide frames: dot at the plume's origin, label tucked
  // under it — Hannah's reference). `runs` caps each leader's node->end
  // horizontal reach per label; modes without it rail to the nav ceiling.
  // THE RAIL'S FLANK IS FURNITURE TOO (2026-08-17, Hannah: INSPIRE "overlaps
  // with the side thing on mobile" and "seems to point off screen"): the side
  // navigator (journey/rail.js) is fixed to the right edge, vertically
  // centred, and boots into exactly the band the narrow modes railed
  // INSPIRE's label to. Measured at 375x812: tag 278-362 x 422-446 vs rail
  // tiles 323-375 x 384-480 — the label sat ON the tiles, and the rail's
  // divider rule beside it read as a leader running off the frame. Tablet
  // (768x1024) and compact (844x390) overlapped the tile band by 5-12px.
  //   mobile: inspireColumn — the dot stays at the plume's origin and the
  //     label tucks UNDER it (the desktop reference, same branch), which
  //     lands it below the rail's whole column instead of on it (tag
  //     505-529 vs tiles ending 480, measured after).
  //   tablet 72->100: the riser lifts the label clear of the tile band's
  //     top (444-472 vs tiles starting 484, measured after).
  // Compact is deliberately NOT retuned: its bend clamps to 16px of rise
  // whatever this table says (the endX-24 cap in railApply), and measured
  // at 844x390 only the tags' invisible padding boxes cross the tile edge —
  // every stroke of ink clears. The current restage adds compact runs and
  // shortens every mode's reach so annotations sit closer to their anatomy.
  desktop:    { inspire: -32, inspireColumn: true, connect: 72, sep: 120, runs: { inspire: 76, equip: 150, connect: 120 } },
  deskNarrow: { inspire: -32, inspireColumn: true, connect: 72, sep: 120, runs: { inspire: 72, equip: 136, connect: 112 } },
  compact:    { inspire: 56, connect: 44, sep: 84, runs: { inspire: 48, equip: 100, connect: 80 } },
  // tablet runs joined with ITS centring pass (2026-08-17, Hannah: "the way
  // on mobile we hide the main button and centre align the mushroom with the
  // labels — do the same on tablet"): railed to the nav inset the labels were
  // pinned to the viewport's right edge and VIEWS.tablet's pan could only
  // stretch their leaders. equip 176 / connect 123 are the reaches measured
  // at 768x1024 in the rail era, so the layout is unchanged except that the
  // ensemble now pans as one. inspire 8 sits under railApply's endX<18
  // riser threshold on purpose: it LOCKS the label onto its centered
  // vertical riser (the branch it already took), where before the lock the
  // pan would have grown maxRailX past the threshold and bent the leader
  // toward the nav inset. equalSpacing now derives INSPIRE's row from the
  // live EQUIP -> CONNECT gap, while leaving that riser language intact.
  // The current restage preserves the riser and shortens the two side runs.
  tablet:     { inspire: 100, connect: 84, sep: 120, equalSpacing: true, runs: { inspire: 8, equip: 140, connect: 98 } },
  // mobile rebalance (2026-08-17, Hannah: "equip should be mid distance
  // between inspire and connect and inspire maybe should be a tiny bit
  // lower"): one 74px beat through the whole column. connect 66->42 brings
  // its label down to where the midpoint lands on EQUIP's OWN row (the
  // stem node, riseEquip 0 — a clean unbroken rule, no wobble-bend), sep 74
  // is exactly the E->C gap so the crowding guard binds at zero, and
  // INSPIRE used to carry a fixed tuckSep 74. That was exact at 375x812 but
  // drifted at other phone heights as the projected E->C gap changed.
  // equalSpacing mirrors the LIVE E->C row-centre gap above EQUIP instead,
  // so all three rows keep one beat at every portrait size.
  // runs joined mobile with the centring pass (2026-08-17, Hannah: "move the
  // mushrooms/labels so together they feel in the middle horizontally"):
  // railed to the nav inset, the labels were PINNED to the viewport's right
  // edge and the camera pan below could only stretch their leaders. On runs
  // they hang off their own nodes — the measured rail-era offsets, so the
  // whole ensemble can pan as one. The current restage shortens those runs.
  mobile:     { inspire: 60, inspireColumn: true, connect: 22, sep: 74, equalSpacing: true, runs: { equip: 70, connect: 80 } },
};
const RAIL_GAP = 8; // leader end -> tag box left edge
const RAIL_VGAP = 5; // vertical-drop leader end -> tag box bottom edge

// The camera is static AT REST, but the pointer-driven quiet drift moves it a
// few pixels, and each anchor shifts by a DIFFERENT parallax amount — a
// one-shot layout measured at boot drifts out of alignment (up to ~13px
// between right edges, measured). So the geometry splits in two:
//   railRefresh() — the layout-forcing reads (rects, computed styles,
//     offsetWidth). Boot / resize / mode change / post-intro only.
//   railApply()   — pure arithmetic from the cached metrics + each frame's
//     projected node x. Registered as a scene animator AFTER 'trackers'
//     (registration order is frame order), so it reads same-frame
//     projections; it writes nothing when a node hasn't moved.
const _rail = { railRight: 0, tags: null, last: '' };

function railRefresh() {
  const cta = document.querySelector('.nav-cta');
  // the nav content inset is the CEILING for the rail, not its home — see
  // railApply: the rail itself derives from the plume node
  /* MEASURE THE SETTLED TRUTH, NEVER THE ENTRANCE (2026-08-18 — Hannah: "a
     stutter and then they shift to the left a little bit"). The callout
     entrance animates letter-spacing (measured 4.224px -> 3.168px), so a
     boot-time measure catches the tags ~7px WIDER than they will rest, the
     rail seats everything against that lie, and the post-intro re-measure —
     a setTimeout that a busy main thread can stretch from 7.7s to 12s+ —
     then corrects it in plain view: the reported stutter-and-shift, landing
     in dead stillness. Measuring the live elements with animations
     suppressed is not safe either (toggling animation-name RESTARTS a CSS
     animation — a timer/resize refresh would replay the entrance). So the
     metrics come from a hidden CLONE of .callouts: same classes, so every
     stylesheet rule applies; inline `animation/transition: none` on every
     cloned node beats the entrance keyframes, so the clone stands in its
     resting geometry no matter when this runs; removed the same tick, never
     painted. The live elements keep their choreography untouched — and
     because boot now measures the same numbers the post-intro pass will,
     that pass becomes the no-op it was always meant to be. */
  const ghost = document.querySelector('.callouts').cloneNode(true);
  ghost.style.cssText = 'position:absolute; visibility:hidden; pointer-events:none; inset:0;';
  for (const el of ghost.querySelectorAll('*')) {
    el.style.animation = 'none';
    el.style.transition = 'none';
    el.style.opacity = '';        // entrance may have inlined mid-fade values
  }
  document.body.appendChild(ghost);
  try {
    _rail.navRight = cta ? cta.getBoundingClientRect().right : visibleSize().width - 54;
    _rail.tags = {};
    for (const key of ['inspire', 'equip', 'connect']) {
      const liveCo = TRACKS[key].el.querySelector('.co');
      const gCo = ghost.querySelector('#' + TRACKS[key].el.id + ' .co') || liveCo;
      const gTag = gCo.querySelector('.tag');
      const gRow = gTag.querySelector('.row');
      // mobile scales .co 0.88 (hero.css) — work in the pre-scale space
      const t = getComputedStyle(gCo).transform;
      _rail.tags[key] = {
        tag: liveCo.querySelector('.tag'),           // railApply writes the LIVE tag
        paths: liveCo.querySelectorAll('path'),
        s: t && t !== 'none' ? new DOMMatrix(t).a : 1,
        padR: parseFloat(getComputedStyle(gTag).paddingRight) || 0,
        padL: parseFloat(getComputedStyle(gTag).paddingLeft) || 0,
        w: gTag.offsetWidth,
        h: gTag.offsetHeight, // the column tuck's room guard reads it (railApply)
        rowMid: gRow.offsetTop + gRow.offsetHeight / 2,
      };
    }
  } finally {
    ghost.remove();
  }
  _rail.last = ''; // force a rewrite on the next frame
}

function railApply() {
  if (!_rail.tags) return;
  /* FREEZE DURING DEPARTURE (2026-08-16, Hannah: "when I press on 'inspire'
     or the other hero labels there's a weird visual glitch"): a hero-label
     press jumps the journey; the camera flies, the trackers keep projecting,
     and re-deriving the rail from those swinging projections stretched
     half-faded leaders across the frame. journey.js owns the callouts'
     opacity/inert during any jump (paintHeroFurniture) — while it does,
     hold the last hero-pose geometry and let the set fade as one. */
  if (holdCalloutPositions()) return;
  // CSSOM serializes the transform. Compare those strings before
  // parsing three pairs of coordinates for a stationary camera.
  const inspire = TRACKS.inspire.el.style.transform;
  const equip = TRACKS.equip.el.style.transform;
  const connect = TRACKS.connect.el.style.transform;
  const sig = `${inspire}|${equip}|${connect}`;
  if (_rail.last === sig) return;
  const rises = RAIL[heroMode.current()];
  const pos = { inspire, equip, connect };
  for (const key of ['inspire', 'equip', 'connect']) {
    const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px/.exec(pos[key]);
    if (!m) return; // not projected yet
    pos[key] = [+m[1], +m[2]];
  }
  calloutsPlaced = true;
  _rail.last = sig;
  /* LABELS SIT A SHORT RUN FROM THEIR OWN NODE (2026-08-16, Hannah: "the
     labels generally feel too far right... the label[s] become disconnected
     from the line. It feels like sloppy engineering"). The shared right
     rail at the nav inset dragged every tag into the viewport corner —
     EQUIP's leader crossed 370px of void. Now `rises.run` caps each
     leader's horizontal reach, so a label hangs just off its own anatomy;
     the nav inset survives only as the CEILING no label may pass. The
     shared system is the leader LANGUAGE: one run length, one gap, one
     rise vocabulary.
     AND THE LEADER ALWAYS TOUCHES ITS LABEL. The run ends a fixed breath
     from the TEXT (the box's invisible padding used to double the gap),
     and the no-room fallback centers the label ON its riser and drops the
     line into its underside — never the old offset drop that left a label
     floating a label-width beside its own line. */
  /* LEADER LANGUAGE v3 (2026-08-16, Hannah's reference image: "make it more
     like this... I mean the label positioning and bend"): a short 45° bend
     off the node, then a horizontal run into the label at row height —
     labels hang just off their own anatomy.
       INSPIRE — dot at the plume's origin off the cap rim; the bend dips
         DOWN-right (negative rise), label just below dot height.
       EQUIP   — no bend at all: one unbroken rule from the stem dot
         straight into the label (lifts on a 45° bend only when a short
         frame would crowd it into CONNECT).
       CONNECT — the bend climbs up-right out of the root network.
     Narrow modes keep the centered vertical riser for INSPIRE (positive
     rise + no room for a run), where a below-the-plume label would land on
     the cap. */
  // CONNECT's label height (screen) — EQUIP's crowding guard reads it
  const cyConnect = pos.connect[1] - rises.connect * _rail.tags.connect.s;
  let riseEquip = Math.min(160, Math.max(0, (rises.sep - (cyConnect - pos.equip[1])) / _rail.tags.equip.s));
  // a lift under ~34px would read as a wobble, not a bend — snap the label
  // onto the line instead: one unbroken rule from the stem dot
  if (riseEquip < 34) riseEquip = 0;
  /* INSPIRE ON THE COLUMN, ON THE BEAT (2026-08-16, Hannah: "inspire needs
     to be roughly equally distant from equip to connect... must also
     continue to point at the spores... same kinda line horizontally to
     connect, think of the feng shui"): on wide frames INSPIRE's label
     shares CONNECT's column and its height completes the even cascade
     (I->E gap = E->C gap), while the dot stays at the spore plume's
     origin. That dot lands almost directly over the column here, so the
     leader is a plain riser dropping into the label's top — the bend with
     nowhere left to bend. */
  const cyEquip = pos.equip[1] - riseEquip * _rail.tags.equip.s;
  // Portrait rows share one vertical beat. Derive INSPIRE from the actual
  // projected EQUIP -> CONNECT gap rather than maintaining a second tuned
  // offset that only agrees at one viewport height.
  const cyInspire = rises.equalSpacing ? 2 * cyEquip - cyConnect : null;
  const tC = _rail.tags.connect;
  const colRight = pos.connect[0] + Math.min(
    ((rises.runs && rises.runs.connect) ?? Infinity) + RAIL_GAP - tC.padL + tC.w,
    (_rail.navRight - pos.connect[0]) / tC.s + tC.padR) * tC.s;
  for (const key of ['inspire', 'equip', 'connect']) {
    const [nx, ny] = pos[key];
    const c = _rail.tags[key];
    const run = (rises.runs && rises.runs[key]) ?? Infinity; // node -> leader-end reach
    const maxRailX = (_rail.navRight - nx) / c.s + c.padR; // box right edge ceiling
    let railX = Math.min(run + RAIL_GAP - c.padL + c.w, maxRailX);
    let endX = railX - c.w - RAIL_GAP + c.padL; // leader end: RAIL_GAP short of the text
    let rise = key === 'equip'
      ? riseEquip
      : key === 'inspire' && cyInspire != null
        ? (ny - cyInspire) / c.s
        : rises[key];
    let d;
    /* THE TUCK NEEDS ROOM (2026-08-17): inspireColumn hangs the label BELOW
       its dot, and on squat mobile aspects (360x640: viewFor's zoom-out
       interp) the cap-rim node projects nearly onto EQUIP's own label row —
       the tucked label landed on EQUIP's text. The column is taken only
       when the tucked label's bottom clears EQUIP's label top by a breath;
       otherwise fall through to the mode's plain rise (the riser branch),
       which is the pre-tuck arrangement. Wide frames never trip this — their
       cascade puts 100+px between the plume dot and EQUIP's row. */
    let column = key === 'inspire' && rises.inspireColumn;
    let dropPx = 0;
    if (column) {
      /* Three ways to set the tucked label's height (screen px):
         - equalSpacing (portrait): its row mirrors the live E->C interval.
         - tuckSep: a legacy fixed-beat option for any future mode that needs
           the label pinned to a particular furniture slot.
         - even-cascade (wide frames): I->E mirrors E->C, unchanged. */
      dropPx = rises.equalSpacing
        ? cyInspire - ny
        : rises.tuckSep != null
          ? Math.max(30, cyEquip - rises.tuckSep - ny)
        : Math.max(30, 2 * cyEquip - cyConnect - ny);
      const tuckBottom = ny + dropPx - c.rowMid * c.s + c.h * c.s;
      const equipTop = cyEquip - (_rail.tags.equip.h * _rail.tags.equip.s) / 2;
      if (tuckBottom + 8 > equipTop) column = false;
    }
    if (column) {
      // even-cascade height, CONNECT's column — the leader is ONE 45°
      // diagonal from the dot up in the spores down-left into the label's
      // TOP CENTRE (2026-08-16, Hannah: the chevron "looks weird, make it
      // less shape, pointing higher into the spores, similar angle to the
      // connect one"). The anchor sits up the plume's sweep so the dot
      // lands up-right of the top centre by ~its drop distance; where a
      // frame bends that, the diagonal keeps 45° and finishes with a short
      // vertical step into the label.
      // Non-equal modes retain a 30px floor above. Portrait keeps the exact
      // row rhythm; its room guard reroutes the leader if that would crowd
      // EQUIP instead of silently changing the spacing.
      const drop = dropPx / c.s;
      rise = -drop;
      railX = Math.min((colRight - nx) / c.s, maxRailX);
      const ex = railX - c.w / 2;             // label top-centre (local)
      const ey = drop - c.rowMid - RAIL_VGAP; // a breath above the box top
      d = (ex < -8 && -ex < ey - 4)
        ? `M0,0 L${ex.toFixed(1)},${(-ex).toFixed(1)} V${ey.toFixed(1)}`
        : `M0,0 L${ex.toFixed(1)},${ey.toFixed(1)}`;
    } else if (endX < 18 && rise > 0) {
      // no room for a horizontal run — the label centres on its riser and
      // the leader rises INTO its underside
      railX = Math.min(c.w / 2, maxRailX);
      d = `M0,0 V${(-(rise - c.rowMid - RAIL_VGAP)).toFixed(1)}`;
    } else if (rise === 0) {
      d = `M0,0 H${endX.toFixed(1)}`; // the unbroken rule
    } else {
      // 45° bend toward the label, then the horizontal run. |rise| is the
      // bend's reach; shrink it rather than let the run vanish.
      let bend = Math.min(Math.abs(rise), Math.max(16, endX - 24));
      if (rise < 0) rise = -bend; else rise = bend;
      d = `M0,0 L${bend.toFixed(1)},${(-rise).toFixed(1)} H${endX.toFixed(1)}`;
    }
    for (const p of c.paths) p.setAttribute('d', d);
    c.tag.style.left = railX.toFixed(1) + 'px';
    c.tag.style.top = (-rise - c.rowMid).toFixed(1) + 'px';
    c.tag.style.transform = 'translateX(-100%)';
  }
}

if (sceneApi) {
  // ?capture=<p> (M5): freeze the organism's shared clock at the t = 0 phase
  // before the journey boots — every time-driven system (sway, drift, shimmer,
  // TAA jitter) parks deterministically so capture.py gets pixel-stable
  // frames. The journey half (jumping to exactly p) is in journey.js.
  if (captureQ !== null) sceneApi.freezeTime(0);

  // rail layout: the hidden settled clone supplies final metrics before the
  // intro; the animator keeps projected geometry current every frame.
  railRefresh();
  sceneApi.addAnimator('rail', railApply);

  /* EVERY RESIZE RE-FRAMES; ONLY SOME OF THEM ALSO CROSS A BREAKPOINT.
     A `reframesWithinMode` set naming three of the five modes used to guard
     the first call, on the reading that `tablet` and `compact` hold a fixed
     pose across their band. They do not: viewFor()'s Mission truck converts
     MISSION_RIGHT_PX through innerHeight for EVERY mode, and those two had no
     other height term to hide behind, so they were the only two whose stale
     pose nothing ever corrected (measured 9.0px on the iPad band, 15.4px in
     compact — hero-mode.js's truck comment carries the arithmetic). With all
     five reframing, the guard was true whenever it was reached and both
     branches asked for the same easing, so there is one call.
     THE ORDER IS STILL LOAD-BEARING: ease the camera FIRST and adopt SECOND —
     the order the old applyMode() ran in, kept deliberately, since adopt()
     re-anchors the trackers the easing camera is about to project.
     It listens to the VISIBLE viewport's settled tier (./visible-viewport.js):
     a window resize publishes there, and so does a phone toolbar that settles
     without one, once per burst, SETTLED_MS (150 ms, the debounce this
     handler used to keep itself) after its last change — a restart-prone
     re-ease must not run per step. */
  visibleViewport.subscribeSettled(() => {
    const mode = heroMode.resolve();
    applyHeroVars(T);
    /* THE GROWTH CAMERA OWNS THE VIEW UNTIL IT SAYS OTHERWISE (Astra R1).
       Easing toward the settled rest mid-landing would fly the frame past the
       opening solve, so while the growth animator is still registered
       (`sceneApi.releaseIntroCamera` non-null) the handler recomputes the
       OPENING at the current progress — the value that animator will paint on
       the next frame, now, at the new viewport. Only once the camera is the
       journey's does a resize ease to the settled pose. */
    const intro = sceneApi.intro;
    if (sceneApi.releaseIntroCamera && intro?.started && !intro.complete) {
      sceneApi.setView(openingView(mode, intro.growthProgress));
    } else {
      sceneApi.setView(heroMode.viewFor(mode), 0.6);
    }
    // re-measure the rail metrics (nav inset, tag widths, .co scale
    // may all have changed with the breakpoint); the animator follows
    // the easing camera on its own
    railRefresh();
  }, heroBuiltFor);
}

// hovering a callout gently lights its region of the specimen
if (sceneApi) {
  for (const [id, region] of [['co-inspire', 'spores'], ['co-equip', 'stem'], ['co-connect', 'ground']]) {
    const el = document.getElementById(id);
    el.addEventListener('mouseenter', () => sceneApi.setHighlight(region, true));
    el.addEventListener('mouseleave', () => sceneApi.setHighlight(region, false));

    // ALL THREE enter the journey at that chapter. Until 2026-08-11 the
    // NAVIGATION WAS THE HREF: these two tags were made real `#/<chapter>` links
    // in a089e40 and the hash router picked the resulting hashchange up — which
    // is precisely the URL write Hannah asked to remove. They navigate through
    // the journey's own handle now, exactly as the rail's tiles do (a direct
    // camera jump, not a placement), and the href stays in the markup: it costs
    // nothing, it keeps the control a real link for the keyboard and for
    // "open in new tab", and a tab opened that way arrives as an inbound deep
    // link — placed on arrival, then cleaned.
    //
    // ONE TAP ON EVERY DEVICE (2026-08-19): INSPIRE and CONNECT used to ride a
    // touch-only "tap twice to travel" model — the first tap was the hover
    // (light + reveal via .force), the second the click. That read as two taps
    // where a tap should act, so they navigate on the FIRST tap exactly as the
    // desktop click does; no isTouch gate.
    //
    // AND EQUIP IS NOW THE THIRD OF THEM (2026-08-30). It had two special
    // cases here for as long as it was deferred: a click handler that did
    // nothing but preventDefault, so the tag could never navigate, and a
    // hoverless-device toggle that lit the specimen's stem and revealed
    // "coming soon" because a finger had no other way to reach a label that
    // said the destination did not exist. Both are gone. The tag's href is
    // `#/equip`, the chapter behind it is a camera arc around the specimen to
    // the underside, and a hero press must buy that arc on every device — the
    // toggle's whole subject was the absence, so keeping it would have been a
    // second, quieter answer competing with the real one.
    const chapter = id.slice(3);
    el.querySelector('.tag').addEventListener('click', (e) => {
      e.preventDefault();
      if (window.journey) window.journey.flyTo(chapter);
      else entryQueue.request(chapter);
    });
  }

  /* THE HERO'S ACTIVATION ENDS WHEN THE HERO LEAVES (2026-08-19).
     The journey owns the callout container's presence and hit model: on a
     departure paintHeroFurniture makes `.callouts` inert, and on a return it
     removes inert once the set is genuinely live again. What this sweep is
     FOR is a second piece of state the container's own presence model does
     not reach: the specimen highlight the three mouseenter handlers above
     arm, which opacity and inert leave lit — so a hover taken just before
     travelling could carry a glowing region several chapters deep.

     `.force` is swept alongside it, and since 2026-08-30 that arm has one
     writer left. It was written by the touch-only EQUIP affordance that
     stood here while Equip was deferred, and a tap made before travelling
     could survive as an already-open "coming soon" label on the next Mission
     arrival — the report this whole block answered. That affordance is gone
     with the deferral, so the only `.force` left is QA's own ?lit, which the
     guard below already exempts. The sweep stays: it costs one selector on a
     lifecycle edge, and a hero control that ever arms `.force` again inherits
     the fix rather than re-reporting the defect.

     Mobile Safari can likewise retain focus on an element as an ancestor
     becomes inert.

     Observe the lifecycle boundary already authored by journey.js rather than
     infer it from scroll position or animation timing. Clear on departure and
     again on re-entry (belt-and-braces for a tab restored mid-journey); blur
     only while becoming inert, so real keyboard focus while the hero is live
     is untouched. QA's ?lit and ?hl states remain authoritative. */
  const calloutsEl = calloutGroup;
  const clearHeroCalloutActivation = ({ leaving = false } = {}) => {
    if (!LIT) {
      for (const co of calloutsEl.querySelectorAll('.co.force')) co.classList.remove('force');
    }
    for (const region of ['spores', 'stem', 'ground']) {
      sceneApi.setHighlight(region, region === HL);
    }
    if (leaving && document.activeElement && calloutsEl.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  };
  if (calloutsEl && typeof MutationObserver === 'function') {
    new MutationObserver((records) => {
      if (!records.some((r) => r.attributeName === 'inert')) return;
      clearHeroCalloutActivation({ leaving: calloutsEl.inert });
    }).observe(calloutsEl, { attributes: true, attributeFilter: ['inert'] });
  }

  // --- design-review / QA query params ---
  // ?hl=spores|stem|ground forces a region highlight (design review / QA)
  const hlq = HL;
  if (hlq) sceneApi.setHighlight(hlq, true);

  // The journey extension needs the scene handle (groups, consts, addAnimator,
  // setView) — adr-d3 section 2. Promoting the hero's ?dbg=1 hook to an
  // unconditional one is visually inert and applies to THIS PAGE only; the
  // archived archive/golden-mushroom-page.html (frozen, non-runnable — see
  // tag v6-prepromote for the last runnable copy) keeps the ?dbg gate.
  window.sceneApi = sceneApi;
}

// ?lit=1 forces all callouts into their hover state (design review / QA);
// transitions are snapped so the forced state renders instantly
if (LIT) {
  const st = document.createElement('style');
  st.textContent = '.co * { transition: none !important; }';
  document.head.appendChild(st);
  document.querySelectorAll('.co').forEach(el => el.classList.add('force'));
}

// serif body A/B for design review: press B, or load with ?body=serif
if (BODY_SERIF)
  document.body.classList.add('body-serif');
addEventListener('keydown', (e) => {
  if (e.key !== 'b' && e.key !== 'B') return;
  // same guard as every raw-listener key seam (M5 key-routing pass)
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  document.body.classList.toggle('body-serif');
});
/* ============================================================
   JOURNEY PREPARATION — the canvas stays on the organism's own empty frame.
   The left copy and CTA are already live; chapter construction, portrait
   atlases, shader compilation and real first GPU draws finish before the
   mushroom's visible clock starts. There is no fixed loading duration.

   The machine that runs all of that is journey/boot/handoff.js: preparation
   -> intro release -> activation, the buffered first gesture, the two
   timers, and the protected preboot -> live rail swap. It is the one region
   of this file that was a state machine rather than wiring, which is why it
   is the one region that left. Read its header before changing anything
   here — the arguments below are the whole of its dependency on the page.

   THE PROMISES ARE STARTED HERE AND HANDED DOWN, not started inside. Both
   fetches are timed against the intro's runway by the comments at the head
   of this file, and a module-scope import inside the machine would begin
   during import resolution instead — earlier, and no longer what those
   comments say.
   ============================================================ */
if (sceneApi) {
  createJourneyHandoff({
    scene: sceneApi,
    entryQueue,
    note,
    journeyModule: journeyModuleP,
    bakedGeomReady,
    takeBusts,
    // already includes ?nointro, ?capture and reduced motion
    skipIntro,
    // ?introat — the choreography is pinned at a progress and must not run
    frozen: introAt !== null,
    introSeconds: INTRO_S,
    onNavigate: (chapter) => setLogoAway(chapter !== 'mission'),
    onRail: heroCues.railReady,
  });
} else {
  takeBusts?.();
  heroCues.unavailable();
}

/** Push a draft Hero scale onto the LIVE opening camera. The #macro-entry
 *  canvas and the #stage scene must be framed by the same FOV — the entry's
 *  own `site.style.transform` scale is derived from THIS camera's z (see
 *  hero-spores' handoff), so a scale the camera took but the entry did not
 *  would leave the landing misregistered. Called only from ?tune=1's
 *  composition preview; `s === 1` restores the authored fov exactly. */
function openAtScale(s) {
  if (!sceneApi) return;
  const intro = sceneApi.intro;
  if (sceneApi.releaseIntroCamera && intro?.started && !intro.complete) {
    sceneApi.setView(openingView(heroMode.resolve(), intro.growthProgress, s));
  }
  railRefresh();
}

/* ── ?tune=1 — LIVE COMPOSITION PREVIEW (Astra R1) ────────────────────
   The growth intro is deliberately one-shot (disposed canvases, retired
   animators), so the HUD's timing values are live URL edits applied by a
   REPLAY, and only the two COMPOSITION values preview in place. While the
   Mission camera is the writer — the growth animator has released the view
   or never took it — a composition slider moves the stylesheet variables and
   eases the camera to the draft pose on the existing view/rail path. While
   the growth camera owns the view this is a no-op: the opening solve is the
   authority then, and the replay is the comparison. */
function applyHeroShift(draft) {
  /* THE DRAFT BECOMES THE PAGE'S COMPOSITION, FOR EVERY LATER READER (see
     liveTuning). This runs before the camera is re-solved, so the preview,
     the transport's next per-frame re-solve and the stylesheet variables all
     read ONE configuration — `draft` is the HUD's full set of values, and
     the boot `enabled` flag is carried across by construction. */
  liveTuning = createTuning({ ...draft, enabled: T.enabled });
  applyHeroVars(liveTuning);
  if (!sceneApi) return false;
  const intro = sceneApi.intro;
  if (sceneApi.releaseIntroCamera && intro?.started && !intro.complete) return false;
  sceneApi.setView(heroMode.viewFor(heroMode.resolve(), liveTuning), 0.15);
  // The Hero scale slider is the same kind of value: a pure function of the
  // viewport, applied live to the Mission camera AND to the #macro-entry
  // handoff's own framing, so the 2D canvas keeps landing on the specimen
  // while the slider moves (see openAtScale below).
  openAtScale(liveTuning.heroScale);
  // The transport holds its own frame; hand it the new configuration so the
  // frame it renders NEXT is the preview, not the pose this call just left.
  tuneTransport?.refresh?.();
  railRefresh();
  return true;
}

/* The panel was mounted at the TOP of this file, before the scene was
   built — see the block beside `const T = getTuning()`. What is left here
   is only the late-bound half: the live COMPOSITION preview needs
   sceneApi, so `previewShift` is armed here rather than at mount time.
   Until this line runs the HUD's composition callback is a no-op. */
previewShift = applyHeroShift;
