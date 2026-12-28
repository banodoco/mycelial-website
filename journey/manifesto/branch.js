import { createManifestoFit } from './fit.js';
import { copyFontListener } from '../layout/purpose-copy-fit.js';
import { innerSize } from '../../visible-viewport.js';
import { manifestoLinks } from '../../content/manifesto-links.js';
import { attachManifestoLinkTooltip } from '../../manifesto-link-tooltip.js';
import { createHeroBodyFogClaim } from '../chapters/hero-body-fog.js';
import { claimInput, releaseInput } from '../ownership.js';
import { createGlide, GLIDE_MIN_SECONDS, sampleGlide, glideVelocity, glidePhase, glideAnchor, viewOf } from './glide.js';
import { createEntryFlight, sampleEntryFlight } from './entry-flight.js';
import { applyCameraRoll } from '../camera-roll.js';
import { attachManifestoNote } from '../../manifesto-note.js';
import { CONTENT } from '../../content/content.js';
import { manifestoConcepts } from '../../content/manifesto-concepts.js';
import { manifestoVerse } from '../../content/manifesto-verse.js';
import { manifestoPose, mobileFieldCenter, isMobileManifesto, smoother, ascentAt, lineSecondsFor, mobileReadingSchedule, CAMERA_SECONDS, MANIFESTO_HOLDS, WORD_STAGGER_SECONDS, WORD_REVEAL_SECONDS, WORD_VISIBLE_SECONDS } from './pose.js';

// The opening beat the navigation rides when the camera starts on Purpose's
// own rest, and the longer departure when it starts from another section.
// 2.2 -> 3.0 (2026-10-06 — Hannah: the row "closes in ... too quick"),
// level with the ~3 s flight down to Ownership.
const RAIL_OPEN_SECONDS = 3.0;
export const DEPART_SECONDS = 3.2;
// the least time a glide may take to swing onto a destination pressed late
const RETARGET_SECONDS = 2.6;
// how long the colony's copies of the epilogue's bodies take to rise in
const SEAT_IN_SECONDS = 3.0;
// Non-Purpose entries keep final.group hidden until pose.field opens (~1.34 s);
// delay the background seat cascade until after visibility opens so all ~80
// seats never snap on mid-ramp, then unfold organically across the spiral.
const SEAT_STAGGER_DELAY = 1.45;
const SEAT_STAGGER_SECONDS = 3.35;
// Let the six coloured accents start to emerge before answering them.
// The closing links share their colours but keep their own beats.
const STRAND_DELAY_SECONDS = 0.3;
// how long the page's own copy takes to arrive (keep in step with site.css
// j-manifesto-reenter); it is released so that it finishes as the glide lands
const CHROME_FADE_MS = 1600;
// The surrounding aerial field recedes while the camera is still high, on
// the glide's own phase; the destination keeps its own presence.
const fieldPresenceAt = e => 1 - smoother((e - 0.05) / 0.45);
// Log-space interpolation for descent fog: matches the camera's exponential
// height fall (70 -> 2.66) so the hero fog envelope closes across the whole
// glide rather than crashing through [7, 20] in the final 200 ms.
const logMix = (a, b, t) => (t <= 0 ? a : t >= 1 ? b
  : (a > 0 && b > 0 ? a * Math.pow(b / a, t) : a + (b - a) * t));

/**
 * Manifesto is a reversible branch of the existing scene. Its single progress
 * value is stepped by journey.js inside the journey animator; this module owns
 * no timer, renderer, or animation loop.
 */
export function createManifestoBranch(sceneApi, { onTravelLock = () => {}, onReturn = null, onNavigate = null, scroll = null, field = null, anchorPose = null } = {}) {
  const root = document.createElement('section');
  root.className = 'j-manifesto';
  root.style.setProperty('--stagger', `${WORD_STAGGER_SECONDS}s`);
  root.style.setProperty('--word-reveal-duration', `${WORD_REVEAL_SECONDS}s`);
  root.id = 'manifesto';
  root.hidden = true;
  root.setAttribute('aria-label', CONTENT.manifesto.title);
  root.innerHTML = `
    <div class="j-manifesto-panel" role="region" aria-labelledby="j-manifesto-title" tabindex="-1">
      <h1 id="j-manifesto-title"></h1>
      <div class="j-manifesto-lines"></div>
    </div>`;
  const title = root.querySelector('#j-manifesto-title');
  const lines = root.querySelector('.j-manifesto-lines');
  // Start at the CSS fallback so the first desktop fit needn't propagate
  // this inherited variable through the whole freshly measured manuscript.
  lines.style.setProperty('--lift', '0px');
  // The fixed signature supplies the visible title. The clipped heading
  // labels the reading region, so it needs no animated layers per letter.
  title.textContent = CONTENT.manifesto.title;
  title.setAttribute('aria-label', CONTENT.manifesto.title);
  // A word enters as stacked layers whose OPACITY alone
  // animates (see "THE WORDS ARRIVE AS LAYERS", mycelial.css): its real
  // content, wrapped in .j-manifesto-base, is the sharp layer, and an
  // aria-hidden .j-manifesto-fx draws blurred/gold copies from data-w as
  // pseudo-content with empty alt text, so copy and screen readers see the
  // text once. The word's own leading space stays outside the wrapper, so
  // the layers anchor where its first letter is even when that space wraps.
  // Words with a break opportunity inside (hyphens) keep the plain
  // opacity-only entrance: the layers cannot wrap.
  function inkWord(el, lead, content, text) {
    if (!text || /[-\u2010-\u2015/]/.test(text)) { el.append(lead, ...content); return false; }
    const base = document.createElement('span');
    base.className = 'j-manifesto-base';
    base.append(...content);
    const fx = document.createElement('span');
    fx.className = 'j-manifesto-fx';
    fx.setAttribute('aria-hidden', 'true');
    fx.setAttribute('data-w', text);
    el.setAttribute('data-w', text);
    el.append(lead, fx, base);
    return true;
  }
  // The approved body is six stanzas of verse, with its animated words
  // in the accessibility tree so the inline note is keyboard accessible.
  // One paragraph per entry of CONTENT.manifesto.lines; falls back to one
  // per sentence of the body.
  // 2026-11-12: each verse line of a stanza (`\n` in the content) is its own
  // block, .j-manifesto-verse, so it starts on a new line on every viewport
  // and wraps with a hanging indent; its words take their beats, held breath
  // included, from content/manifesto-verse.js, like every clock below.
  const sentences = CONTENT.manifesto.lines
    || CONTENT.manifesto.body.match(/[^.!?]+[.!?]+/g) || [CONTENT.manifesto.body];
  const lineEls = [];
  const lastWordBeats = [];
  const lineHasName = [];
  const lineInk = [];
  const chapterLinks = [];
  let note = null;
  for (const sentence of sentences) {
    const stanza = lineEls.length;
    const line = document.createElement('p');
    line.className = 'j-manifesto-line';
    // Keep the inline citation before the first paragraph's closing punctuation.
    const closingPunctuation = stanza === 0 && CONTENT.manifesto.note ? sentence.match(/[.!?]+$/)?.[0] || '' : '';
    const { words, beats, lineStarts } = manifestoVerse(closingPunctuation ? sentence.slice(0, -closingPunctuation.length) : sentence);
    const concepts = manifestoConcepts(words, stanza);
    const destinations = stanza === sentences.length - 1 ? manifestoLinks(words) : new Map();
    // Highlight the brand name within the manifesto.
    const isName = (i) => /^Mycelial\b/.test(words[i] || '');
    // Multiword names share their first word’s warm reveal beat.
    const beatOf = (i) => isName(i) && i > 0 && isName(i - 1) ? beatOf(i - 1) : beats[i];
    let phraseThread = null, phraseBeat = 0, chapterLink = null, verse = line;
    let lastWordBeat = 0;
    const inkList = [];   // this line's layered words, in reveal order (see inkTick)
    words.forEach((word, i) => {
      if (lineStarts.includes(i)) {
        verse = document.createElement('span');
        verse.className = 'j-manifesto-verse';
        line.appendChild(verse);
        // A dormant phrase thread never crosses a verse break unbroken.
        if (phraseThread) {
          phraseThread = document.createElement('span');
          phraseThread.className = 'manifesto-phrase-thread';
          phraseThread.style.setProperty('--phrase-beat', phraseBeat);
          verse.appendChild(phraseThread);
        }
      }
      const span = document.createElement('span');
      span.className = isName(i) ? 'j-manifesto-word is-name' : 'j-manifesto-word';
      const beat = beatOf(i);
      span.setAttribute('style', `--w:${beat}`);
      lastWordBeat = Math.max(lastWordBeat, beat);
      // The space rides inside an (inline) span, so wrapping is unchanged —
      // on the word BEFORE it normally, but after the name it opens the next
      // word instead, keeping the name grouped through its reveal. The space
      // closing a verse line collapses at its end but keeps the copied text
      // and the accessible name reading as prose.
      const lead = i > 0 && isName(i - 1) && !isName(i) ? ' ' : '';
      const concept = concepts.get(i);
      const destination = destinations.get(i);
      const strand = concept?.id || destination?.concept;
      if (strand) span.setAttribute('data-strand', strand);
      const endsThread = concept?.id === 'kinship' && i === concept.end;
      const trail = i < words.length - 1 && !(isName(i) && !isName(i + 1)) ? ' ' : '';
      // A receding phrase arrives without the warm flush (mycelial.css).
      if (concept?.id === 'hollow') span.classList.add('is-hollow');
      if (concept) {
        // The outer span keeps the existing ink/opacity clock. Only the inner
        // ink changes colour, so a paired pulse cannot reveal future words.
        const ink = document.createElement('span');
        ink.className = `manifesto-concept concept-${concept.id} concept-${concept.role} concept-position-${concept.offset || 0}`;
        ink.style.setProperty('--concept-index', concept.offset || 0);
        if (concept.id === 'imagination' || concept.id === 'vitality' || concept.id === 'synthesis') {
          [...concept.ink].forEach((character, characterIndex) => {
            const glyph = document.createElement('span');
            glyph.className = concept.id === 'synthesis' ? 'manifesto-synthesis-glyph'
              : concept.id === 'imagination' ? 'manifesto-spectrum-glyph' : 'manifesto-vitality-glyph';
            if (concept.id === 'synthesis') glyph.style.setProperty('--synthesis-position', `${100 * (concept.characterOffset + characterIndex) / (concept.characterTotal - 1)}%`);
            glyph.style.setProperty('--spectrum-index', concept.characterOffset + characterIndex);
            glyph.style.setProperty('--glyph-delay', `${characterIndex * 24}ms`);
            glyph.style.setProperty('--jitter-phase', `${((concept.characterOffset + characterIndex) * 47) % 173}ms`);
            glyph.textContent = character;
            ink.appendChild(glyph);
          });
        } else {
          ink.textContent = concept.ink || word;
        }
        const suffix = endsThread ? '' : concept.suffix || '';
        if (inkWord(span, lead, [ink, suffix, endsThread ? '' : trail], `${concept.ink || word}${suffix}`))
          inkList.push({ el: span, w: beat, accent: !concept.offset && strand,
            featured: concept.role === 'organism' });
      } else if (destination) {
        if (i === destination.start) {
          const link = document.createElement('a');
          // 2026-11-12: tinted by its strand (.is-tinted, mycelial.css).
          link.className = 'manifesto-chapter-link is-phrase' + (destination.end > destination.start ? ' is-connected' : '')
            + (destination.concept ? ` is-tinted concept-${destination.concept}` : '');
          link.href = `#/${destination.chapter}`;
          link.setAttribute('aria-disabled', 'true');
          link.tabIndex = -1;
          const hint = attachManifestoLinkTooltip(link, destination.label);
          link.addEventListener('click', event => {
            if (!onNavigate || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            if (link.getAttribute('aria-disabled') !== 'true') onNavigate(destination.chapter);
          });
          chapterLinks.push({ link, hint, paragraph: stanza, beat: beatOf(destination.end) });
          chapterLink = link;
          verse.appendChild(link);
        }
        const ink = document.createElement('span');
        // The strand's swell starts on the link word's own beat, like a concept's.
        ink.className = 'manifesto-link-ink' + (destination.concept ? ` manifesto-concept concept-${destination.concept} concept-organism` : '');
        const text = word.match(/^[A-Za-z]+/)?.[0] || word;
        ink.textContent = text;
        if (inkWord(span, lead + (i > destination.start ? ' ' : ''), [ink], text))
          inkList.push({ el: span, w: beat, accent: i === destination.start && strand });
      } else {
        if (inkWord(span, lead, [word + trail], word)) inkList.push({ el: span, w: beat });
        else span.textContent = `${lead}${word}${trail}`;
      }
      // A single inline decoration flows across words and line breaks. It is
      // outside word opacity, so the thread is never chopped into word pulses.
      if (concept?.id === 'kinship' && i === concept.start) {
        phraseThread = document.createElement('span');
        phraseThread.className = 'manifesto-phrase-thread';
        phraseBeat = beat;
        phraseThread.style.setProperty('--phrase-beat', beat);
        verse.appendChild(phraseThread);
      }
      (phraseThread || chapterLink || verse).appendChild(span);
      if (destination && i === destination.end) {
        chapterLink = null;
        // Punctuation follows the same word clock, outside the decorated link.
        const suffix = word.replace(/^[A-Za-z]+/, '');
        if (suffix) {
          const punctuation = document.createElement('span');
          punctuation.className = 'j-manifesto-word';
          punctuation.style.setProperty('--w', beat);
          if (inkWord(punctuation, '', [suffix], suffix)) inkList.push({ el: punctuation, w: beat });
          verse.appendChild(punctuation);
        }
        // The inter-word space belongs to the link; the following space does not.
        if (trail) verse.append(trail);
      }
      if (endsThread) {
        phraseThread = null;
        if (concept.suffix) {
          const punctuation = document.createElement('span');
          punctuation.className = 'j-manifesto-word';
          punctuation.style.setProperty('--w', beat);
          if (inkWord(punctuation, '', [concept.suffix], concept.suffix)) inkList.push({ el: punctuation, w: beat });
          verse.appendChild(punctuation);
        }
        // Keep punctuation and the following separator outside the decorated phrase.
        if (trail) verse.append(trail);
      }
    });
    if (stanza === 0 && CONTENT.manifesto.note) {
      const marker = document.createElement('span');
      marker.className = 'j-manifesto-word manifesto-note-marker';
      marker.style.setProperty('--w', lastWordBeat + 1);
      lastWordBeat += 1;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'manifesto-note-trigger';
      button.textContent = '1';
      button.setAttribute('aria-label', 'Read note 1 about fungi');
      marker.append(button, closingPunctuation);
      verse.appendChild(marker);
      note = attachManifestoNote(button, CONTENT.manifesto.note);
    }
    lines.appendChild(line);
    lineEls.push(line);
    lastWordBeats.push(lastWordBeat);
    lineInk.push(inkList);
    lineHasName.push(words.some((_, i) => isName(i)));
  }
  /* NO CONTROLS ON THE PAGE (2026-10-03/04 — Hannah: "remove pause in
     general", then "remove the return button and just leave a reveal all
     button", then "let's just remove reveal all too"). The reading is one
     uninterrupted gesture; Escape, the logo and the navigation row all leave
     it. Focus rests on the reading region itself. */
  const panel = root.querySelector('.j-manifesto-panel');
  document.body.appendChild(root);
  const fitDesktop = createManifestoFit(root, panel, lines, lineEls);
  let fitWarmKey = '';
  const fitLoadedFont = copyFontListener(() => {
    fitWarmKey = '';
    fitDesktop({ fontsChanged: true });
  });
  document.fonts?.addEventListener('loadingdone', fitLoadedFont);
  let fontPendingTimer = null;
  // Warm both manuscript weights before the first ink, within a bounded wait,
  // to avoid rewrapping visible desktop paragraphs on ordinary font arrivals.
  if (document.fonts?.load) {
    root.classList.add('is-font-pending');
    const releaseFontPending = () => {
      if (fontPendingTimer === null) return;
      clearTimeout(fontPendingTimer);
      fontPendingTimer = null;
      if (!root.isConnected) return;
      root.classList.remove('is-font-pending');
      // The pending flag is itself a fit input. Fit with its final value
      // before paint so the resize observer can reuse the same result.
      if (active && !root.hidden) fitDesktop({ force: true });
    };
    // A stalled download must still admit readable fallback ink. loadingdone
    // keeps the fit current if the requested font eventually becomes usable.
    fontPendingTimer = setTimeout(releaseFontPending, 2500);
    const fontSources = [lineEls[0], lines.querySelector('.is-name')].filter(Boolean);
    const fonts = new Set(fontSources.map(element => {
      const style = getComputedStyle(element);
      return `${style.fontStyle} ${style.fontWeight} 17px ${style.fontFamily}`;
    }));
    Promise.allSettled([...fonts].map(font => document.fonts.load(font, lines.textContent)))
      .then(() => {
        if (fontPendingTimer !== null) releaseFontPending();
        // After the fallback deadline the real weights can finish while
        // other downloads still delay the document's loadingdone event.
        else if (root.isConnected) fitLoadedFont();
      });
  }
  // Stanzas are priced by their beats, verse-line breaths included (pose.js).
  // ...and held where the content says a stanza stands alone (pose.js).
  const lineSeconds = lineSecondsFor(sentences.map(s => manifestoVerse(s).span), MANIFESTO_HOLDS);
  const mobileSchedule = mobileReadingSchedule(lineSeconds, lastWordBeats);
  let readingStarts = lineSeconds, readingAdmissions = lineSeconds;
  const strokeLine = lineInk.findIndex(words => words.some(word => word.accent === 'synthesis'));
  const strokeBeat = lineInk[strokeLine]?.find(word => word.accent === 'synthesis')?.w;
  let cameraSeconds = CAMERA_SECONDS;
  let scrollReading = false;

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const camera = sceneApi.camera;
  const controls = sceneApi.controls;
  let active = false;
  let networkVisible = false;
  let paused = false;
  let direction = 0;
  let u = 0;
  let elapsed = 0;
  let lastWall = null;   // see update(): the flight keeps wall time
  let entryFlight = null;
  // The way down is ONE glide (glide.js) on ONE clock: `glideT` seconds of
  // `glide.seconds`. Everything else the descent moves — the colony's clock
  // `u`, the ring copies' light, the field's presence, Purpose's world, the
  // fog — rides that glide's eased phase from the value on screen when the
  // glide began, so a new destination pressed mid-descent (a fresh glide
  // from the pose on screen) continues each of them without a step.
  let glide = null, glideT = 0;
  let pricedGlide = null; // secondsTo's projection grid can serve the subsequent returnTo
  let glideFrom = null;     // { u, seat, presence, stay, fogNear, fogFar } at the glide's start
  let shown = null, shownBefore = null, shownSeconds = 0;   // the presented frames
  let fogBase = null;       // the fog range the last frame was composed from
  let stayTo = 1, lastStay = 1, lastPresence = 1;
  const bodyFog = createHeroBodyFogClaim(sceneApi);
  const fogSlots = [];
  const fogSeen = new Set();
  sceneApi.groups.sway.traverse((object) => {
    for (const material of [].concat(object.material || [])) {
      const uniforms = material.uniforms;
      for (const key of ['fogNear', 'fogFar']) {
        const slot = uniforms && uniforms[key];
        if (slot && !fogSeen.has(slot)) { fogSeen.add(slot); fogSlots.push({ slot, key, base: slot.value }); }
      }
    }
  });
  let from = null;
  let finish = null;
  // A Return may land somewhere other than where the branch was opened —
  // the logo's "home" lands on the hero. `landing` is that pose (shaped like
  // `from`): the rest the current glide lands on.
  let landing = null;
  // Non-Purpose entries fly from the displayed frame into a future frame
  // of the aerial ascent. Keep the departure's fog during the opening;
  // Purpose remains the colony's spatial anchor, not a camera waypoint.
  let depart = null;
  let departW = 0;
  // The colony's copies of the epilogue ring: 1 aloft, fading out through
  // a Return (finished by 70% of the glide's phase) while the real ring returns.
  let seatLight = 1;
  let previousScrollEnabled = true;
  let previousControlsEnabled = true;
  let shownLines = 0, admittedLines = 0;
  let previousFocus = null;
  let closingTimer = 0;
  let chromeReleased = false;
  /* THE PAGE'S OWN COPY ARRIVES WITH THE CAMERA, NOT AFTER IT (2026-10-04 —
     Hannah: going home from the Manifesto, "the main text appears all of a
     sudden"). It used to be held hidden until touchdown and then faded in
     over 0.9s on an ease-out — half of it in the first 0.3s, on the very
     frame the camera stopped. It is now released CHROME_FADE_MS before the
     glide lands, into a long ease-in-out (site.css j-manifesto-reenter), so
     it gathers while the camera settles and is finished as it lands — the
     same arrival an ordinary jump gives it, and nothing is still fading
     after touchdown. */
  function releaseChrome() {
    if (chromeReleased) return;
    chromeReleased = true;
    document.body.classList.remove('j-manifesto-open');
    document.body.classList.add('j-manifesto-closing');
    clearTimeout(closingTimer);
    closingTimer = setTimeout(() => document.body.classList.remove('j-manifesto-closing'), CHROME_FADE_MS + 100);
  }

  function capture() {
    return {
      position: camera.position.clone(),
      target: controls.target.clone(),
      up: camera.up.clone(),
      roll: camera.userData?.journeyRoll || 0,
      fov: camera.fov,
      far: camera.far,
      fogNear: sceneApi.scene.fog?.near,
      fogFar: sceneApi.scene.fog?.far,
    };
  }
  function blendToward(pose, there, w) {
    for (const k of ['position', 'target']) {
      for (const a of ['x', 'y', 'z']) pose[k][a] += (there[k][a] - pose[k][a]) * w;
    }
    pose.fov += (there.fov - pose.fov) * w;
    pose.roll = (pose.roll || 0) + ((there.roll || 0) - (pose.roll || 0)) * w;
  }
  /** How far the current glide has come: its time fraction and eased phase. */
  const glideK = () => (glide && glide.seconds > 0 ? Math.min(1, glideT / glide.seconds) : 1);
  /** The presented camera as a glide reads it: its forward and image up,
   *  exactly as lookAt builds them from the pose just applied (an explicit
   *  up, or the site's world-up bank). */
  function presented(pose) {
    let view;
    if (pose.up) {
      const p = pose.position, t = pose.target;
      const d = { x: t.x - p.x, y: t.y - p.y, z: t.z - p.z }, n = Math.hypot(d.x, d.y, d.z);
      const f = { x: d.x / n, y: d.y / n, z: d.z / n };
      const k = pose.up.x * f.x + pose.up.y * f.y + pose.up.z * f.z;
      const U = { x: pose.up.x - f.x * k, y: pose.up.y - f.y * k, z: pose.up.z - f.z * k }, m = Math.hypot(U.x, U.y, U.z);
      view = { f, U: { x: U.x / m, y: U.y / m, z: U.z / m } };
    } else view = viewOf(pose);
    return { position: { ...pose.position }, target: { ...pose.target }, forward: view.f, up: view.U, fov: pose.fov };
  }
  function apply(value, frameSeconds = 0) {
    const descending = direction < 0 && glide;
    const climb = manifestoPose(from, value * CAMERA_SECONDS, camera.aspect);
    let pose = climb;
    // the world's depth at the two ends of the flight, blended like the pose
    let fogNear0 = from.fogNear, fogFar0 = from.fogFar;
    let e = 0;
    if (descending) {
      e = glidePhase(glideK());
      // The camera is the glide's; the climb at the colony's clock `u`
      // supplies only what the field and the air read (field, atmosphere).
      pose = { ...sampleGlide(glide, glideK()), field: climb.field, atmosphere: climb.atmosphere };
      fogNear0 = glideFrom.fogNear + (landing.fogNear - glideFrom.fogNear) * e;
      fogFar0 = glideFrom.fogFar + (landing.fogFar - glideFrom.fogFar) * e;
    } else {
      if (depart && departW > 0) {
        blendToward(pose, depart, departW);
        fogNear0 += (depart.fogNear - fogNear0) * departW;
        fogFar0 += (depart.fogFar - fogFar0) * departW;
      }
      if (entryFlight && elapsed < entryFlight.seconds) {
        const flight = sampleEntryFlight(entryFlight, elapsed);
        for (const key of ['position', 'target', 'fov', 'roll', 'up', 'viewAngles']) pose[key] = flight[key];
      }
    }
    fogBase = { near: fogNear0, far: fogFar0 };
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    controls.target.set(pose.target.x, pose.target.y, pose.target.z);
    camera.fov = pose.fov;
    camera.far = Math.max(from.far, pose.position.y * 3);
    camera.updateProjectionMatrix();
    if (pose.up) {
      // This flight owns its complete orientation, including through a
      // vertical direction. World-up lookAt would flip its yaw at the pole.
      camera.up.set(pose.up.x, pose.up.y, pose.up.z);
      camera.userData ||= {};
      camera.userData.journeyRoll = pose.roll;
      camera.lookAt(controls.target);
    } else applyCameraRoll(camera, controls.target, pose.roll);
    if (frameSeconds > 0) { shownBefore = shown; shownSeconds = frameSeconds; }
    shown = presented(pose);
    // Keep the outer field legible through the settled frame. The previous
    // range let the perimeter disappear into fog before its scheduled
    // arrivals could read as a continuous surround. On descent, ride the
    // glide's own phase in log-space from the presented fog to the landing's
    // rest fog instead of holding pose.atmosphere pinned at 1 until u < 0.22.
    const mobileBodyFog = isMobileManifesto(camera.aspect);
    if (descending) {
      const curNear = logMix(glideFrom.atmoNear, landing.fogNear, e);
      const curFar = logMix(glideFrom.atmoFar, landing.fogFar, e);
      if (sceneApi.scene.fog) {
        sceneApi.scene.fog.near = curNear;
        sceneApi.scene.fog.far = curFar;
      }
      bodyFog.set(mobileBodyFog && e < 1 ? 1 : 0, curNear, curFar);
      for (let i = 0; i < fogSlots.length; i++) {
        const { slot, base } = fogSlots[i];
        if (mobileBodyFog && bodyFog.owns(slot)) continue;
        slot.value = logMix(glideFrom.slotStart[i], base, e);
      }
    } else {
      const far = Math.max(190, pose.position.y * 2.8);
      if (sceneApi.scene.fog) {
        sceneApi.scene.fog.near = fogNear0 + (far * 0.55 - fogNear0) * pose.atmosphere;
        sceneApi.scene.fog.far = fogFar0 + (far - fogFar0) * pose.atmosphere;
      }
      bodyFog.set(mobileBodyFog ? pose.atmosphere : 0, far * 0.55, far);
      for (const { slot, key, base } of fogSlots) {
        if (mobileBodyFog && bodyFog.owns(slot)) continue;
        const end = key === 'fogNear' ? far * 0.55 : far;
        slot.value = base + (end - base) * pose.atmosphere;
      }
    }
    // The field reads fog in this same composition slot, after the branch
    // expands it; the director resets the scene range before each frame.
    // Landing elsewhere, Purpose's world recedes while the camera is still
    // high, before its background proxies become close foreground objects.
    // Purpose's own return retains its destination through the field lease.
    if (field?.isPreparing) return;
    const stay = descending ? glideFrom.stay + (stayTo - glideFrom.stay) * smoother(e / 0.4) : 1;
    const fieldPresence = descending ? glideFrom.presence * fieldPresenceAt(e) : 1;
    lastStay = stay; lastPresence = fieldPresence;
    networkVisible = !!field && pose.field > 0;
    if (field) field.setManifesto(pose.field * fieldPresence, value * CAMERA_SECONDS, null, camera.aspect, seatLight, stay, direction < 0, direction < 0 ? 1 - stay : 0);
  }
  /* NOTHING HERE SCROLLS. Every line is laid out from the start (unshown
     lines are only uninked), so a new line never reflows the ones above it.
     When the newest inked line would fall below the reading box — short or
     narrow screens — the whole column LIFTS by exactly that overflow, on a
     slow ease, and the oldest lines dissolve through the box's top edge
     (`.is-lifted`'s mask). The text rises with the camera instead of asking
     the visitor to scroll a box. Measured when the count, viewport, or text layout changes; per frame
     the reveal and admission counts are enough. */
  let liftKey = '';
  function liftColumn() {
    const { width, height } = innerSize();
    if (width > 720 || scrollReading) {
      lines.style.setProperty('--lift', '0px');
      lines.classList.remove('is-lifted');
      return;
    }
    const key = `${shownLines}|${width}x${height}`;
    if (key === liftKey) return;
    liftKey = key;
    const last = lineEls[shownLines - 1];
    // Keep fractional layout geometry: offsetTop/clientHeight round separately,
    // and a phantom 1px overflow used to enable a 3.2rem fade over fitting text.
    // All paragraphs share the same animated translate, so subtracting their
    // rects cancels it, including while the previous lift is still easing.
    const box = lines.getBoundingClientRect().height;
    const padding = parseFloat(getComputedStyle(lines).paddingTop) || 0;
    const bottom = last
      ? last.getBoundingClientRect().bottom - lineEls[0].getBoundingClientRect().top + padding
      : 0;
    const overflow = bottom - box;
    const lift = Number.isFinite(overflow) && overflow > 1 ? Math.ceil(overflow) : 0;
    if (lines.style && lines.style.setProperty) lines.style.setProperty('--lift', `${-lift}px`);
    lines.classList.toggle('is-lifted', lift > 0);
  }
  let followEnabled = false, followPending = false;
  let followFrom = 0, followTo = 0, followStart = 0, followEnd = 0, followHeight = 0;
  const FOLLOW_SECONDS = 2.8;
  const FOLLOW_IDLE_SECONDS = 3;
  let followResumeAt = Infinity;
  let readingHeld = false, readingTouchHeld = false;
  let readingInsetConsumed = 0, readingTopPadding = 0;
  let readingInsetRetired = false;
  let readingFits = false, readingRoom = 0;
  // Plan the early reading move against the next paragraph, but keep its
  // invisible height out of the native scroll range until its ink starts.
  function withAdmittedLayout(read) {
    const pending = lineEls.filter((line, i) => scrollReading && i < admittedLines && line.hidden);
    pending.forEach(line => { line.hidden = false; });
    try { return read(); }
    finally { pending.forEach(line => { line.hidden = true; }); }
  }
  function measureReadingPadding() {
    if (!scrollReading || reduceMotion.matches) return;
    if (admittedLines <= 0) {
      // No paragraph to measure yet. Set the opening insets before the
      // first layout instead of forcing a layout at the default padding.
      lines.style.setProperty('--reading-pad-top', '0px');
      lines.style.setProperty('--reading-pad-bottom', '0px');
      return;
    }
    const height = lines.clientHeight;
    if (!(height > 0)) return;
    // The opening paragraph is admitted and shown on the same beat.
    // Later paragraphs always get a fixed bottom inset. Leave the one
    // temporary layout of hidden text to followParagraph's target read.
    const inset = readingInsetRetired ? 0
      : Math.max(24, (height - lineEls[0].getBoundingClientRect().height) / 2);
    readingTopPadding = Math.max(0, inset - readingInsetConsumed);
    lines.style.setProperty('--reading-pad-top', `${readingTopPadding}px`);
    lines.style.setProperty('--reading-pad-bottom', `${admittedLines === 1 ? inset : 12}px`);
  }
  // The opening inset centres the first paragraph, but is not permanent
  // scrollable content. Consume it as the reader moves past it, subtracting
  // the same amount from scroll and follow coordinates to hold visible ink
  // still. Returning to the top later then reaches the actual first line.
  function moveReading(requestedTop) {
    let position = requestedTop;
    if (scrollReading && followEnabled && !readingHeld && admittedLines >= 2 && readingTopPadding > 0) {
      const top = requestedTop ?? lines.scrollTop;
      const consumed = Math.min(readingTopPadding, Math.max(0, top));
      if (consumed > 0) {
        readingInsetConsumed += consumed;
        readingTopPadding -= consumed;
        if (readingTopPadding <= 0) readingInsetRetired = true;
        followFrom -= consumed;
        followTo -= consumed;
        lines.style.setProperty('--reading-pad-top', `${readingTopPadding}px`);
        position = top - consumed;
        // Removing padding from a column that already fits cannot create
        // overflow. While the inset absorbs the whole move, writing zero
        // or reading the edges would force layout for every camera tick.
        // Scroll events, new text, fonts and resize remeasure the column.
        if (requestedTop != null && !position) {
          if (readingFits) return;
          if (readingRoom > consumed) {
            readingRoom -= consumed;
            return;
          }
        }
      }
    }
    if (position != null) lines.scrollTop = position;
    updateReadingEdges();
  }
  function followParagraph(mode = 'reveal') {
    if (!followEnabled || admittedLines <= 0) return;
    followPending = true;
    const box = lines.getBoundingClientRect();
    followFrom = lines.scrollTop;
    followTo = withAdmittedLayout(() => {
      const paragraph = lineEls[admittedLines - 1].getBoundingClientRect();
      // The reading aperture has a fixed border box. Its ResizeObserver
      // remeasures this target when the viewport or typography changes.
      // Reading clientHeight before every inset write would make the
      // animation styles and the scrollTop adjustment flush separately.
      followHeight = lines.clientHeight;
      const target = admittedLines === 1
        ? followFrom + paragraph.top - box.top + paragraph.height / 2 - followHeight / 2
        : followFrom + paragraph.bottom - box.top - followHeight + 24;
      return Math.max(0, Math.min(lines.scrollHeight - followHeight, target));
    });
    if (mode === 'reveal') {
      const index = admittedLines - 1;
      // Admit layout once the previous paragraph is visibly readable.
      // Scroll leads the original incoming ink beat by up to two seconds.
      followStart = elapsed;
      followEnd = Math.max(readingAdmissions[index] + FOLLOW_SECONDS, followStart + 0.6);
    } else if (mode === 'catchup') {
      // A reader returning from manual scrolling gets a fresh gentle move,
      // even when the scheduled reveal deadline is long past.
      followStart = elapsed;
      followEnd = elapsed + FOLLOW_SECONDS;
    } else {
      // Remeasure without postponing the existing deadline. Rebase on the
      // visible position so font/layout changes cannot introduce a jump.
      followStart = Math.max(followStart, elapsed);
    }
  }
  function updateReadingFollow() {
    if (!followEnabled && !readingHeld && elapsed >= followResumeAt) {
      followEnabled = true;
      followResumeAt = Infinity;
      // Retire the inset only after native touch/momentum has yielded.
      moveReading();
      followParagraph('catchup');
    }
    // At rest (including between paragraphs), avoid flushing layout just
    // to reapply an unchanged scrollTop. Resize, scroll and new targets
    // each rearm the follower.
    if (!followEnabled || !followPending || admittedLines <= 0 || !(followHeight > 0)) return;
    const requestedTop = followFrom + (followTo - followFrom) * smoother(followEnd > followStart ? (elapsed - followStart) / (followEnd - followStart) : 1);
    moveReading(requestedTop);
    followPending = elapsed < followEnd && followFrom !== followTo;
  }
  // Yield during a gesture and its momentum, then gently rejoin the current
  // reveal after three quiet seconds. Never take over while a finger is held.
  function stopReadingFollow(event) {
    if (event.type === 'keydown' && !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) return;
    if (!scrollReading || reduceMotion.matches) return;
    followEnabled = false;
    if (event.type === 'touchstart') readingTouchHeld = true;
    if (event.type === 'touchstart' || event.type === 'pointerdown') readingHeld = true;
    followResumeAt = elapsed + FOLLOW_IDLE_SECONDS;
  }
  function releaseReadingHold(event) {
    if (event.touches?.length) return;
    // Native panning cancels the PointerEvent while the touch is still held.
    if (event.type.startsWith('pointer') && readingTouchHeld) return;
    readingTouchHeld = false;
    readingHeld = false;
    if (!followEnabled && Number.isFinite(followResumeAt)) followResumeAt = elapsed + FOLLOW_IDLE_SECONDS;
  }
  const readingEnds = ['touchend', 'touchcancel', 'pointerup', 'pointercancel'];
  readingEnds.forEach(type => window.addEventListener(type, releaseReadingHold, { passive: true }));
  const readingInputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  readingInputs.forEach(type => panel.addEventListener(type, stopReadingFollow, { passive: true }));
  function updateReadingEdges() {
    const top = scrollReading ? lines.scrollTop : 0;
    const overflow = scrollReading ? lines.scrollHeight - lines.clientHeight : 0;
    readingFits = scrollReading && top === 0 && overflow <= 0;
    const below = scrollReading && top < overflow - 2;
    // At scroll zero, moving the opening inset cannot change either edge
    // while a whole part of the last paragraph still extends below the
    // viewport. Use only its stable box, without padding or animated ink.
    // Leave room for the 2px edge threshold and both rounded scroll sizes.
    readingRoom = 0;
    if (below && top === 0 && readingTopPadding > 0 && shownLines >= 2 && followEnabled) {
      const bottom = lineEls[shownLines - 1].getBoundingClientRect().bottom;
      readingRoom = Math.min(overflow, bottom - lines.getBoundingClientRect().bottom) - 4;
    }
    root.classList.toggle('has-reading-above', top > 2);
    root.classList.toggle('has-reading-below', below);
  }
  function onReadingScroll() {
    if (followEnabled) followPending = true;
    moveReading();
    if (!followEnabled && Number.isFinite(followResumeAt)) followResumeAt = elapsed + FOLLOW_IDLE_SECONDS;
  }
  lines.addEventListener('scroll', onReadingScroll, { passive: true });
  // Font loading and flex reflow can change the reading box without changing
  // either the viewport or the number of revealed paragraphs.
  const refreshLayout = () => {
    liftKey = '';
    if (active && !root.hidden && scrollReading !== (innerSize().width <= 720)) {
      scrollReading = innerSize().width <= 720;
      if (scrollReading) fitWarmKey = '';
      root.classList.toggle('is-scroll-reading', scrollReading);
      followEnabled = scrollReading && !reduceMotion.matches;
      if (scrollReading) claimInput(panel, { modal: true }); else releaseInput(panel);
      lineEls.forEach((line, i) => { line.hidden = scrollReading && i >= shownLines; });
      lines.scrollTop = 0;
    }
    if (active && !root.hidden) { fitDesktop(); liftColumn(); measureReadingPadding(); followParagraph('resize'); updateReadingEdges(); }
  };
  const layoutObserver = new ResizeObserver(refreshLayout);
  window.addEventListener('resize', refreshLayout);
  // The content box shrinks/grows whenever we consume centering padding.
  // That is not a viewport resize: observing it rebases the easing every
  // frame and makes automatic scrolling hesitate against its own motion.
  layoutObserver.observe(lines, { box: 'border-box' });
  lineEls.forEach(line => layoutObserver.observe(line));
  function paintChapterLinks(on = true) {
    for (const entry of chapterLinks) {
      const { link, hint, paragraph, beat } = entry;
      const available = on && active && direction >= 0 && (reduceMotion.matches ||
        elapsed >= readingStarts[paragraph] + beat * WORD_STAGGER_SECONDS + WORD_VISIBLE_SECONDS);
      if (entry.available === available) continue;
      entry.available = available;
      link.setAttribute('aria-disabled', String(!available));
      link.tabIndex = available ? 0 : -1;
      if (!available) hint.close();
    }
  }
  // The entrance layers exist only while a sentence is
  // arriving: ONE timer per sentence, not per word, drops them so the settled
  // page is plain text again (.is-settled, mycelial.css).
  const settleTimers = new Map();
  function settleAfter(el, seconds) {
    clearTimeout(settleTimers.get(el));
    el.classList.remove('is-settled');
    if (reduceMotion.matches) return;
    settleTimers.set(el, setTimeout(() => { settleTimers.delete(el); el.classList.add('is-settled'); }, seconds * 1000 + 200));
  }
  // Only words about to arrive, or arriving, carry promoted layers: each
  // sentence is walked by ONE shared timer that marks a word .is-arriving
  // INK_LEAD_SECONDS before its beat (writes only, no layout read), and one
  // delegated animationend on the column marks it .is-done, dropping its
  // layers while its neighbours are still arriving.
  const INK_LEAD_SECONDS = 0.2;
  const inkRuns = new Map();
  const inkTouched = new Set();
  let inkTimer = null;
  function stopInk() {
    clearTimeout(inkTimer);
    inkTimer = null;
    inkRuns.clear();
    settleTimers.forEach(clearTimeout);
    settleTimers.clear();
    // Keep inkTouched so paintLines resets the previous visit on reopening.
  }
  function inkTick() {
    clearTimeout(inkTimer);
    inkTimer = null;
    const now = performance.now();
    for (const [i, run] of inkRuns) {
      const elapsed = (now - run.t0) / 1000;
      while (run.next < run.words.length
        && run.words[run.next].w * WORD_STAGGER_SECONDS - run.lateness - elapsed < INK_LEAD_SECONDS) {
        const { el, w, accent, featured = false } = run.words[run.next++];
        if (accent) {
          // Only the three story notes sustain into the brush stroke. Keep
          // their common arrival fixed when the attacks move later.
          const beat = w * WORD_STAGGER_SECONDS + (featured ? STRAND_DELAY_SECONDS : 0);
          const hold = i > 0 && i <= strokeLine
            ? Math.max(0, readingStarts[strokeLine] - readingStarts[i] + strokeBeat * WORD_STAGGER_SECONDS - beat) : 0;
          sceneApi.soundscape?.highlight(accent, beat - run.lateness - elapsed, hold, featured);
        }
        el.style.setProperty('--act', `${elapsed}s`);
        el.classList.add('is-arriving');
      }
      if (run.next >= run.words.length) inkRuns.delete(i);
    }
    if (inkRuns.size) inkTimer = setTimeout(inkTick, 120);
  }
  function resetInk(i) {
    inkRuns.delete(i);
    for (const { el } of lineInk[i]) el.classList.remove('is-arriving', 'is-done');
  }
  lines.addEventListener('animationend', event => {
    if (!/^j-manifesto-fx-(gold|both)/.test(event.animationName)) return;
    event.target.closest?.('.j-manifesto-word')?.classList.add('is-done');
  });
  function unsettle(el) {
    clearTimeout(settleTimers.get(el));
    settleTimers.delete(el);
    el.classList.remove('is-settled');
  }
  function countDue(times) {
    let count = 0;
    for (const time of times) if (elapsed >= time) count++;
    return count;
  }
  function paintLines(count, admitted = count) {
    paintChapterLinks();
    const next = Math.max(0, Math.min(sentences.length, count));
    const nextAdmitted = Math.max(next, Math.min(sentences.length, admitted));
    // Resize and font reflow have their own observer. Camera ticks between
    // reading beats don't need to rewrite the lift or read viewport size.
    if (next === shownLines && nextAdmitted === admittedLines && lineEls.length) return;
    const previous = shownLines;
    const layoutChanged = nextAdmitted !== admittedLines;
    shownLines = next;
    admittedLines = nextAdmitted;
    lineEls.forEach((line, i) => {
      if (i >= previous && i < shownLines) {
        // A frame may cross the scheduled beat by a few milliseconds. Catch
        // CSS up to that same clock so its final fade ends with the camera.
        const lateness = Math.max(0, elapsed - readingStarts[i]);
        line.style.setProperty('--reveal-lateness', `${lateness}s`);
        if (!reduceMotion.matches) {
          inkTouched.add(i);
          inkRuns.set(i, { t0: performance.now(), lateness, words: lineInk[i], next: 0 });
          inkTick();
        }
        settleAfter(line, lastWordBeats[i] * WORD_STAGGER_SECONDS + (lineHasName[i] ? 4.2 : WORD_REVEAL_SECONDS) - lateness);
      } else if (i >= shownLines) { unsettle(line); if (inkTouched.delete(i)) resetInk(i); }
      const hidden = scrollReading && i >= shownLines;
      if (line.hidden !== hidden) line.hidden = hidden;
      line.classList.toggle('shown', i < shownLines);
    });
    // begin() measures the open column after applying the desktop fit.
    if (root.hidden) return;
    liftColumn();
    measureReadingPadding();
    if (layoutChanged) followParagraph();
    // A lead may reach the end of the currently available native range.
    // Rebase when ink adds real content rather than jumping to a planned
    // scroll position that the browser previously had to clamp.
    else if (next > previous) followParagraph('resize');
    updateReadingEdges();
  }
  /** Open the branch. `anchor` (a pose plus its fog) is the rest the flight
   *  is authored from when the camera is not already standing on it;
   *  `departFrom` is the presented pose where the entry flight begins. */
  function begin({ anchor = null, departFrom = null } = {}) {
    if (active) return;
    active = true;
    networkVisible = false;
    scrollReading = innerSize().width <= 720;
    if (scrollReading) fitWarmKey = '';
    root.classList.toggle('is-scroll-reading', scrollReading);
    const timedMobile = scrollReading && !reduceMotion.matches;
    readingStarts = timedMobile ? mobileSchedule.reveal : lineSeconds;
    readingAdmissions = timedMobile ? mobileSchedule.admit : lineSeconds;
    cameraSeconds = timedMobile ? mobileSchedule.seconds : CAMERA_SECONDS;
    followEnabled = timedMobile;
    followPending = false;
    followFrom = followTo = followStart = followEnd = followHeight = 0;
    followResumeAt = Infinity;
    readingHeld = readingTouchHeld = false;
    readingInsetConsumed = readingTopPadding = 0;
    readingInsetRetired = false;
    if (scrollReading) claimInput(panel, { modal: true });
    lines.scrollTop = 0;
    paused = reduceMotion.matches;
    direction = reduceMotion.matches ? 0 : 1;
    u = 0;
    elapsed = 0;
    lastWall = null;
    // the colony's copies of the epilogue's bodies rise in over the lift
    // (SEAT_IN_SECONDS); Final keeps its own ring until they are fully up
    seatLight = reduceMotion.matches ? 1 : 0;
    // the pose actually on screen — the caller may have placed the journey
    // (and let the director write its pose) in this same tick
    const here = departFrom ? { ...capture(), ...departFrom } : capture();
    from = anchor ? { ...here, position: anchor.position.clone(), target: anchor.target.clone(),
      fov: anchor.fov, roll: anchor.roll || 0, fogNear: anchor.fogNear, fogFar: anchor.fogFar } : here;
    from.fieldCenter = mobileFieldCenter(field?.seats, from.target);
    depart = anchor && !reduceMotion.matches ? here : null;
    departW = depart ? 1 : 0;
    entryFlight = depart ? createEntryFlight(here, from, camera.aspect) : null;
    landing = null;
    glide = null; glideT = 0; glideFrom = null;
    shown = null; shownBefore = null; shownSeconds = 0;
    finish = null;
    previousFocus = document.activeElement;
    // The menu closes before this branch opens; its former link may still
    // be active during the closing transition, but cannot receive Return.
    if (previousFocus === document.body || previousFocus?.closest?.('#j-menu')) {
      previousFocus = document.querySelector('.j-rail-menu') || previousFocus;
    }
    previousScrollEnabled = scroll ? !!scroll.enabled : true;
    previousControlsEnabled = controls.enabled;
    if (scroll) scroll.enabled = false;
    controls.enabled = false;
    onTravelLock(true);
    if (field) field.setManifesto(0, 0, from, camera.aspect, seatLight);
    shownLines = -1; liftKey = '';
    paintLines(reduceMotion.matches ? sentences.length : 0);
    clearTimeout(closingTimer);
    chromeReleased = false;
    document.body.classList.remove('j-manifesto-closing');
    document.body.classList.add('j-manifesto-open');
    root.hidden = false;
    root.classList.add('is-open');
    // keyed on its box and fonts: a prewarmed or repeated press reads once
    fitDesktop({ opening: true });
    liftKey = '';
    liftColumn();
    measureReadingPadding();
    followParagraph();
    updateReadingEdges();
    panel.focus({ preventScroll: true });
    if (reduceMotion.matches) {
      u = 1;
      if (!field?.isPreparing) apply(1);
    }
  }
  const landingOf = (land) => land ? { ...from, chapterId: land.chapterId, position: land.position, target: land.target, fov: land.fov, roll: land.roll || 0,
    fogNear: land.fogNear ?? from.fogNear, fogFar: land.fogFar ?? from.fogFar } : { ...from };
  // Price the preview ticket and the actual glide identically, including
  // a mid-descent change of destination. Keep the ordinary short-hop floor.
  function returnGlide(now, to, options) {
    const flight = createGlide(now, to, camera.aspect, options);
    if (to.chapterId === 'connect' && !reduceMotion.matches) {
      flight.seconds = Math.max(options.min ?? GLIDE_MIN_SECONDS, flight.seconds - 0.8);
    }
    return flight;
  }
  /** Start ONE glide from the frame on screen to `landing`, carrying the
   *  presented velocity of every channel and the value on screen of
   *  everything that rides the glide's phase. */
  function startGlide(minSeconds) {
    const now = shown || presented(capture());
    const anchor = glideAnchor(now, landing, camera.aspect);
    const velocity = glideVelocity(shownBefore, now, shownSeconds, camera.aspect, anchor);
    glide = returnGlide(now, landing, { velocity, anchor, min: minSeconds, prior: pricedGlide });
    pricedGlide = null;
    glideT = 0;
    const fog = fogBase || { near: from.fogNear, far: from.fogFar };
    const atmoNear = sceneApi.scene.fog ? sceneApi.scene.fog.near : fog.near;
    const atmoFar = sceneApi.scene.fog ? sceneApi.scene.fog.far : fog.far;
    glideFrom = {
      u, seat: seatLight, presence: lastPresence, stay: lastStay,
      fogNear: fog.near, fogFar: fog.far,
      atmoNear, atmoFar,
      slotStart: fogSlots.map(({ slot }) => slot.value),
    };
  }
  /** Bend a descent already under way toward a new landing (`home` = it is
   *  the branch's own anchor, Purpose, whose world stays lit): the same
   *  glide, from wherever the camera is. */
  function retarget(onFinish, { land = null, home = !land } = {}) {
    if (!active || direction >= 0) return false;
    finish = onFinish;
    const remaining = glide ? glide.seconds - glideT : 0;
    stayTo = home ? 1 : 0;
    landing = landingOf(land);
    // never swing onto the new aim in a few frames
    startGlide(RETARGET_SECONDS);
    const extendedRemaining = glide.seconds;
    if (extendedRemaining > remaining && remaining > 0) {
      // Changing transition-duration does not retime an in-flight transition.
      // Retime only the reading shade, preserving its exact painted frame.
      // The words keep their ordinary departure pace even if the flight grows.
      for (const animation of root.getAnimations?.() || []) {
        if (!['opacity', 'filter', 'transform'].includes(animation.transitionProperty)) continue;
        animation.updatePlaybackRate(animation.playbackRate * remaining / extendedRemaining);
      }
    }
    return true;
  }
  // The text finishes fading before the camera and shade finish their
  // descent. Keep the letter motion and word clock through that fade.
  function onPanelFade(event) {
    if (event.target === panel && event.propertyName === 'opacity' && !event.pseudoElement
        && active && direction < 0 && getComputedStyle(panel).opacity === '0') {
      stopInk();
      panel.classList.add('ink-retired');
    }
  }
  panel.addEventListener('transitionend', onPanelFade);
  function returnTo(onFinish = null, { land = null } = {}) {
    note?.close();
    paintChapterLinks(false);
    if (!active) { if (onFinish) onFinish(); return; }
    if (field?.isPreparing) {
      finish = onFinish;
      landing = null;
      exit();
      return;
    }
    if (direction < 0) { retarget(onFinish, { land }); return; }
    finish = onFinish;
    // the real ring is back from the Return's first frame
    seatLight = Math.min(0.999, seatLight);
    landing = landingOf(land);
    stayTo = land ? 0 : 1;
    // the words exhale first — they dissolve upward into the dark while the
    // camera begins to sink (see .is-returning in journey/site.css)
    root.classList.add('is-returning');
    direction = -1;
    paused = false;
    startGlide();
    // The reading shade follows the whole glide; the words have their own
    // shorter departure in site.css, matching ordinary section copy.
    root.style.setProperty('--manifesto-return-s', `${glide.seconds.toFixed(2)}s`);
  }
  function exit() {
    stopInk(); // An immediate exit can beat the panel's transitionend.
    releaseInput(panel);
    note?.close();
    paintChapterLinks(false);
    active = false;
    direction = 0;
    u = 0;
    root.hidden = true;
    root.classList.remove('is-open', 'is-returning');
    panel.classList.remove('ink-retired');
    releaseChrome();
    if (field) field.setManifesto(null);
    for (const { slot, base } of fogSlots) {
      if (!isMobileManifesto(camera.aspect) || !bodyFog.owns(slot)) slot.value = base;
    }
    bodyFog.clear();
    const rest = landing || from;
    if (sceneApi.scene.fog) { sceneApi.scene.fog.near = rest.fogNear; sceneApi.scene.fog.far = rest.fogFar; }
    camera.position.set(rest.position.x, rest.position.y, rest.position.z);
    controls.target.set(rest.target.x, rest.target.y, rest.target.z);
    camera.fov = rest.fov;
    landing = null; stayTo = 1; lastStay = 1; lastPresence = 1;
    glide = null; glideT = 0; glideFrom = null; entryFlight = null; pricedGlide = null;
    shown = null; shownBefore = null; shownSeconds = 0; fogBase = null;
    depart = null; departW = 0;
    camera.far = from.far;
    camera.updateProjectionMatrix();
    applyCameraRoll(camera, controls.target, rest.roll);
    /* SYNC THE CONTROLS WITHOUT LETTING THEM MOVE THE CAMERA (2026-10-04 —
       Hannah: into Ownership from the Manifesto "the contents jumps forward
       and moves back"). OrbitControls.update() clamps the camera's distance
       to [minDistance, maxDistance] (3.5..18, organism/renderer.js), and
       Ownership's rest stands 3.2 from its target. This frame is the last
       the branch owns, so nothing recomposed after it: the landing was shown
       pushed back 0.3 units, for one frame, and the director put it back on
       the next. Equip's upward-looking pose also exceeds maxPolarAngle: restoring only
       distance still moved its camera 2.2 units on the handoff frame. All
       orbit limits are for a visitor's gesture, not an authored landing. */
    const limits = {};
    for (const key of ['minDistance', 'maxDistance', 'minPolarAngle', 'maxPolarAngle', 'minAzimuthAngle', 'maxAzimuthAngle']) {
      limits[key] = controls[key];
    }
    controls.minDistance = 0;
    controls.maxDistance = Infinity;
    controls.minPolarAngle = 0;
    controls.maxPolarAngle = Math.PI;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    controls.update();
    Object.assign(controls, limits);
    controls.enabled = previousControlsEnabled;
    if (scroll) scroll.enabled = previousScrollEnabled;
    onTravelLock(false);
    const callback = finish;
    finish = null;
    if (callback) callback();
    else if (previousFocus && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
  }
  function update(dt) {
    if (!active || !from) return;
    if (field?.isPreparing) {
      if (direction < 0) { landing = null; exit(); return; }
      lastWall = null;
      field.advancePrepare?.();
      if (field.isPreparing) {
        // The director has already placed Purpose behind this flight.
        // Hold the view we left until the colony can take its first step.
        if (depart) apply(0);
        return;
      }
    }
    let frameSeconds = 0;
    // The normal director still composes before this hook each frame. Reapply
    // the branch pose even while paused so the branch remains the sole camera
    // owner; reduced-motion uses the same path with u=1.
    if (paused) lastWall = null;
    else {
      /* THE FLIGHT KEEPS WALL TIME (2026-10-04 — Hannah: the end of the
         zoom-out "feels shaky or stuttery"). The page's animator hands every
         hook a dt clamped at 50 ms (organism/animation.js). Late in the
         climb the whole colony is drawn and frames run past 50 ms, so each
         slow frame lost time and the camera advanced a near-fixed distance
         per FRAME: long frames crawled, short ones jumped — and the 28 s
         climb ran over 34 s. A clamped frame now takes the real elapsed
         time (capped at 0.25 s against a backgrounded tab); a dt the
         animator did not clamp — including a frozen dt of 0 — is used as is. */
      const now = performance.now() / 1000;
      let step = Math.max(0, Math.min(dt, 0.05));
      if (dt >= 0.0499 && lastWall !== null) step = Math.min(0.25, Math.max(step, now - lastWall));
      lastWall = now;
      frameSeconds = step;
      if (direction >= 0) {
        elapsed += step;
        departW = depart ? 1 - smoother(elapsed / DEPART_SECONDS) : 0;
        /* THE COPIES ARRIVE, THEY DO NOT SWITCH ON (2026-10-04 — Hannah:
           "all of a sudden like a hundred mushrooms show up"). The colony
           redraws every epilogue body as its own seat, brighter than the
           originals under the rest's fog; switching those on in one frame
           read as a crowd appearing. They now rise over the opening of the
           lift, on top of the originals, and only at full light does Final
           retire its own ring under them. */
        if (depart) {
          const lin = Math.max(0, Math.min(1, (elapsed - SEAT_STAGGER_DELAY) / SEAT_STAGGER_SECONDS));
          seatLight = lin * (0.7 + 0.3 * lin * (3 - 2 * lin));
        } else {
          seatLight = smoother(elapsed / SEAT_IN_SECONDS);
        }
        u = Math.min(1, elapsed / cameraSeconds);
        const count = countDue(readingStarts);
        paintLines(count, readingAdmissions === readingStarts ? count : countDue(readingAdmissions));
        updateReadingFollow();
        if (u >= 1) direction = 0;
      } else {
        if (reduceMotion.matches || !glide) { exit(); return; }
        glideT = Math.min(glide.seconds, glideT + step);
        const e = glidePhase(glideK());
        // the colony's clock and the ring copies' light ride the same phase
        u = glideFrom.u * (1 - e);
        seatLight = glideFrom.seat * (1 - smoother(e / 0.7));
        // the page's own copy arrives so that its fade finishes as we land
        if (glide.seconds - glideT <= CHROME_FADE_MS / 1000) releaseChrome();
        if (glideT >= glide.seconds) { exit(); return; }
      }
    }
    apply(u, frameSeconds);
  }
  /** Prepare the press ahead of it: the colony's flight plan and GPU
   *  buffers for Purpose (its authored anchor if resting elsewhere), then the
   *  desktop text fit. Each call does about `budgetMs` of work; it returns
   *  true once nothing is left. Safe to call repeatedly and to abandon:
   *  begin() finishes whatever is missing, exactly as without it. */
  function prewarm({ budgetMs = 8, anchor = null, useAnchor = false, planOnly = false, getWarmTarget } = {}) {
    if (active || reduceMotion.matches) return true;
    const resolvedAnchor = anchor || (useAnchor && typeof anchorPose === 'function' ? anchorPose() : null);
    const from = resolvedAnchor
      ? { ...capture(), position: resolvedAnchor.position.clone(), target: resolvedAnchor.target.clone(),
          fov: resolvedAnchor.fov, roll: resolvedAnchor.roll || 0, fogNear: resolvedAnchor.fogNear, fogFar: resolvedAnchor.fogFar }
      : capture();
    from.fieldCenter = mobileFieldCenter(field?.seats, from.target);
    // colony.js publishes itself under this registered symbol (AERIAL_COLONY)
    const colony = globalThis[Symbol.for('mycelial.manifesto.aerialColony')];
    if (colony) {
      const drawnBefore = colony.warm.report;
      if (!colony.prewarm(from, camera.aspect, budgetMs, planOnly, getWarmTarget)) return false;
      // its warm draw spent this slice; the text fit takes the next one
      if (colony.warm.report !== drawnBefore) return false;
    }
    // Outside Purpose only the CPU plan is useful. Leave the actual warm
    // draw and measurement of the manuscript for the normal Purpose task.
    if (planOnly) return true;
    const { width, height } = innerSize();
    const fitKey = `${width}x${height}`;
    if (width > 720 && fitWarmKey !== fitKey) {
      // An interrupted phone visit may have admitted only one paragraph.
      // Fit the whole desktop manuscript before caching this viewport.
      root.classList.remove('is-scroll-reading');
      for (const line of lineEls) if (line.hidden) line.hidden = false;
      // measured with the open page's reserve but never painted: shown and
      // hidden again inside this one task (see .is-measuring, mycelial.css)
      root.classList.add('is-measuring');
      root.hidden = false;
      try {
        fitDesktop({ opening: true });
        fitWarmKey = fitKey;
      } finally { root.hidden = true; root.classList.remove('is-measuring'); }
    }
    return true;
  }
  function secondsTo(land) {
    if (reduceMotion.matches) return 0.05;
    if (!active || !from) return 0;
    pricedGlide = returnGlide(shown || presented(capture()), landingOf(land),
      { min: direction < 0 ? RETARGET_SECONDS : undefined });
    return pricedGlide.seconds;
  }
  function handleKey(event) {
    if (!active || event.key !== 'Escape') return;
    event.preventDefault();
    requestReturn();
  }
  // The page's own Return goes through the navigation when one is wired, so
  // the row travels back with the camera (journey.js leaveManifesto).
  function requestReturn() {
    if (onReturn) onReturn();
    else returnTo();
  }
  window.addEventListener('keydown', handleKey);

  const api = {
    begin,
    prewarm,
    returnTo,
    retarget,
    update,
    get active() { return active; },
    /** QA: both directions use the branch's camera clock, including pauses. */
    flightClock() {
      return this.returning
        ? { elapsed: glideT, duration: glide?.seconds ?? 0 }
        : { elapsed: Math.min(elapsed, cameraSeconds), duration: cameraSeconds, fromP: depart?.fromP };
    },
    /** QA: the outer word can already be opaque while its ink is invisible.
     *  Keep first light (including the glow) separate from readable text. */
    transitionTelemetry() {
      const sample = { title: 0, words: [], sharp: [], accents: [], colony: field?.colonyProgress ?? 0 };
      if (!active || root.hidden) return sample;
      const computedOpacity = (el, pseudo) => Number(getComputedStyle(el, pseudo).opacity);
      const panelGain = computedOpacity(panel);
      function ink(el) {
        const gain = panelGain * computedOpacity(el);
        const base = el.querySelector('.j-manifesto-base');
        if (!gain || !base) return [gain, gain];
        const sharp = gain * computedOpacity(base);
        const fx = el.querySelector('.j-manifesto-fx');
        if (sharp === gain || getComputedStyle(fx).display === 'none') return [sharp, sharp];
        return [Math.max(sharp, gain * computedOpacity(fx, '::before'), gain * computedOpacity(fx, '::after')), sharp];
      }
      // The h1 is clipped for assistive technology. The visible title is
      // the home wordmark and its sliding window owns the opacity.
      const signature = document.querySelector('.ui .logo .wordmark-window');
      sample.title = signature ? computedOpacity(signature) : 0;
      const accents = new Set(lineInk.flat().filter(word => word.accent).map(word => word.el));
      for (const line of lineEls) {
        const shown = !line.hidden && line.classList.contains('shown');
        for (const el of line.querySelectorAll('.j-manifesto-word:not(.manifesto-note-marker)')) {
          if (!/[\p{L}\p{N}]/u.test(el.textContent)) continue; // detached punctuation
          if (accents.has(el)) sample.accents.push(sample.words.length);
          const [light, sharp] = shown ? ink(el) : [0, 0];
          sample.words.push(light);
          sample.sharp.push(sharp);
        }
      }
      return sample;
    },
    get networkVisible() { return networkVisible; },
    get returning() { return active && direction < 0; },
    /** The navigation's clock for the way IN: the row and its dot travel to
     *  Manifesto over the flight's opening beat (or its departure, when it
     *  left another section), on this branch's own frame-stepped clock. */
    get openLinear() {
      if (!active) return 0;
      if (reduceMotion.matches) return 1;
      return Math.min(1, elapsed / (depart ? DEPART_SECONDS : RAIL_OPEN_SECONDS));
    },
    get openPhase() { return smoother(this.openLinear); },
    /** The dot's last leg, up Purpose's branch to the Manifesto: from the
     *  end of the opening beat (the row has gathered and the dot waits in
     *  Purpose) to the top of the climb, on the camera's own ascent — so it
     *  moves while the camera rises and arrives as the camera does. */
    get arrivePhase() {
      if (!active) return 0;
      if (reduceMotion.matches) return 1;
      const beat = depart ? DEPART_SECONDS : RAIL_OPEN_SECONDS;
      const a0 = ascentAt(beat * CAMERA_SECONDS / cameraSeconds, camera.aspect);
      return Math.max(0, Math.min(1, (ascentAt(u * CAMERA_SECONDS, camera.aspect) - a0) / (1 - a0)));
    },
    /** ...and for the way OUT: the descent's own linear and eased progress. */
    get returnLinear() {
      if (!active) return 1;
      if (direction >= 0) return 0;
      return reduceMotion.matches ? 1 : glideK();
    },
    get returnPhase() {
      if (!active) return 1;
      if (direction >= 0) return 0;
      return reduceMotion.matches ? 1 : glidePhase(glideK());
    },
    /** How long the descent (started now, or what is left of it) takes —
     *  chapters pace their retires on it. */
    get returnSeconds() {
      if (reduceMotion.matches) return 0.05;
      return direction < 0 && glide ? glide.seconds - glideT : secondsTo(null);
    },
    /** how long a glide from the frame on screen to `land` would take */
    secondsTo,
    get progress() { return u; },
    get shownLines() { return shownLines; },
    destroy() {
      clearTimeout(fontPendingTimer);
      layoutObserver.disconnect();
      window.removeEventListener('resize', refreshLayout);
      document.fonts?.removeEventListener('loadingdone', fitLoadedFont);
      note?.destroy();
      chapterLinks.forEach(({ hint }) => hint.destroy());
      releaseInput(panel);
      lines.removeEventListener('scroll', onReadingScroll);
      panel.removeEventListener('transitionend', onPanelFade);
      readingEnds.forEach(type => window.removeEventListener(type, releaseReadingHold));
      readingInputs.forEach(type => panel.removeEventListener(type, stopReadingFollow));
      window.removeEventListener('keydown', handleKey);
      root.remove();
      if (active) exit();
      if (latestBranch === api) latestBranch = null;
    },
  };
  latestBranch = api;
  return api;
}

let latestBranch = null;
/** The journey's idle hook while Purpose is at rest (see prewarm above). */
export function prewarmManifesto(options) {
  return latestBranch ? latestBranch.prewarm(options) : true;
}
