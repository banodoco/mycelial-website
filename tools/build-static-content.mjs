#!/usr/bin/env node

/** Derive the no-JavaScript tier's authored content from content/content.js. */
import { readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTENT, menuHeadingExtra } from '../content/content.js';
import { manifestoLinks } from '../content/manifesto-links.js';
import { manifestoConcepts } from '../content/manifesto-concepts.js';
import { manifestoVerse } from '../content/manifesto-verse.js';
import { JOURNEY_CHAPTER_IDS } from '../journey/structure.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = resolve(ROOT, 'static/index.html');
const CHECK = process.argv.includes('--check');

const contentChapterIds = Object.keys(CONTENT.chapters);
if (JSON.stringify(contentChapterIds) !== JSON.stringify(JOURNEY_CHAPTER_IDS)) {
  throw new Error('content chapters must match the canonical journey chapter order');
}

function valueAt(path) {
  let value = CONTENT;
  for (const key of path.split('.')) {
    value = Array.isArray(value) ? value[Number(key)] : value?.[key];
  }
  if (typeof value !== 'string') {
    throw new Error(`${path} does not resolve to a string in content/content.js`);
  }
  return value;
}

const escapeText = (value) => value
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');
const escapeAttribute = (value) => escapeText(value).replaceAll('"', '&quot;');

function derive(source) {
  const bindings = [...source.matchAll(/<[a-z][^>]*\bdata-src="([^"]+)"[^>]*>/gi)];
  let textCount = 0;
  // Match the live Intro's closing emphasis and the three leading verbs.
  // Rebuild the fixed markup from escaped copy on each run.
  const compound = '<span class="mycelial-compound">open-source</span>';
  // Strip the wrapping hints before checking the plain text bindings.
  let output = source.replaceAll(compound, 'open-source')
    .replace(/<span class="menu-extra">([^<]*)<\/span>/g, '$1');
  output = output.replace(
    /(<h[12]\b[^>]*\bdata-src="chapters\.(mission|inspire|equip|connect)\.heading"[^>]*>)[^<]*(?:<em class="mycelial-heading-accent">[^<]*<\/em>[^<]*)?(<\/h[12]>)/gi,
    (_match, open, chapter, close) => {
      const heading = escapeText(valueAt(`chapters.${chapter}.heading`));
      const word = chapter === 'mission' ? /\S+$/ : /^\S+/;
      textCount += 1;
      return open + heading.replace(word, '<em class="mycelial-heading-accent">$&</em>') + close;
    },
  );
  output = output.replace(
    /(<h2\b[^>]*\bdata-src="chapters\.final\.heading"[^>]*>)[\s\S]*?(<\/h2>)/gi,
    (_match, open, close) => {
      const heading = valueAt('chapters.final.heading');
      const start = heading.indexOf('accelerate a 2nd Renaissance');
      textCount += 1;
      return `${open}${escapeText(heading.slice(0, start))}<span class="mycelial-renaissance-accent">${escapeText(heading.slice(start))}</span>${close}`;
    },
  );
  // Manifesto keeps its stanzas and its inline note in the fallback; each
  // verse line (`\n` in the content) is its own .manifesto-verse block, the
  // same verse lines and tints as the animated page (2026-11-12).
  output = output.replace(
    /(<div\b[^>]*\bdata-src="manifesto\.body"[^>]*>)[\s\S]*?(<\/div>)/gi,
    (_match, open, close) => {
      textCount += 1;
      const note = CONTENT.manifesto.note ? `<button type="button" class="manifesto-note-trigger" aria-label="Read note 1 about fungi" title="${escapeAttribute(CONTENT.manifesto.note)}" data-manifesto-note="${escapeAttribute(CONTENT.manifesto.note)}">[1]</button>` : '';
      return `${open}${CONTENT.manifesto.lines.map((line, i) => {
        const { words, lineStarts } = manifestoVerse(line);
        const concepts = manifestoConcepts(words, i);
        const destinations = i === CONTENT.manifesto.lines.length - 1 ? manifestoLinks(words) : new Map();
        const rendered = words.map((word, index) => {
          const destination = destinations.get(index);
          if (destination) {
            const text = word.match(/^[A-Za-z]+/)?.[0] || word;
            const tint = destination.concept ? ` is-tinted concept-${destination.concept}` : '';
            const inkTint = destination.concept ? ` manifesto-concept concept-${destination.concept}` : '';
            const open = index === destination.start ? `<a class="manifesto-chapter-link is-phrase${destination.end > destination.start ? ' is-connected' : ''}${tint}" href="#/${destination.chapter}" data-manifesto-link="${destination.label}">` : '';
            const close = index === destination.end ? '</a>' : '';
            return `${open}<span class="manifesto-link-ink${inkTint}">${index > destination.start ? ' ' : ''}${escapeText(text)}</span>${close}${escapeText(word.slice(text.length))}`;
          }
          const concept = concepts.get(index);
          if (!concept) return escapeText(word);
          const ink = concept.id === 'synthesis'
            ? [...concept.ink].map((character, characterIndex) => `<span class="manifesto-synthesis-glyph" style="--synthesis-position:${100 * (concept.characterOffset + characterIndex) / (concept.characterTotal - 1)}%">${escapeText(character)}</span>`).join('')
            : concept.id === 'imagination'
            ? [...concept.ink].map((character, characterIndex) => `<span class="manifesto-spectrum-glyph" style="--spectrum-index:${concept.characterOffset + characterIndex}">${escapeText(character)}</span>`).join('')
            : concept.id === 'vitality'
              ? [...concept.ink].map(character => `<span class="manifesto-vitality-glyph">${escapeText(character)}</span>`).join('')
              : escapeText(concept.ink || word);
          const openThread = concept.id === 'kinship' && index === concept.start ? '<span class="manifesto-phrase-thread">' : '';
          const closeThread = concept.id === 'kinship' && index === concept.end ? '</span>' : '';
          return `${openThread}<span class="manifesto-concept concept-${concept.id}" style="--concept-index:${concept.offset || 0}">${ink}</span>${closeThread}${escapeText(concept.suffix || '')}`;
        });
        // A verse line closes on its separating space, as on the live page,
        // so the copied text still reads as prose.
        const body = rendered.map((html, index) => {
          const destination = destinations.get(index);
          const verse = lineStarts.indexOf(index);
          const space = index && !(destination && index > destination.start) ? ' ' : '';
          return verse < 0 ? `${space}${html}` : `${verse > 0 ? `${space}</span>` : ''}<span class="manifesto-verse">${html}`;
        }).join('');
        return `<p>${body}</span>${i === 0 && note ? ` ${note}` : ''}</p>`;
      }).join('')}${close}`;
    },
  );
  output = output.replace(
    /(<([a-z][\w:-]*)\b[^>]*\bdata-src="([^"]+)"[^>]*>)([^<]*)(<\/\2>)/gi,
    (_match, open, _tag, path, _oldText, close) => {
      textCount += 1;
      const text = escapeText(valueAt(path));
      const content = path === 'chapters.mission.menuHeading'
        ? text.replace(escapeText(menuHeadingExtra), '<span class="menu-extra">$&</span>') : text;
      return `${open}${content}${close}`;
    },
  );
  if (textCount !== bindings.length) {
    throw new Error(`updated ${textCount} text bindings but found ${bindings.length}; check data-src content and approved inline markup`);
  }
  // Preserve the actual hyphen for search and the content drift check.
  output = output.replace(
    /<(h1|p)\b[^>]*data-src="chapters\.mission\.(?:heading|sub)"[^>]*>[\s\S]*?<\/\1>/gi,
    block => block.replaceAll('open-source', compound),
  );

  // A content label inside an anchor owns that anchor's destination. This
  // covers both direct CTA labels and the visually-hidden social labels.
  let linkCount = 0;
  const bindAnchor = (anchor, path) => {
    const href = valueAt(path.replace(/\.label$/, '.href'));
    if (!/\bhref="[^"]*"/.test(anchor)) throw new Error(`${path} is on an anchor without href`);
    linkCount += 1;
    return anchor.replace(/\bhref="[^"]*"/, `href="${escapeAttribute(href)}"`);
  };
  // CTA labels carry data-src on the anchor itself.
  output = output.replace(/<a\b[^>]*\bdata-src="([^"]+\.label)"[^>]*>/gi,
    (anchor, path) => bindAnchor(anchor, path));
  // Icon-only social links carry their canonical label in a hidden child.
  output = output.replace(/<a\b([^>]*)>((?:(?!<\/a>)[\s\S])*?<span\b[^>]*\bdata-src="(site\.social\.\d+\.label)"[^>]*>[^<]*<\/span>)<\/a>/gi,
    (anchor, _attributes, _body, path) => {
      const text = escapeAttribute(valueAt(path));
      return bindAnchor(anchor, path)
        .replace(/\baria-label="[^"]*"/, `aria-label="${text}"`)
        .replace(/\btitle="[^"]*"/, `title="${text}"`);
    });
  /* A menu row's outbound link is CONTENT'S, not the markup's (2026-12-21).
     The site-map panel's rows are the live rail's (`journey/rail.js` builds
     each from `n.link.href`), and the no-JS tier carries the same rows as
     authored anchors — so the one thing that can silently drift is the href:
     when Equipping's two initiatives were renamed, the labels and one-liners
     came back from `data-src` but this anchor kept pointing at the retired
     repository. Derive it here, from the node the row names, exactly as the
     label above it already is; a row whose node has no card link keeps its
     authored href. */
  output = output.replace(
    /(<li\b[^>]*\bclass="[^"]*\bmenu-row\b[^"]*"[^>]*>\s*<a\b[^>]*?)\bhref="[^"]*"([^>]*>(?:(?!<\/a>)[\s\S])*?<span\b[^>]*\bdata-src="(nodes\.[\w.]+)\.label")/gi,
    (match, open, rest, node) => {
      const href = CONTENT.nodes[node.slice('nodes.'.length)]?.card?.link?.href;
      if (typeof href !== 'string') return match;
      linkCount += 1;
      return `${open}href="${escapeAttribute(href)}"${rest}`;
    });

  // A `#/chapter` URL has the native fragment `/chapter`. Make the existing
  // focusable section that target, deriving both the IDs and the enhancement
  // router's chapter order from the canonical navigation schema.
  const sectionChapters = [];
  output = output.replace(/<section\b[^>]*>/gi, (section) => {
    const className = /\bclass="([^"]*)"/i.exec(section)?.[1] || '';
    if (!className.split(/\s+/).includes('chapter')) return section;
    const chapter = /\bdata-chapter="([^"]+)"/i.exec(section)?.[1];
    if (!chapter || !JOURNEY_CHAPTER_IDS.includes(chapter)) {
      throw new Error(`static chapter is missing from journey schema: ${chapter || '<empty>'}`);
    }
    if (sectionChapters.includes(chapter)) throw new Error(`duplicate static chapter: ${chapter}`);
    if (!/\bid="[^"]*"/i.test(section)) throw new Error(`static chapter has no id: ${chapter}`);
    sectionChapters.push(chapter);
    return section.replace(/\bid="[^"]*"/i, `id="/${chapter}"`);
  });
  if (JSON.stringify(sectionChapters) !== JSON.stringify(JOURNEY_CHAPTER_IDS)) {
    throw new Error(`static chapter order must be ${JOURNEY_CHAPTER_IDS.join(', ')}`);
  }

  let routerChapterLists = 0;
  output = output.replace(/\bvar CHAPTERS = \[[^\n;]*\];/, () => {
    routerChapterLists += 1;
    return `var CHAPTERS = ${JSON.stringify(JOURNEY_CHAPTER_IDS)};`;
  });
  if (routerChapterLists !== 1) throw new Error('expected one static CHAPTERS declaration');

  return { output, textCount, linkCount, routeTargetCount: sectionChapters.length };
}

const source = await readFile(OUTPUT, 'utf8');
const result = derive(source);
if (CHECK) {
  if (result.output !== source) {
    console.error('static/index.html content drifted from content/content.js');
    console.error('run: node tools/build-static-content.mjs');
    process.exitCode = 1;
  } else {
    console.log(`static content OK (${result.textCount} text bindings, ${result.linkCount} link bindings, ${result.routeTargetCount} route targets)`);
  }
} else {
  const temporary = `${OUTPUT}.tmp`;
  await writeFile(temporary, result.output, 'utf8');
  await rename(temporary, OUTPUT);
  console.log(`generated static/index.html (${result.textCount} text bindings, ${result.linkCount} link bindings, ${result.routeTargetCount} route targets)`);
}
