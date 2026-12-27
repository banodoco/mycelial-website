// Story copy is applied before scene registration so bounds, masks and links
// all refer to the canonical headings. Demo notes share the scene's visit clock.
(() => {
  const stories = [
    { selector: '.ac-host', html: 'We’re building that place: <em>an agent-powered creative workspace</em> to unlock <span class="ac-nw">open-source AI’s</span> creative potential.' },
    { selector: '.as-host', html: '<span class="story-intro"><span class="story-title">Meet <em class="story-astrid">Astrid</em></span><span class="story-links"><a class="as-link" href="https://astrid.haus/" target="_blank" rel="noopener noreferrer">App</a><span class="story-divider" aria-hidden="true">|</span><a href="https://astrid.haus/vision" target="_blank" rel="noopener noreferrer">Vision</a></span></span> <span class="story-roadmap-grid"><span class="story-roadmap-lines"><span><strong class="story-era">Today,</strong> an extendible agent-powered video editor.</span><span><strong class="story-era">Soon,</strong> a fully-adaptable multimodal creative suite.</span></span><svg class="story-brace" viewBox="0 0 20 76" fill="none" aria-hidden="true"><path d="M3 2C12 2 12 9 12 17V28C12 35 15 38 19 38C15 38 12 41 12 48V59C12 67 12 74 3 74" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg><svg class="story-bridge" viewBox="0 0 240 32" fill="none" aria-hidden="true"><path d="M12 3V10Q12 16 18 16H104Q120 16 120 29M228 3V10Q228 16 222 16H136Q120 16 120 29" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="story-powered">All powered by <span>Open Models</span></span></span>' },
    { selector: '.st-host', html: '<span class="story-title">Astrid is <em>everyone’s</em> <span class="story-title-line">to shape and refine.</span></span> <span class="story-lead">As you create, you and your agent <em>extend every layer</em> — from your workspace to its tools and models.</span> <span class="story-note">What you share becomes part of a community-built creative platform<span class="story-detail">, ready for others to use and build on</span>.</span>' },
    { selector: '.pa-host', html: '<span class="story-lead">Nerds run Astrid locally and extend it. Everyone else <em>pays to create with it.</em></span><span class="story-note">Everything they build makes the platform more attractive. Builders grow the ecosystem and creators sustain it.</span>' },
  ];
  const hosts = stories.map(story => ({ ...story, host: document.querySelector(story.selector) }));
  if (!hosts.some(({ host }) => host)) return;
  if (!document.getElementById('deck-intro-story')) {
    const style = document.createElement('style');
    style.id = 'deck-intro-story';
    style.textContent = `
      html[data-ver="f"] .story-refined h1 { font-weight: 400; }
      html[data-ver="f"] .story-refined .body[hidden] { display: none !important; }
      .story-refined .story-title, .story-refined .story-lead, .story-refined .story-note { display: block; }
      html[data-ver="f"] .ac-host.story-refined h1 {
        max-width: 20em; font-size: clamp(1.9rem, 3.5vw, 3.5rem); line-height: 1.11; text-wrap: balance;
      }
      html[data-ver="f"] .as-host.story-refined { padding-inline: max(24px, 7vw); text-align: left; }
      html[data-ver="f"] .as-host.story-refined > .split { width: 100%; }
      html[data-ver="f"] .as-host.story-refined .as-copy { width: min(1180px, 100%); }
      html[data-ver="f"] .as-host.story-refined h1 {
        /* Keep the introduction, roadmap and brace together; surplus space stays right. */
        display: grid; grid-template-columns: max-content max-content;
        --story-column-gap: clamp(24px, 2.8vw, 40px); column-gap: var(--story-column-gap); align-items: center; justify-content: start;
        width: 100%; max-width: none; margin: 0; text-wrap: initial;
      }
      .story-intro { display: block; min-width: 0; }
      html[data-ver="f"] .as-host.story-refined .story-title {
        font-size: clamp(2.4rem, min(4.3vw, 7vh), 3.6rem); line-height: 1.04; letter-spacing: -.025em; white-space: nowrap;
      }
      html[data-ver="f"] .as-host.story-refined .story-astrid {
        display: inline; font-style: italic;
        background-image: linear-gradient(175deg, rgb(255 216 158 / var(--as-copy-alpha, 1)), rgb(235 145 71 / var(--as-copy-alpha, 1)));
      }
      .as-host[data-settled] .story-astrid { animation: story-name-glow 1.8s ease-in-out .15s both; }
      @keyframes story-name-glow { 0%, 100% { filter: none; } 45% { filter: drop-shadow(0 0 8px #ed984f45) brightness(1.12); } }
      .story-links { display: flex; align-items: center; gap: .65em; margin-top: 13px;
        font: 400 clamp(1rem, 1.3vw, 1.2rem)/1.3 "EB Garamond", Georgia, serif; letter-spacing: .01em;
        color: rgb(184 169 143 / var(--as-copy-alpha, 1)); }
      .story-links a { display: inline-block; color: inherit; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: .2em; }
      .story-links a:hover { color: rgb(244 202 141 / var(--as-copy-alpha, 1)); }
      .story-links a:focus-visible { outline: 1px solid #e0ab5e; outline-offset: 5px; border-radius: 2px; }
      .story-links .as-link::after { display: none; }
      .story-divider { opacity: .4; }
      .story-roadmap-grid { display: grid; grid-template-columns: max-content 18px max-content; align-items: center; justify-content: start; column-gap: var(--story-column-gap); min-width: 0; }
      .story-roadmap-lines { display: grid; gap: .8em; min-width: 0;
        font: 400 clamp(1.05rem, 1.75vw, 1.65rem)/1.24 "Cormorant Garamond", Georgia, serif; letter-spacing: -.015em; }
      .story-roadmap-lines > span { display: block; white-space: nowrap; }
      .story-era { font-weight: 400; font-style: normal; }
      .story-bridge { display: none; }
      .story-brace { width: 18px; height: 76px; color: rgb(224 171 94 / var(--as-copy-alpha, 1)); opacity: .65; }
      .story-powered { font: 400 clamp(.9rem, 1.1vw, 1.05rem)/1.35 "EB Garamond", Georgia, serif;
        color: rgb(184 169 143 / var(--as-copy-alpha, 1)); letter-spacing: 0; }
      .story-powered > span { display: block; color: rgb(236 197 126 / var(--as-copy-alpha, 1)); }
      html[data-ver="f"] .as-host.story-refined .as { margin-top: clamp(26px, 3.7vh, 38px); }
      html[data-ver="f"] .st-host.story-refined > .split { grid-template-columns: minmax(0, 36vw); }
      html[data-ver="f"] .st-host.story-refined h1 { max-width: none; text-wrap: initial; }
      html[data-ver="f"] .st-host.story-refined .story-title {
        font-size: clamp(2.3rem, 3.8vw, 3.8rem); line-height: 1.06; letter-spacing: -.015em; text-wrap: balance;
      }
      html[data-ver="f"] .st-host.story-refined .story-title .story-title-line { display: block; }
      html[data-ver="f"] .st-host.story-refined .story-lead {
        margin-top: clamp(18px, 2.7vh, 28px); font-size: clamp(1.3rem, 2vw, 1.8rem); line-height: 1.25; letter-spacing: 0; text-wrap: pretty;
      }
      html[data-ver="f"] .st-host.story-refined .story-note, html[data-ver="f"] .pa-host.story-refined .story-note {
        margin-top: clamp(14px, 2.3vh, 23px); font: 400 clamp(1rem, 1.35vw, 1.25rem)/1.45 "EB Garamond", Georgia, serif;
        color: var(--soft); letter-spacing: 0; text-wrap: pretty;
      }
      html[data-ver="f"] .pa-host.story-refined h1 { font-size: clamp(1.75rem, 2.65vw, 2.9rem); max-width: 13em; }
      /* Both sets of controls are outside the demo's aria-hidden visual panels. */
      .as-notes { position: absolute; inset: 0; z-index: 5; pointer-events: none; }
      .as-note-pin { position: absolute; display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0;
        background: transparent; color: #f7deb1; font: 500 11px/1 "DM Sans", system-ui, sans-serif; cursor: help;
        pointer-events: auto; touch-action: manipulation; transform: translate(-50%, -50%); }
      .as-note-pin span { display: grid; place-items: center; width: 21px; height: 21px; border-radius: 50%;
        border: 1px solid #b89561; background: #33291f; box-shadow: 0 1px 8px #0007; }
      .as-note-pin[aria-expanded="true"] span { background: #51402b; border-color: #efd3a2; }
      .as-note-pin:focus-visible { outline: 1px solid #efd3a2; outline-offset: -3px; border-radius: 50%; }
      .as-note-card { position: absolute; width: min(290px, calc(100% - 16px)); padding: 14px 16px;
        border: 1px solid #92754c; border-radius: 9px; background: #28221b; box-shadow: 0 12px 30px #0007;
        pointer-events: auto; color: #d2c4ae; font: 400 12px/1.5 "DM Sans", system-ui, sans-serif; text-align: left; }
      .as-note-card strong { display: block; margin-bottom: 5px; color: #f1d39d; font-weight: 500; font-size: 13px; }
      .as-note-card p { margin: 0; }
      .as-note-pin[hidden], .as-note-card[hidden] { display: none !important; }
      .as.has-demo-notes .as-scene-clip .as-name { left: 30px; }
      .as.has-demo-notes .as-step { padding-right: 34px; }
      @media (pointer: coarse) { .as-note-pin { width: 44px; height: 44px; } }
      @media (max-width: 1100px) and (min-width: 761px) {
        .story-roadmap-grid { grid-template-columns: max-content 15px max-content; }
        .story-roadmap-lines { font-size: 1.65vw; }
        .story-brace { width: 15px; }
        .story-powered { font-size: .9rem; }
      }
      @media (max-width: 760px) and (orientation: portrait), (max-width: 760px) and (min-height: 501px) {
        /* Two equal roadmap columns feed an upward-facing fork into one shared platform caption. */
        html[data-ver="f"] .as-host.story-refined { padding-inline: max(16px, 5vw); text-align: center; }
        html[data-ver="f"] .as-host.story-refined > .split { justify-items: center; }
        html[data-ver="f"] .as-host.story-refined h1 {
          grid-template-columns: minmax(0, 1fr); gap: clamp(13px, 2.2vh, 20px); justify-items: center;
        }
        .story-intro { width: 100%; text-align: center; }
        html[data-ver="f"] .as-host.story-refined .story-title { font-size: clamp(2.1rem, 9vw, 3rem); }
        html[data-ver="f"] .as-host.story-refined .story-astrid { display: inline; }
        .story-links { justify-content: center; margin-top: 7px; font-size: 1rem; }
        .story-roadmap-grid {
          width: min(100%, 520px); grid-template-columns: minmax(0, 1fr);
          column-gap: 0; row-gap: 0; justify-items: center; justify-content: center;
        }
        .story-roadmap-lines {
          width: 100%; grid-template-columns: repeat(2, minmax(0, 1fr));
          column-gap: clamp(12px, 4vw, 24px); row-gap: 0; align-items: start;
          font-size: clamp(1rem, 4.35vw, 1.35rem); line-height: 1.15; letter-spacing: -.015em;
        }
        .story-roadmap-lines > span {
          white-space: normal; text-align: center; text-wrap: balance; overflow-wrap: normal;
        }
        .story-era {
          display: block; margin-bottom: .12em; font-size: 1.12em;
          font-style: italic; font-weight: 500; color: rgb(236 197 126 / var(--as-copy-alpha, 1));
        }
        .story-brace { display: none; }
        .story-bridge {
          display: block; width: min(70%, 260px); height: 30px; margin-top: 7px;
          color: rgb(224 171 94 / var(--as-copy-alpha, 1)); opacity: .75;
        }
        .story-powered {
          grid-column: 1; text-align: center; white-space: nowrap;
          font-size: clamp(.96rem, 3.8vw, 1.1rem); line-height: 1.3;
        }
        .story-powered > span { display: inline; }
        html[data-ver="f"] .as-host.story-refined .as { margin-top: 16px; }
        html[data-ver="f"] .ac-host.story-refined h1 { font-size: clamp(1.65rem, 6.7vw, 2rem); }
        html[data-ver="f"] .pa-host.story-refined h1 { font-size: clamp(1.45rem, 6.2vw, 2rem); max-width: 23ch; }
        html[data-ver="f"] .pa-host.story-refined .story-note { font-size: .95rem; margin-top: 12px; }
        .as-note-card { padding: 11px 13px; font-size: 11.5px; }
        .as-note-pin span { width: 19px; height: 19px; font-size: 10px; }
      }
      @media (max-width: 760px) and (orientation: portrait), (max-width: 760px) and (min-height: 501px),
             (max-width: 1100px) and (orientation: portrait) {
        html[data-ver="f"] .st-host.story-refined > .split { grid-template-columns: minmax(0, 1fr); }
        html[data-ver="f"] .st-host.story-refined h1 { max-width: 34rem; }
        html[data-ver="f"] .st-host.story-refined .story-title { max-width: 24ch; font-size: clamp(1.85rem, 7.4vw, 2.5rem); }
        html[data-ver="f"] .st-host.story-refined .story-lead { margin-top: 14px; font-size: clamp(1.15rem, 4.8vw, 1.4rem); line-height: 1.2; }
        html[data-ver="f"] .st-host.story-refined .story-note { margin-top: 12px; font-size: 1rem; line-height: 1.3; }
      }
      /* 6 snug, a tablet on its side (stack.js): a narrower column in smaller type, so the stack beside it keeps its size. */
      @media (min-width: 761px) and (max-width: 1279px) and (orientation: landscape) and (min-height: 501px),
             (min-width: 761px) and (orientation: landscape) and (min-height: 501px) and (hover: none) and (pointer: coarse) {
        html[data-ver="f"] .st-host.story-refined > .split { grid-template-columns: minmax(0, 29vw); }
        html[data-ver="f"] .st-host.story-refined .story-title { font-size: clamp(1.9rem, 3.2vw, 2.6rem); }
        html[data-ver="f"] .st-host.story-refined .story-lead { margin-top: clamp(14px, 2.2vh, 22px); font-size: clamp(1.1rem, 1.7vw, 1.4rem); }
        html[data-ver="f"] .st-host.story-refined .story-note { margin-top: clamp(10px, 1.8vh, 18px); font-size: clamp(.92rem, 1.2vw, 1.05rem); line-height: 1.4; }
      }
      @media (max-width: 760px) and (orientation: portrait) and (max-height: 740px) {
        html[data-ver="f"] .as-host.story-refined h1 { gap: 10px; }
        html[data-ver="f"] .as-host.story-refined .story-title { font-size: 2rem; }
        .story-links { margin-top: 6px; }
        .story-roadmap-lines { font-size: clamp(.91rem, 3.9vw, 1.08rem); line-height: 1.11; }
        .story-bridge { height: 22px; margin-top: 2px; }
        .story-powered { font-size: .9rem; }
        html[data-ver="f"] .as-host.story-refined .as { margin-top: 11px; }
        html[data-ver="f"] .st-host.story-refined .story-title { font-size: 1.7rem; }
        html[data-ver="f"] .st-host.story-refined .story-lead { margin-top: 10px; font-size: 1.05rem; }
        html[data-ver="f"] .st-host.story-refined .story-note { margin-top: 8px; font-size: .95rem; }
        html[data-ver="f"] .st-host.story-refined .story-detail { display: none; }
      }
      @media (max-height: 500px) and (orientation: landscape) {
        /* In a short landscape row the introduction and roadmap share one
           column. Leave the remaining width for both editor panels. */
        html[data-ver="f"] .as-host.story-refined { padding: 18px 3.5vw 58px; }
        html[data-ver="f"] .as-host.story-refined > .split { width: 29%; }
        html[data-ver="f"] .as-host.story-refined h1 { grid-template-columns: minmax(0, 1fr); gap: 12px; }
        html[data-ver="f"] .as-host.story-refined .story-title { font-size: clamp(1.5rem, 3.8vw, 2.8rem); }
        .story-links { margin-top: 7px; font-size: .95rem; }
        .story-roadmap-grid { grid-template-columns: minmax(0, 1fr); gap: 10px; }
        .story-roadmap-lines { gap: .55em; font-size: clamp(.85rem, 1.9vw, 1.05rem); line-height: 1.13; }
        .story-roadmap-lines > span { white-space: normal; text-wrap: pretty; }
        .story-era { color: rgb(236 197 126 / var(--as-copy-alpha, 1)); font-style: italic; }
        .story-brace { display: none; }
        .story-powered { font-size: .86rem; }
        .story-powered > span { display: inline; }
        html[data-ver="f"] .as-host.story-refined .as { min-width: 0; margin: 0 0 0 2vw; --as-gap: 8px; }
        html[data-ver="f"] .st-host.story-refined > .split { grid-template-columns: minmax(0, 30vw); }
        html[data-ver="f"] .st-host.story-refined .story-title { font-size: clamp(1.8rem, 3.4vw, 2.5rem); }
        html[data-ver="f"] .st-host.story-refined .story-lead { margin-top: 12px; font-size: 1.05rem; }
        html[data-ver="f"] .st-host.story-refined .story-note { margin-top: 10px; font-size: .9rem; }
      }
      @media (max-height: 500px) and (orientation: landscape) and (max-width: 760px) {
        html[data-ver="f"] .st-host.story-refined .story-title { font-size: 1.5rem; }
        html[data-ver="f"] .st-host.story-refined .story-detail { display: none; }
        html[data-ver="f"] .st-host.story-refined .story-lead { line-height: 1.14; font-size: 1rem; }
        html[data-ver="f"] .st-host.story-refined .story-note { line-height: 1.18; }
        html[data-ver="f"] .pa-host.story-refined h1 { font-size: 1.4rem; }
      }
      @media (orientation: landscape) and (max-height: 350px) {
        html[data-ver="f"] .st-host.story-refined { padding: 24px 4vw 60px; }
        html[data-ver="f"] .st-host.story-refined > .split { grid-template-columns: minmax(0, 34vw); }
        html[data-ver="f"] .st-host.story-refined .story-title { font-size: 1.4rem; }
        html[data-ver="f"] .st-host.story-refined .story-detail { display: none; }
      }
      @media (max-width: 600px) and (orientation: portrait) and (max-height: 740px) {
        html[data-ver="f"] .st-host.story-refined { padding: 36px 16px 68px; }
        html[data-ver="f"] .st-host.story-refined .story-lead { margin-top: 7px; line-height: 1.12; }
        html[data-ver="f"] .st-host.story-refined .story-note { margin-top: 6px; line-height: 1.16; }
      }
      @media (max-width: 600px) and (orientation: portrait) and (max-height: 620px) {
        html[data-ver="f"] .st-host.story-refined { padding-top: 26px; }
        html[data-ver="f"] .st-host.story-refined .num { margin-bottom: 6px; }
        html[data-ver="f"] .st-host.story-refined .story-title { font-size: 1.45rem; }
        html[data-ver="f"] .st-host.story-refined .story-lead { font-size: .97rem; }
        html[data-ver="f"] .st-host.story-refined .story-note { font-size: .88rem; }
      }
      @media (pointer: coarse) {
        .story-links a { position: relative; }
        .story-links a::before { content: ""; position: absolute; inset: -10px -6px; }
      }
      /* Slide 5 now shares the network's soft radial ink reveal/gather with slide 4.
         The canonical text stays put for the editor's Safari/WebKit paint path. */
      .as-mobile-links, .as-mobile-roadmap { display: none; opacity: var(--as-reveal-alpha, 1); }
      .as-copy .num { color: rgb(224 171 94 / var(--as-copy-alpha, 1)); }
      .as-copy .num .act { color: rgb(184 169 143 / var(--as-copy-alpha, 1)); }
      .as-copy.as-spreading .num,
      .as-copy.as-spreading .num .act,
      .as-copy.as-spreading .story-title,
      html[data-ver="f"] .as-host.story-refined .as-copy.as-spreading .story-title .story-astrid,
      .as-copy.as-spreading .story-links,
      .as-copy.as-spreading .story-links a,
      .as-copy.as-spreading .story-links .story-divider,
      .as-copy.as-spreading .story-roadmap-lines > span,
      .as-copy.as-spreading .story-roadmap-lines .story-era,
      .as-copy.as-spreading .story-powered,
      .as-copy.as-spreading .story-powered > span {
        color: transparent; -webkit-text-fill-color: transparent;
        -webkit-background-clip: text; background-clip: text; background-attachment: fixed;
        background-image: radial-gradient(circle at var(--as-x, 0px) var(--as-y, 0px),
          rgb(var(--as-ink)) var(--as-inner, 0px), transparent var(--as-outer, 0px));
      }
      .as-copy.as-spreading .num { --as-ink: 224 171 94; }
      .as-copy.as-spreading .num .act { --as-ink: 184 169 143; }
      .as-copy.as-spreading .story-title { --as-ink: 239 230 214; }
      .as-copy.as-spreading .story-title .story-astrid { --as-ink: 240 175 110; }
      .as-copy.as-spreading .story-links, .as-copy.as-spreading .story-links a,
      .as-copy.as-spreading .story-links .story-divider { --as-ink: 184 169 143; }
      .as-copy.as-spreading .story-roadmap-lines > span { --as-ink: 239 230 214; }
      .as-copy.as-spreading .story-roadmap-lines .story-era { --as-ink: 236 197 126; }
      .as-copy.as-spreading .story-powered { --as-ink: 184 169 143; }
      .as-copy.as-spreading .story-powered > span { --as-ink: 236 197 126; }
            @media (max-width: 760px) and (orientation: portrait), (max-width: 760px) and (min-height: 501px) {
        html[data-ver="f"] .as-host.story-refined {
          padding-top: clamp(28px, 4.4vh, 38px);
          padding-bottom: max(59px, calc(env(safe-area-inset-bottom) + 51px));
        }
        html[data-ver="f"] .as-host.story-refined h1 { gap: clamp(9px, 1.6vh, 15px); }
        html[data-ver="f"] .as-host.story-refined .as { margin-top: 18px; }
        .as-host.story-refined .story-intro > .story-links { display: none; }
        html[data-ver="f"] .as-host.story-refined .as-mobile-links {
          display: flex; flex: none; align-items: center; justify-content: center;
          position: relative; z-index: 2; margin: 9px auto 0; padding: 0;
          width: fit-content; font-size: 1rem; line-height: 1.4;
          opacity: var(--as-reveal-alpha, 1);
        }

      }
      @media (max-width: 760px) and (orientation: portrait) and (max-height: 740px) {
        html[data-ver="f"] .as-host.story-refined {
          padding-top: 25px; padding-bottom: max(54px, calc(env(safe-area-inset-bottom) + 48px));
        }
        html[data-ver="f"] .as-host.story-refined h1 { gap: 8px; }
        html[data-ver="f"] .as-host.story-refined .as { margin-top: 12px; }
        html[data-ver="f"] .as-host.story-refined .as-mobile-links { margin-top: 6px; }
      }
      /* Portrait phones only (not the 600-760 px tablets, which keep the roadmap in the heading). */
      @media (max-width: 600px) and (orientation: portrait), (max-width: 600px) and (min-height: 501px) {
        /* The roadmap sits below the demo on phones: the copy inside the heading is hidden and this
           copy follows the reveal alpha instead of the ink sweep, like the links below it. */
        .as-host.story-refined h1 .story-roadmap-grid { display: none; }
        /* App | Vision stays in the heading under "Meet Astrid" (inside .as-copy, so the ink reveal
           covers it); the below-demo clone is only for 600-760 px portrait. */
        .as-host.story-refined .story-intro > .story-links { display: flex; }
        html[data-ver="f"] .as-host.story-refined .as-mobile-links { display: none; }
        html[data-ver="f"] .as-host.story-refined .as-mobile-roadmap {
          display: grid; flex: none; position: relative; z-index: 2; margin: 12px auto 0;
          color: rgb(239 230 214); opacity: var(--as-reveal-alpha, 1);
        }
        .as-mobile-roadmap .story-roadmap-lines { font-size: clamp(.95rem, 4vw, 1.2rem); line-height: 1.12; }
        .as-mobile-roadmap .story-bridge { height: 24px; margin-top: 3px; }
        .as-mobile-roadmap .story-powered { font-size: clamp(.9rem, 3.5vw, 1rem); }
      }
      @media (max-width: 600px) and (orientation: portrait) and (max-height: 740px) {
        html[data-ver="f"] .as-host.story-refined .as-mobile-roadmap { margin-top: 8px; }
        .as-mobile-roadmap .story-roadmap-lines { font-size: clamp(.88rem, 3.8vw, 1.02rem); }
        .as-mobile-roadmap .story-bridge { height: 18px; margin-top: 2px; }
        .as-mobile-roadmap .story-powered { font-size: .85rem; }
      }
      @media (prefers-reduced-motion: reduce) {
        .as-host[data-settled] .story-astrid { animation: none; }
      }
      html.deck-motion-off .as-host[data-settled] .story-astrid { animation: none; }
    `;
    document.head.appendChild(style);
  }
  for (const { host, html } of hosts) {
    if (!host || host.classList.contains('story-refined')) continue;
    const heading = host.querySelector('h1');
    if (!heading) continue;
    heading.innerHTML = html;
    heading.querySelectorAll('.story-links a').forEach(link => link.addEventListener('click', event => event.stopPropagation()));
    const fallback = host.querySelector('.body');
    if (fallback) { fallback.textContent = ''; fallback.hidden = true; }
    host.classList.add('story-refined');
  }
  // Mobile puts App | Vision after the editor and its timeline, not between the
  // introduction and the demo. Keep the existing heading links on desktop.
  const demoSlide = document.querySelector('.as-host');
  const headingLinks = demoSlide?.querySelector('.story-intro > .story-links');
  const headingRoadmap = demoSlide?.querySelector('h1 .story-roadmap-grid');
  if (headingRoadmap && !demoSlide.querySelector('.as-mobile-roadmap') && demoSlide.querySelector('.as')) {
    // Phones also show Today / Soon / Open Models after the demo, before the links.
    // Like the links, the copy is display:none outside phones, so it is never read twice.
    const mobileRoadmap = headingRoadmap.cloneNode(true);
    mobileRoadmap.classList.add('as-mobile-roadmap');
    demoSlide.appendChild(mobileRoadmap);
  }
  if (headingLinks && !demoSlide.querySelector('.as-mobile-links') && demoSlide.querySelector('.as')) {
    const mobileLinks = headingLinks.cloneNode(true);
    mobileLinks.classList.add('as-mobile-links');
    mobileLinks.querySelectorAll('a').forEach(link =>
      link.addEventListener('click', event => event.stopPropagation()));
    demoSlide.appendChild(mobileLinks);
  }
})();

// Shared dismissal for scene details that stay open after their trigger.
(() => {
  const entries = [];
  // The deck dismisses overlays on vertical input only if no local control took it.
  const navigationKeys = new Set(['ArrowLeft', 'ArrowRight', ' ', 'PageUp', 'PageDown', 'Home', 'End']);
  const active = () => {
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i];
      try { if (entry.isOpen()) return entry; } catch (error) { console.error('Deck overlay state failed', error); }
    }
    return null;
  };
  const close = (entry = active(), reason = 'outside', event = null) => {
    if (!entry) return;
    try { entry.close(reason, event); } catch (error) { console.error('Deck overlay close failed', error); }
  };
  const contains = (entry, event) => {
    try { return !!entry.contains(event.target, event); } catch (error) { console.error('Deck overlay containment failed', error); return false; }
  };
  // Explicit controls own both their click and their native Space activation.
  // Include descendants so the arrow icon and its surrounding button agree.
  const isControl = target => !!(target?.isContentEditable || target?.closest?.(
    'button, a[href], input, select, textarea, video[controls], [role="button"], .fw-card, .st-plane'
  ));
  const dismissForNavigation = event => close(active(), 'navigation', event);
  window.deckOverlay = {
    isControl,
    dismissForNavigation,
    register(entry) {
      if (!entry || typeof entry.isOpen !== 'function' || typeof entry.contains !== 'function' || typeof entry.close !== 'function') {
        throw new TypeError('A deck overlay needs isOpen, contains, and close functions');
      }
      entries.push(entry);
      return () => { const i = entries.indexOf(entry); if (i >= 0) entries.splice(i, 1); };
    },
  };
  window.addEventListener('click', event => {
    const entry = active();
    if (!entry || contains(entry, event)) return;
    const activate = isControl(event.target);
    close(entry, 'outside', event);
    // A background tap only dismisses. An intentional action should still
    // reach its original handler exactly once, even when a detail was open.
    if (!activate) { event.preventDefault(); event.stopPropagation(); }
  }, true);
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || (event.key === ' ' && isControl(event.target))) return;
    const entry = active();
    if (!entry) return;
    if (event.key === 'Escape') { close(entry, 'escape', event); event.preventDefault(); event.stopPropagation(); }
    else if (navigationKeys.has(event.key)) close(entry, 'navigation', event);
  }, true);
  let touch = null;
  window.addEventListener('touchstart', event => {
    const point = event.touches[0];
    touch = point ? { x: point.clientX, y: point.clientY,
      interactive: !!event.target.closest?.('button, a, [role="button"], .fw-card, .fw-full, .fw-ask, .vc, .vc-box, .st-card, .st-flag, .as-note-card') } : null;
  }, { capture: true, passive: true });
  window.addEventListener('touchend', event => {
    if (!touch) return;
    const point = event.changedTouches[0], start = touch; touch = null;
    if (!point || start.interactive) return;
    const dx = point.clientX - start.x, dy = point.clientY - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) dismissForNavigation(event);
  }, { capture: true, passive: true });
})();

// Keep the previously approved forward-arrival pacing, not the ambient/media speed.
(function deckStoryPacing() {
  if (typeof window.deckNow !== 'function' || window.deckStoryPacing) return;
  const nativeNow = window.deckNow;
  const phone = window.matchMedia?.('(max-width: 600px), (orientation: landscape) and (max-height: 500px)');
  let previous = nativeNow(), elapsed = previous;
  const rate = () => {
    const ctx = window.deckNav;
    if (!ctx || ctx.direct || ctx.rest || ctx.back || window.deckStill?.() || !ctx.isTransitionCurrent()) return 1;
    if (ctx.to === 6) return phone?.matches ? 1.7 : 1.45;
    return ctx.to === 7 ? 1.3 : 1;
  };
  window.deckStoryPacing = { rate };
  window.deckNow = () => { const now = nativeNow(); elapsed += Math.max(0, now - previous) * rate(); previous = now; return elapsed; };
  phone?.addEventListener?.('change', () => window.deckRetime?.());
})();

// Let each card arrive before its chat marker pulses; the matching timeline
// marker follows 850 ms later, and never before its output exists.
window.createAstridDemoNotes = function createAstridDemoNotes(root, targets) {
  const slide = root.closest('.slide'), msgs = root.querySelector('.as-msgs');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const quiet = () => reduced.matches || window.deckStill?.();
  const CHAT_MARKER_DELAY = 500, EDITOR_MARKER_DELAY = 850;
  const EDGE_INSET = 21; // a timeline marker's centre sits this far inside its clip's end, so its ring clears the clip's edge
  const definitions = [
    { title: 'Build with extensions', text: 'Your agent uses extensions such as Three.js to turn your request into a scene on the timeline.', x: 0, y: .5 },
    { title: 'Put open models to work', text: 'Your agent works out how to use open models on your machine. Here, Qwen turns the scene into reference images.', x: .5, y: .5 },
    { title: 'Bring it all together', text: 'Your agent combines the scenes, images and motion guides on your timeline into finished creative work. You can keep editing every part.', x: 1, y: .5 },
  ];
  const layer = document.createElement('div'); layer.className = 'as-notes';
  const card = document.createElement('div'); card.id = 'astrid-demo-note'; card.className = 'as-note-card'; card.hidden = true; card.setAttribute('role', 'tooltip');
  const title = document.createElement('strong'), description = document.createElement('p'); card.append(title, description);
  let active = null, pinned = false, hideTimer = 0, enabled = false, generation = 0, notify;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const isHere = () => slide.classList.contains('on') && !root.classList.contains('is-resetting');
  const positionCard = () => {
    if (!active) return;
    const host = root.getBoundingClientRect(), anchor = active.button.getBoundingClientRect();
    card.style.left = `${clamp(anchor.left - host.left + anchor.width / 2 - card.offsetWidth / 2, 8, host.width - card.offsetWidth - 8)}px`;
    card.style.top = `${clamp(anchor.top - host.top - card.offsetHeight - 8, 8, host.height - card.offsetHeight - 8)}px`;
  };
  const close = () => {
    clearTimeout(hideTimer); hideTimer = 0;
    if (active) { active.button.setAttribute('aria-expanded', 'false'); active.button.removeAttribute('aria-describedby'); }
    const changed = !!active;
    active = null; pinned = false; card.hidden = true;
    if (changed) notify?.();
  };
  const show = pin => {
    if (pin.button.hidden) return;
    clearTimeout(hideTimer);
    if (active !== pin) close();
    active = pin; title.textContent = `${pin.index + 1}. ${definitions[pin.index].title}`;
    description.textContent = definitions[pin.index].text; card.hidden = false;
    pin.button.setAttribute('aria-expanded', 'true'); pin.button.setAttribute('aria-describedby', card.id); positionCard();
    notify?.();
  };
  const scheduleClose = () => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!pinned && active && !active.button.matches(':focus-visible') && !card.matches(':hover')) close();
    }, 140);
  };
  const makePin = (index, location) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = `as-note-pin as-note-${location}`; button.hidden = true;
    button.setAttribute('data-note', String(index + 1)); button.setAttribute('data-location', location);
    button.setAttribute('aria-label', `${index + 1}: ${definitions[index].title} (${location === 'chat' ? 'chat' : 'timeline'})`);
    button.setAttribute('aria-controls', card.id); button.setAttribute('aria-expanded', 'false');
    const number = document.createElement('span'); number.textContent = String(index + 1); button.appendChild(number);
    const pin = { button, number, index, location, revealed: false, animation: null };
    button.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') show(pin); });
    button.addEventListener('pointerleave', scheduleClose); button.addEventListener('focus', () => show(pin)); button.addEventListener('blur', scheduleClose);
    button.addEventListener('click', event => { event.stopPropagation(); if (active === pin && pinned) close(); else { show(pin); pinned = true; } });
    layer.appendChild(button); return pin;
  };
  const groups = definitions.map((_, index) => ({ chat: makePin(index, 'chat'), editor: makePin(index, 'editor'), row: null, started: false, chatDue: false, due: false, chatTimer: null, editorTimer: null }));
  const reveal = (pin, visible) => {
    if (pin.button.hidden === visible) pin.button.hidden = !visible;
    if (!visible) { if (active === pin) close(); return; }
    if (pin.revealed) return;
    pin.revealed = true;
    if (!quiet() && typeof pin.number.animate === 'function') pin.animation = pin.number.animate([
      { opacity: 0, transform: 'scale(.6)', boxShadow: '0 0 0 0 rgba(240,198,126,0)' },
      { opacity: 1, transform: 'scale(1.16)', boxShadow: '0 0 0 7px rgba(240,198,126,.24)', offset: .4 },
      { opacity: 1, transform: 'scale(1)', boxShadow: '0 0 0 13px rgba(240,198,126,0)' },
    ], { duration: 850, easing: 'cubic-bezier(.2,.7,.2,1)' });
  };
  const positionPin = (pin, x, y, host) => {
    pin.button.style.left = `${clamp(x - host.left, 12, host.width - 12)}px`;
    pin.button.style.top = `${clamp(y - host.top, 12, host.height - 12)}px`;
  };
  const place = () => {
    // Reset already hides every marker. The first chat reveal, not each
    // incoming message, needs the editor and chat geometry.
    if (!enabled || !groups.some(group => group.chatDue)) return;
    const host = root.getBoundingClientRect(), chatBox = msgs.getBoundingClientRect();
    const visible = isHere() && host.width > 0 && host.height > 0;
    // Read every anchor before changing the first marker's position or visibility.
    const anchors = groups.map((group, index) => {
      const row = visible && group.chatDue && group.row?.isConnected ? group.row.getBoundingClientRect() : null;
      const chatVisible = !!(visible && group.chatDue && row && row.height > 0 && row.top >= chatBox.top - 1 && row.bottom <= chatBox.bottom + 1);
      // The image-row explanation appears as soon as that row starts producing
      // frames, and stays in its centre rather than jumping between thumbnails.
      const target = targets[index];
      const ready = index === 1 ? !!target.parentElement.querySelector('.as-frame-clip.is-ready') : target.classList.contains('is-ready') && target.style.opacity !== '0';
      const editorVisible = visible && group.started && group.due && ready;
      const box = editorVisible ? (index === 1 ? target.parentElement : target).getBoundingClientRect() : null;
      return { group, row, chatVisible, box, editorVisible };
    });
    anchors.forEach(({ group, row, chatVisible, box, editorVisible }, index) => {
      if (chatVisible) positionPin(group.chat, row.right - 16, row.top + row.height / 2, host);
      reveal(group.chat, chatVisible);
      if (editorVisible) {
        const point = definitions[index];
        positionPin(group.editor, box.left + (point.x === .5 ? box.width / 2 : point.x ? box.width - EDGE_INSET : EDGE_INSET), box.top + (point.y === .5 ? box.height / 2 : point.y ? box.height - 12 : 12), host);
      }
      reveal(group.editor, editorVisible);
    });
    positionCard();
  };
  const sync = () => {
    if (!isHere()) return;
    const rows = [...msgs.querySelectorAll('.as-step')];
    if (!rows.length) { place(); return; }
    enabled = true;
    groups.forEach((group, index) => {
      group.row = rows[index] || null;
      if (!group.row || group.started) return;
      group.started = true;
      if (quiet()) { group.chatDue = group.due = true; return; }
      const visit = generation, ctx = window.deckNav;
      const current = () => generation === visit && enabled && isHere() && ctx?.isCurrent();
      group.chatTimer = window.deckLater(() => {
        group.chatTimer = null;
        if (!current()) return;
        group.chatDue = true; place();
        // Schedule from the chat reveal, not the row insertion, so a late
        // callback cannot collapse both pulses into the same frame.
        group.editorTimer = window.deckLater(() => {
          group.editorTimer = null;
          if (!current()) return;
          group.due = true; place();
        }, EDITOR_MARKER_DELAY, ctx);
      }, CHAT_MARKER_DELAY, ctx);
    });
    place();
  };
  card.addEventListener('pointerenter', () => clearTimeout(hideTimer)); card.addEventListener('pointerleave', scheduleClose);
  card.addEventListener('click', event => event.stopPropagation()); layer.appendChild(card); root.appendChild(layer);
  root.setAttribute('role', 'group'); slide.classList.add('has-demo-notes');
  // The animated stack copies the editor root and its panels, without
  // the slide. Keep the space for note pins there too so rows don't rewrap.
  root.classList.add('has-demo-notes');
  window.deckOverlay.register({ isOpen: () => active !== null, contains: target => layer.contains(target), close });
  const observer = new ResizeObserver(place); observer.observe(root); observer.observe(msgs); observer.observe(root.querySelector('.as-tl'));
  // Only new top-level rows are observed, not the animated text or our controls.
  const chatObserver = new MutationObserver(sync); chatObserver.observe(msgs, { childList: true });
  msgs.addEventListener('scroll', place, { passive: true });
  window.addEventListener('deck-motion', () => {
    if (!quiet()) return;
    groups.forEach(group => {
      if (group.started) group.chatDue = group.due = true;
      window.deckCancelLater(group.chatTimer); group.chatTimer = null;
      window.deckCancelLater(group.editorTimer); group.editorTimer = null;
      [group.chat, group.editor].forEach(pin => pin.animation?.cancel());
    });
    place();
  });
  return {
    update() { enabled = true; chatObserver.takeRecords(); sync(); },
    reset() {
      generation++; enabled = false; close();
      // Discard queued old-row notifications when a visit or tour is retired.
      chatObserver.takeRecords();
      groups.forEach(group => {
        window.deckCancelLater(group.chatTimer); group.chatTimer = null;
        window.deckCancelLater(group.editorTimer); group.editorTimer = null;
        group.row = null; group.started = false; group.chatDue = false; group.due = false;
        [group.chat, group.editor].forEach(pin => { pin.button.hidden = true; pin.revealed = false; pin.animation?.cancel(); pin.animation = null; });
      });
    },
    isOpen: () => active !== null,
    onChange(fn) { notify = fn; },
  };
};
