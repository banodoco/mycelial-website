# assets/cards — provenance

Every file here is a real asset of the project its card represents, fetched
2026-08-17 and downscaled locally (Pillow; fonts subset with fontTools). No
generated or stock imagery. Re-fetch sources are listed per directory.

## arca/ — arcagidan.com (same ecosystem; the Arca Gidan Prize site)
- poster-1..4.jpg — the site's own four hero panels (1080×1920 → h520 jpg):
  1 Arnolfo di Cambio · 2 Francesco Petrarca · 3 Giotto di Bondone ·
  4 Jean Buridan, from https://arcagidan.com/{1..4}_*_poster.jpg
- video-1..4.mp4 — the site's own four hero videos (same figure order as
  the posters), fetched 2026-08-18 from https://arcagidan.com/{1..4}_*_video.mp4
  the hour the domain returned from a Railway outage, then transcoded with
  macOS avconvert (PresetAppleM4VCellular): 640×1138 @ 2-5MB each → ~170-286KB
  each, indistinguishable at the card's ~90px panel width.
- eubergine-sub.woff2 — the site's own self-hosted display face
  (https://arcagidan.com/fonts/Eubergine.ttf), subset to caps+space.
- geosans-sub.woff2 — its body face (GeosansLight.ttf), subset.

## ados/ — ados.events (Banodoco's events site)
- {paris-2026,la-2025,paris-2025}-thumb.jpg — its own event posters.
- *-preview.mp4 — 10-second clips cut straight from its own 720p trailers
  (https://ados.events/events/{paris-2026-720p,la-2025-video-720p,
  paris-2025-video-720p}.mp4), 2026-08-18, re-encoded at 30fps with
  libx264 (profile Constrained Baseline level 3.0 — no B-frames/CABAC,
  for hardware-decoder compatibility; the earlier High-profile encodes
  stalled ~1s in playback on real Chrome), crf 26, faststart, no audio
  track. Offsets verified
  frame-exact against the originals by matching the old previews' first
  frames: paris-2026 @10s, la-2025 @5s, paris-2025 @23s. The earlier
  avconvert files were 9s at 10fps and stalled in Safari; the card plays
  the current event's video once and HOLDS the final frame, with the ‹ ›
  walker moving between the three events — no loop, no auto-advance
  (see journey/cards/ados.js). The videos are preloaded whole (preload=
  auto, ~500KB each) so Safari never depends on range-request streaming;
  serve.py also answers byte ranges correctly.
- pilowlava-sub.woff2 — its wordmark face (/fonts/Pilowlava.woff2 — Pilowlava
  is a Velvetyne/SIL-OFL face), subset to caps+digits+en-dash.

## tworp/ — banodoco.ai (2RP)
- cover.jpg — the site's own 2RP card art (public/community-projects/2rp.jpg,
  alt "VisualFrisson — Everyone All at Once"), w520.
- {monoton,sixtyfour,rubikglitch}-sub.woff2 — three of the ten Google faces
  the 2RP wordmark actually rotates through (src/components/brand/
  rpLogoTheme.ts), fetched pre-subset via fonts.googleapis.com text= (all
  SIL OFL), glyphs "2RPND EAISCOL·∞+0-9".

## hivemind/ — github.com/banodoco/hivemind
- mascot.png — the repo's only identity asset (assets/mascot/mascot.png,
  pixel-art librarian), NEAREST-resized to h120 to keep pixels crisp.

## artcompute/ — artcompute.org
- six recipient avatars (56px) — the grantees the site itself shows on its
  /grants ledger (Discord CDN avatars, via the site's own members table):
  loreweavr, ashmotv, persoon, cseti007, oumoumad, calvinherbst.

## discord/
- fallback.json — a trimmed snapshot of the daily_summaries row the live
  card fetches (same Supabase source banodoco.ai's Community section reads),
  captured 2026-08-17; rendered only when the live fetch fails, labeled with
  its capture date.

## Added 2026-10-16 (deck slides 10–11, task F4)
- artcompute/emmacatnip-poster.jpg — the picture artcompute.org shows for
  itself: its og:image / twitter:image (https://artcompute.org/emmacatnip_poster.jpg,
  640×360, the poster frame of Emma Catnip's clip in the site's own background
  reel, credited there as @emmacatnip, HotshotXL), fetched 2026-10-16 and
  downscaled with macOS sips to 480×270, JPEG q62 (26 KB). Used as ArtCompute's
  icon on the deck's slide 11 halo (and slide 10 on a phone).
- Reused, not copied: assets/brand/mark-b-mask-96.png (the Banodoco B, see
  tools/build-mark.py) as the Banodoco icon's mask; the arca posters, the ADOS
  LA poster, the 2RP cover and the fonts above in the deck's fuller cards. The
  Astrid icon is drawn from deck/mink.js's GRID (the app's 16×16
  astrid-favicon.svg), not a file.

## Added 2026-10-16 (deck slide 1, task G5): five Arca Gidan Prize recipients
The five films on the deck's opening collage, all recipients of the Arca Gidan
Prize's Edition 2 (Mar–Apr 2026, the last edition), as arcagidan.com lists them
(its winners page, /winners/edition-2; data read 2026-10-16 from the Supabase
backend its own app reads, `submission_details`). Titles are spelled and artists
credited exactly as that page shows them. Each file was cut from the entrant's
original upload (the entry's `fallback_video_url`, read by byte range with
ffmpeg; nothing larger was kept):
- `<name>.avif` + `<name>.jpg` — one frame at the time below, cropped to the
  tile's shape round the focus below and scaled (Lanczos) to the tile's size at
  2× on a 640 px collage; AVIF q84 (Pillow/libavif; the grainier Sliver of Light
  and The Cellist q74), with a
  progressive JPEG q78 fallback.
- `<name>-preview.mp4` — the seconds below, from that same frame and crop, played
  on hover: silent, H.264 Constrained Baseline level 3.0, crf 27–31, faststart.
- Both carry the same gentle grade, so the five sit together on the deck's warm
  black: ffmpeg `curves=all='0/0.015 0.3/0.33 0.7/0.72 1/0.91',eq=saturation=0.95,
  colorbalance=rm=0.01:bm=-0.01:rh=0.03:bh=-0.04` (whites rolled to ~91%, a touch
  warmer and softer).

| name | title — artist (prize) | entry page | frame · preview | original |
|---|---|---|---|---|
| everyone-all-at-once | Everyone All at Once — VisualFrisson (Apex) | /submissions/entry/590bc5e0-62b5-4649-9da0-676e0057df4f | 6.0 s · 6.0–10.0 s, 640×360 | 3840×2160, 24 fps |
| the-cellist | The Cellist — Material_Rabbit (Apex) | /submissions/entry/3b32b51f-cb9a-4f20-ad87-5993f8e0a511 | 112.5 s (focus 55%) · 112.5–115.5 s, 352×528 | 1920×1080, 24 fps |
| sliver-of-light | Sliver of Light — Calvin Herbst (Apex) | /submissions/entry/ec26de7e-c088-41b1-b943-826e15db6900 | 63.25 s (focus 42%) · 63.25–67.25 s, 324×576 | 1024×576, 16 fps |
| cherrybomb | Cherrybomb (Original Music) — sagansagansagans (Crest) | /submissions/entry/13c435a1-057a-441b-b729-545d61cb111b | 69.0 s (focus 42%) · 69.0–72.5 s, 360×600 | 1920×1080, 16 fps |
| to-be-continued | To be continued — davidmaruscsak00 (Crest) | /submissions/entry/c7041961-a637-489d-91c0-84e10e40cb53 | 9.25 s · 9.25–13.25 s, 352×440 | 1280×720, 16 fps |

Clicking a tile plays the whole film from the recipient's own upload: the tile's
`data-film-src` is the public url of that submission's master in the prize's
storage (`…/storage/v1/object/public/videos/submissions/<submission>/<uuid>.mp4`,
the file its entry page plays), opened in a native player with the frame above as
its poster; none of that is stored here. The Cloudflare Stream films the deck
first used (customer-xt84pg68d7eakb9h) answer 404, so the card's own silent
preview stands in only when the master cannot be had.
These replace the stand-in clips video-1..4-60.mp4 (cut from the site's
own hero videos), which nothing used any more.
- 2026-10-17 (G5b): The Cellist's frame changed from the hooded face (13.0 s) to
  the cello being played, the bow and both hands (112.5 s), so the five tiles are
  not all faces.

## Added 2026-10-18 (deck slide 1 ring): two more Arca Gidan Prize recipients
Iterum (schmede, Ridge) and Temporal Drift (EmmaCatnip, Crest), both Edition 2
recipients (the same competition, `edition-2`, as the five above; `winner` true
in `submission_details`, read 2026-10-18 from the Supabase backend arcagidan.com
reads). Titles and artists as that data shows them (the site's display names).
Cut from each entry's original upload (`fallback_video_url`, 1920×1080), with the
same grade as above, but cropped to **4:5** (the carousel's card shape: 864×1080
of the frame, scaled to 400×500 stills and 352×440 previews):
- `<name>.avif` (q84) + `<name>.jpg` (progressive q78) — 400×500.
- `<name>-preview.mp4` — 3.5 s from the same frame and crop, silent, H.264
  Constrained Baseline level 3.0, faststart, source frame rate. Iterum crf 29
  (~300 kb/s); Temporal Drift crf 35 (~460 kb/s, matching the existing
  previews; its busy 16 fps animation needs the higher crf to reach that rate).

| name | title — artist (prize) | entry page | frame · preview | original |
|---|---|---|---|---|
| iterum | Iterum — schmede (Ridge) | /submissions/entry/c1cff3c7-9803-41a1-8195-7cb23e777f98 | 52.0 s (focus 50%) · 52.0–55.5 s, 352×440 | 1920×1080, 29.97 fps |
| temporal-drift | Temporal Drift — EmmaCatnip (Crest) | /submissions/entry/98873f06-e1a5-45bc-9698-cba8be8cf5e9 | 80.5 s (focus 68%) · 80.5–84.0 s, 352×440 | 1920×1080, 16 fps |

Frames chosen by contact sheet for variety (no face close-ups): the angel walking
away down the trench, wings spread; the rabbit with the pocket watch, the girl's
hand reaching in from the left. Stream ids: Iterum 7f425a012f58cde8a38b60dc2b34e96a,
Temporal Drift bbde24517b072c44633ea9aa1fcae093. `/entry/<id>` on arcagidan.com
only client-side redirects to `/submissions/entry/<id>`, so the latter is canonical.

## pom/ — pom.voyage (POM's own site)
- pom.jpg — POM's profile picture, the site's "How I see me" square
  (https://pom.voyage/assets/how-i-see-me.jpg, 400×400, the same picture as
  github.com/peteromallet's avatar), fetched 2026-10-18 and downscaled with
  sips to 120×120, JPEG quality 84 (~7 KB), for slide 11's "Who's behind it?" card.

## Re-cut 2026-10-19 (slide 1 carousel): longer previews
All seven `arca/*-preview.mp4` were re-cut longer, from the same `data-at` frame
and the same crop as the stills, so each still starts on the card's still (first
frame PSNR vs the still 29-40 dB). Source: the 1080p rendition (852x480 for Sliver
of Light, 720p for To be continued, the best Cloudflare Stream offers) of each film's
Stream HLS, decoded with ffmpeg; encodes as above: crop to the still's shape round
its focus, Lanczos scale to the old preview size, the shared grade, libx264
Constrained Baseline level 3.0, yuv420p, preset veryslow, no audio, source frame
rate, faststart. Sizes are the old previews' (not all 4:5).
Ends were chosen by eye, on a beat and ahead of the next cut or fade.

| name | length (end, from start) | crf | size · rate |
|---|---|---|---|
| everyone-all-at-once | 7.42 s (13.4 s) | 31 | 354 KB · 382 kb/s |
| the-cellist | 7.50 s (120.0 s) | 28 | 334 KB · 356 kb/s |
| sliver-of-light | 6.44 s (69.7 s) | 33 | 317 KB · 394 kb/s |
| temporal-drift | 6.06 s (86.56 s) | 35 | 298 KB · 394 kb/s |
| cherrybomb | 7.44 s (76.4 s) | 21 | 377 KB · 405 kb/s |
| iterum | 6.47 s (58.47 s) | 27 | 296 KB · 366 kb/s |
| to-be-continued | 8.50 s (17.75 s) | 29 | 424 KB · 399 kb/s |

Ends: Everyone: the hooded woman, before her fade to black; Cellist: the soldier
mid-stride, before the cellist ghosts in; Sliver: the dog's grin, before the whip
pan; Temporal Drift: the rabbit and girl, the frame before the next cut; Cherrybomb:
the cherry about to hit the glass, before the cut to the red tunnel; Iterum: the
angel's boots, the frame before the cut; To be continued: the two figures in the
forest, after the morph. Temporal Drift keeps crf 35 (busy 16 fps animation).
The Stream rendition of the Cellist and Everyone files seeks wrongly with ffmpeg's
input `-ss` on HLS (lands seconds early); those two were cut by decoding from the
start with an output-side `-ss`, and their first frames checked against the stills.

## Added 2026-12-19 (deck slide 1, task 4B): three filmmaker avatars
Three of the contributors the deck's opening collage pins as circular
portraits, whose own avatars Banodoco does not carry in `profile-sprite.jpg`.
Fetched 2026-12-19 from the pages that publish them and normalised locally
with Pillow (`ImageOps.fit`, `Image.Resampling.LANCZOS`) to crisp square
96x96 JPEGs (`quality=90, optimize=True`, RGB) in
`assets/contributor-portraits/filmmakers/`, for the pin to load via a local
`{ url }` portrait source:
- calvin-herbst.jpg — Calvin Herbst, from the account avatar Hugging Face
  serves at
  https://cdn-avatars.huggingface.co/v1/production/uploads/674a2964e7a6831167481045/Rc0GhWb_QhuLSgq3z7w7A.png
  (200x200, WebP), centre-cropped to 96x96.
- schmede.jpg — schmede, from the artist's own mark,
  https://schmede-ai.github.io/schmede_ai_mark_outline.png (615x400 RGBA).
  The mark is a white line drawing on nothing, so its transparency is filled
  with the portraits' warm dark ground `#221710`; it is fit to an 81x81 box
  (~8% padding) and centred so it breathes inside the circular frame, then
  flattened to 96x96 RGB.
- davidmaruscsak00.jpg — davidmaruscsak00, the artist's Vimeo portrait,
  https://i.vimeocdn.com/portrait/43211697_360x360?sig=fccf6c5f84a84a74313c99ddce6f259cd691a163a93fdf33ee1de3cd3f0d36dd&v=1&region=us
  (360x360 JPEG), centre-cropped to 96x96.

These replace the initials monogram the pin fell back to when the sprite had
no tile for the contributor. `profile-sprite.jpg` and its 198 tiles are
untouched; the monogram stays as the graceful fallback if a file ever fails to
decode. Sources are the contributors' own published avatars, not stock
imagery — same people, same pictures, same organisation as the pages that
already show them.
