# Transition Feel Rubric

Judges any recorded chapter transition, on desktop (`1440×900`) and mobile (`390×844`).
Inputs per leg: `.mp4`, contact sheet, telemetry JSON. Output: `ACCEPT` or `HOLD`.

**Bands.** PASS = in range. WATCH = between PASS and HOLD: log it, doesn't block. HOLD = blocks.
Matching an authored constant is no defence: if it lands in HOLD, the constant is wrong.
Durations and stagger tempos come from source. PASS/HOLD edges are review judgments; change them here only.

## 1. Core principles

1. **One continuous arc.** Left→right along the nav turns the camera clockwise (azimuth increases);
   right→left turns it counterclockwise. No reversal, stall or second start mid-flight.
   - Rail: Intro → Inspire → Equip → Connect → Purpose.
   - Ownership and sweeps over 320° normally take the shortest path.
   - Inspire → Purpose takes one clockwise orbit of 340–359°. The cap stays in frame throughout.
     The return, reduced motion and retargets keep the short path.
   - Intro ↔ Purpose flies its own ceremonial lap. Manifesto flies its own path.
2. **Arrive → hush → copy → ignite.** The destination is recognisable, the frame goes quiet, the headline
   lands as the camera eases down, then the scene lights up. The headline may finish before `t_settle`.
   On the Inspire → Purpose orbit the colony emerges during the turn, before the headline.
3. **One object, one clock.** A line, spore stream or ripple starts with its own label.
4. **Leave cleanly.** Departures are quicker than arrivals, and gone before the new headline appears.
5. **Same story on both screens.** Same order, beats and labels. Only the framing changes.

## 2. Timing windows

### How to measure

- `t_settle = 0.0 s`: the flight ends (`elapsed = dur`). Ignore the handheld drift afterwards. Negative = in flight.
- **Onset**: first frame at ≥ 10% of the item's own settled opacity or brightness. **Full**: ≥ 95%.
- **Element onset** means the line, stream or ripple itself, not ambient ground or the mushroom.
- `Δn = t_element_n − t_label_n`. Negative = the element started before its label.
- Telemetry decides *when*. Video decides *whether a person can see it*. If they disagree, re-record.
- Judge uninterrupted clicks here. Interrupted flights only need principle 1 and clean departure.

### Flight duration

| Leg | Target | HOLD |
|---|---|---|
| Ordinary, adjacent or multi-chapter | 1.80–3.10 s | < 1.6 or > 3.3 s |
| Equip → Connect | up to 3.50 s | > 3.7 s |
| Connect → Purpose | ~4.20 s | off by > 0.3 s |
| Purpose → Connect | ~3.75 s | off by > 0.3 s |
| Purpose → Equip | ~4.00 s | off by > 0.3 s |
| Inspire → Purpose | ~4.65 s | off by > 0.3 s |
| Purpose → Inspire | ~3.12 s | off by > 0.3 s |
| Ownership → Intro / Connect | ~3.1 / ~2.8 s | off by > 0.3 s |
| Intro ↔ Purpose (lap) | ~5.33 s | off by > 0.4 s |

Longer trips may take longer, but not in proportion: the ordinary ceiling stays 3.10 s.

### Arrival

| Measure | PASS | HOLD |
|---|---|---|
| Headline onset | −1.3 to −0.4 s | before −1.6 or after +0.3 s |
| Headline full | −0.7 to +0.3 s | after +0.8 s |
| Intro headline full | by +1.1 s | after +1.5 s |
| Purpose headline onset, from Intro | −1.7 to −1.0 s | before −2.0 s |
| First element onset vs `t_settle` | −0.5 to +0.5 s | before −1.0 or after +1.0 s |
| First element onset vs headline onset | +0.2 to +1.2 s | before the headline, or > +2.0 s |
| Lockstep, every pair: `abs(Δn)` | ≤ 0.15 s | > 0.30 s |
| Last label onset | by +2.0 s | after +2.8 s |

Known failures these must catch:
- **Purpose → Connect:** line 1 starts ~1 s before its label. `Δ1 ≈ −1.0` → HOLD.
- **Inspire / Intro → Connect:** line 1 starts 1.5–2 s before settle → HOLD, even if its label is in lockstep.

### Staggered rhythm (`1 → 2 → 3`)

| Measure | PASS | HOLD |
|---|---|---|
| Gap between label onsets | 0.50–0.90 s | < 0.35 or > 1.20 s |
| Longest gap ÷ shortest gap | ≤ 1.5 | > 2.0 |
| Order | as listed in section 3 | wrong order, or two on one frame |
| One label forming (onset → full) | 0.4–0.9 s | < 0.15 s (pop) or > 1.3 s |

Authored tempos: Inspire 0.54 then 0.76 s; Equip 0.80 s; Connect at least 0.54 s.
Crowds (Purpose bodies, Ownership faces, Manifesto words) follow section 3 instead.

### Outgoing clearance

| Measure | PASS | HOLD |
|---|---|---|
| Old headline and pills gone (< 2%) | by 60% of the flight | visible after 70% |
| Old roots, lines, spores, glows gone | by 60% of the flight | visible after 75% |
| Old and new headline both visible | never | any frame ≥ 10% each |
| Largest one-frame opacity drop (60 fps) | ≤ 0.10 | > 0.25 (pop-out) |
| Old elements reappearing | never | any frame |

The mushroom and shared ground persist by design. They are not leftovers.

## 3. Per-chapter specifics

- **Intro / Mission** — No pills; lockstep and stagger are N/A. The headline breathes in over about 1.1 s.
  HOLD if it snaps in, or if the nav strip docks after the words are already full.
- **Inspire** — Order: Arca Gidan → ArtCompute → 2RP. Each pill starts with its own spore stream; the third gets extra air.
  Ambient spores stay hushed from takeoff. HOLD on any spore flash before beat 1. Streams may finish after their pills.
- **Equip** — Order: `agent` (stalk) → `app` (gills). Each label rises with its own ripple.
  HOLD if a ripple fires before the camera is under the cap, or if either ripple is missing.
- **Connect** — Order: Hivemind → Discord → ADOS. Line, hub and label read as one object, whichever chapter you came from.
  Check arrivals from Purpose, Inspire and Intro separately. The dark web must not brighten before line 1.
- **Purpose** — No pills. The first colony body uses the first-element window, then ~0.13–0.18 s per body.
  On the orbit from Inspire, keep the first half focused on the cap. The first body should appear
  48–55% into the flight. HOLD before 45% or after 60%. This replaces both first-element windows for this route.
  HOLD if the field appears all at once, or folds away in a snap on departure.
- **Manifesto** — Judge from the click, not from settle: title onset within 0.5 s, words ~0.11 s apart, each readable in ~0.9 s.
  Background colony follows the coloured accents. Return glide 2.6–6 s. HOLD if words wait for the camera.
- **Ownership** — No resting pills. Faces ripple in over ~1.4 s, ~0.7 s each, finishing about when the copy settles.
  HOLD if faces show through the soil, arrive as one block, or stay visible after the climb out.

## 4. Desktop vs mobile

Run every row on both sizes, at `t_settle` and again at +3.0 s.

| Check | PASS | HOLD |
|---|---|---|
| Upper-half centred pill vs headline | above it, ≥ 8 px clear | touching or overlapping |
| Pill vs pill | ≥ 4 px clear | overlapping |
| Pill vs its marker | visibly attached, ≤ 26 px shift | reads as belonging to another marker |
| Pill count | Inspire 3, Equip 2, Connect 3 | any missing, clipped or flickering |
| Touch target (mobile) | ≥ 44 × 44 px | < 44 px on either side |
| Pill text | full label readable at 100% | truncated or lost in the background |
| Framing | subject and headline both clear | subject cropped, or hidden behind copy or nav |
| Parity | same order; onsets within 0.25 s | different order, or > 0.5 s apart |

Never fix a mobile collision by dropping a pill.

## 5. Pass / Hold review protocol

**Record per leg, per viewport:** from 0.5 s before the click to 4 s after settle (Manifesto: to 10 s after the click).
Use 60 fps, a warm cache and normal motion settings.

**Minimum set:** all 8 adjacent rail legs, both laps, Intro → Connect, Inspire → Connect, Purpose → Equip,
Inspire ↔ Purpose, Connect ↔ Ownership, Ownership → Intro, and Manifesto in and out.

**Telemetry the recorder must supply** (seconds relative to `t_settle`; `null` = never appeared):

```json
{
  "leg": "final>connect", "viewport": "1440x900", "fps": 60,
  "t_click": -3.75, "duration": 3.75, "azimuth_delta_deg": -145,
  "headline": { "onset": -1.1, "full": -0.6 },
  "items": [{ "id": "hivemind", "element_onset": 0.05, "label_onset": 0.1, "label_full": 0.7 }],
  "outgoing": { "copy_gone": -2.2, "scene_gone": -1.9 },
  "pills": [{ "id": "hivemind", "rect": [0, 0, 0, 0] }], "headline_rect": [0, 0, 0, 0]
}
```

**Review in this order:**

1. Watch once at full speed, without telemetry. Write one sentence: what pulled your eye, and when?
2. Watch again at 0.25×. Mark the first visible frame of the headline, each element and each label.
3. Contact sheet: check frames at 60% and 75% of the flight, −1.0, −0.5, 0, +0.5, +1.0 and +3.0 s.
4. Compare telemetry with sections 2 and 3. Check section 4 at both sizes.

**ACCEPT only if every box is true:**

- [ ] The turn goes the right way, with no reversal, stall or jump at settle.
- [ ] Duration is within its leg's range.
- [ ] Old copy and old scene clear on time, with no pop-out or return.
- [ ] The headline lands before the scene starts.
- [ ] The first element is inside its window, and every `Δn` is in lockstep.
- [ ] Items arrive in order, with an even rhythm.
- [ ] All pills are present, clear and readable on desktop and mobile.
- [ ] Nothing in the full-speed viewing felt wrong, even if the numbers pass.

**HOLD if** any measure is in HOLD, any box is false, or evidence is missing. Missing evidence is never a PASS.
If only the last box fails, name the exact moment and what you saw.

**Report format:**

```text
HOLD  final>connect  1440x900
1. Δ1 = −1.02 s (limit 0.30). Line 1 draws at −1.10 s, its label at −0.08 s. Fix: start both on one clock.
WATCH: headline full at +0.4 s.
```
