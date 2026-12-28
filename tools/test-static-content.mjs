#!/usr/bin/env node

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTENT } from '../content/content.js';
import { JOURNEY_CHAPTER_IDS } from '../journey/structure.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const check = spawnSync(process.execPath, ['tools/build-static-content.mjs', '--check'], {
  cwd: root,
  encoding: 'utf8',
});
assert.equal(check.status, 0, `${check.stdout}${check.stderr}`);

const html = await readFile(resolve(root, 'static/index.html'), 'utf8');
const chapterIds = JOURNEY_CHAPTER_IDS;
assert.deepEqual(Object.keys(CONTENT.chapters), chapterIds);
for (const { heading, sub } of Object.values(CONTENT.chapters)) {
  assert.match(heading, /[^.\s]\.$/, heading);
  assert.match(sub, /^[A-Z].*[a-z].*[.!?]$/, 'Keep sentence punctuation and casing in the description source');
}
const landing = await readFile(resolve(root, 'index.html'), 'utf8');
const intro = landing.match(/<div class="hero">[\s\S]*?<\/p>/)[0];
const copy = intro.replace(/<[^>]*>/g, '').replaceAll('&#8209;', '-').replace(/\s+/g, ' ').trim();
assert.equal(copy, CONTENT.chapters.mission.heading + ' ' + CONTENT.chapters.mission.sub);
assert.match(intro, /<em>thrive\.<\/em>/);
assert.match(html, /<em class="mycelial-heading-accent">thrive\.<\/em><\/h1>/);
assert.match(html, /^<!DOCTYPE html>\n<html lang="en" class="no-js">/);
assert.match(html, /html\.no-js \{ scroll-behavior: auto; \}/);
assert.match(html, /document\.documentElement\.classList\.remove\('no-js'\)/);
assert.match(html, /<a class="skip" href="#main">Skip to content<\/a>/);
assert.match(html, /<main id="main">/);
assert.equal((html.match(/<section class="chapter"/g) ?? []).length, 6);

const chapterSections = [...html.matchAll(/<section\b[^>]*\bclass="[^"]*\bchapter\b[^"]*"[^>]*>/gi)];
assert.deepEqual(
  chapterSections.map(([section]) => /\bdata-chapter="([^"]+)"/i.exec(section)?.[1]),
  chapterIds,
);
assert.deepEqual(
  chapterSections.map(([section]) => /\bid="([^"]+)"/i.exec(section)?.[1]),
  chapterIds.map((id) => `/${id}`),
);
assert.deepEqual(
  [...html.matchAll(/\bid="\/([^"]+)"/g)].map((match) => match[1]),
  chapterIds,
  'native chapter targets must be unique and exhaustive',
);
for (const [section] of chapterSections) {
  assert.match(section, /\btabindex="-1"/i, 'native route target must remain focusable');
}

const linkedChapterIds = new Set([...html.matchAll(/\bhref="#\/([^/"#]+)"/g)].map((match) => match[1]));
assert.deepEqual(linkedChapterIds, new Set(chapterIds));
assert.match(html, new RegExp(`var CHAPTERS = ${JSON.stringify(chapterIds).replaceAll('[', '\\[').replaceAll(']', '\\]')}`));
assert.match(html, /if \(CHAPTERS\.indexOf\(chapter\) < 0\) return \{ chapter: null, node: null, unknown: true \};/);
assert.match(html, /history\.replaceState\(null, '', '#\/mission'\)/);
assert.doesNotMatch(html, /\bid="\/unknown"/);

// 145 -> 139: the menu's Who/What/Why primer (six bindings) removed 2026-10-04
// 139 -> 145: Equip's two nodes gained a body (two paragraphs) and a link label
// each when they became the Astrid agent and app, 2026-10-26
// The two menu statements now share their copy with the interactive rail.
assert.equal((html.match(/<[a-z][^>]*\bdata-src="/gi) ?? []).length, 147);
assert.equal((html.match(/<[a-z][^>]*\bdata-sym="/gi) ?? []).length, 11);
assert.match(html, /data-src="chapters\.final\.nav">Purpose<\/span>/);
assert.doesNotMatch(html, /class="menu-no"/);
assert.deepEqual([...html.matchAll(/class="menu-name">By <em>([^<]+)<\/em>:<\/span>/g)].map(m => m[1]),
  ['Inspiring', 'Equipping', 'Connecting']);
assert.match(html, /data-src="chapters\.mission\.menuHeading">We<span class="menu-extra">’re working to<\/span> help the open source AI art ecosystem thrive\.<\/span>/);
assert.match(html, /data-src="chapters\.final\.menuHeading">The open source ecosystem can accelerate a second Renaissance\.<\/span>/);
assert.doesNotMatch(html, /We’re creating a platform that help the community and agents accomplish together/);
/* 2026-10-26: Equipping's two rows stopped being concealed teasers when the
   initiatives became the Astrid agent and Astrid app. They are ordinary links
   now (no `menu-teaser` class, no blur); what stays pinned is that the word
   Soon is not on them and that 2RP alone keeps its badge.
   2026-12-21: the first initiative became Otto (banodoco/otto) and the second
   is the Astrid app at astrid.haus, so the pinned row order — one outbound
   link per initiative, read top to bottom — is Otto then Astrid, and each
   href is derived from content/content.js by tools/build-static-content.mjs. */
assert.equal((html.match(/menu-teaser/g) ?? []).length, 0,
  'no concealed teaser rows remain; Equipping rows are ordinary links');
/* Anchored on the menu ANCHOR, not on `data-menu-section="equip"` alone —
   that attribute selector also appears in this file's own <style> block, and
   matching there would hand the following `menu-sub` (Inspire's) to the
   assertions below. */
const equipMenu = html.match(/<a class="menu-item" href="#\/equip"[\s\S]*?<ul class="menu-sub">([\s\S]*?)<\/ul>/)?.[1];
assert.ok(equipMenu, 'the static Equipping menu exists');
assert.doesNotMatch(equipMenu, /Soon/i, 'no Equipping row says Soon in any form');
assert.match(equipMenu, /href="https:\/\/github\.com\/banodoco\/otto"[\s\S]*nodes\.agent\.label">Otto[\s\S]*href="https:\/\/astrid\.haus"[\s\S]*nodes\.app\.label">Astrid</,
  'Equipping lists Otto then Astrid as outbound links, hrefs taken from content');
assert.doesNotMatch(html, /banodoco\/astrid-agent/,
  'the retired Astrid agent repository is gone from every static href');
assert.equal((html.match(/<span class="menu-badge"[^>]*>Soon<\/span>/g) ?? []).length, 1,
  '2RP alone keeps its Soon badge after Manifesto ships');
assert.match(html, /href="#manifesto"[\s\S]*>Manifesto<\/span><span class="menu-is">Action at a pivotal moment<\/span>/);
assert.match(html, /id="manifesto"[\s\S]*data-src="manifesto\.title">Mycelial Manifesto<\/h2>[\s\S]*data-src="manifesto\.body"/);
assert.match(html, />Ownership<\/span><span class="menu-is">Equity rewards collaboration<\/span>/);
assert.match(html, /href="https:\/\/arcagidan\.com\/"[\s\S]*?<span class="menu-ia" aria-hidden="true">↗<\/span>/);
assert.match(html, /href="#\/owned"[\s\S]*?<span class="menu-ia" aria-hidden="true">→<\/span>/);
const inspireMenu = html.match(/data-menu-section="inspire"[\s\S]*?<ul class="menu-sub">([\s\S]*?)<\/ul>/)?.[1];
assert.ok(inspireMenu, 'the static Inspire menu exists');
assert.ok(
  inspireMenu.indexOf('nodes.arca.label') < inspireMenu.indexOf('nodes.tworp.label')
    && inspireMenu.indexOf('nodes.tworp.label') < inspireMenu.indexOf('nodes.artcompute.label'),
  'the static Inspire menu reads Arca Gidan, 2RP, ArtCompute',
);
assert.doesNotMatch(html, />Epilogue<\//);
assert.doesNotMatch(html, />Outro<\//);
assert.deepEqual(
  CONTENT.chapters.final.actions.map(({ label, sub, glyph, weight }) => ({ label, sub, glyph, weight })),
  [],
  'Purpose content no longer duplicates the navigator subtree Ownership control',
);
assert.doesNotMatch(html, /data-action="final-ownership"/,
  'the retired Purpose Ownership CTA is absent from static output');
const uncommented = html.replace(/<!--[\s\S]*?-->/g, '');
assert.doesNotMatch(uncommented, /<canvas\b/i);
assert.match(html, /<button class="node-t"[^>]+aria-expanded="true"[^>]+aria-controls=/);
assert.match(html, /<ul class="contributors" aria-labelledby="h-contributors">/);
assert.match(html, /<script type="module">[\s\S]*import \{ CONTENT \}/);
assert.match(html, /document\.documentElement\.classList\.add\('static-js'\)/);
assert.match(html, /\.chapter\.is-current \{ display: flex; \}/);
assert.match(html, /Use the navigation buttons to move between sections\./);
assert.match(html, /addEventListener\('wheel',[\s\S]*passive: false/);
assert.doesNotMatch(uncommented, /scrollIntoView\s*\(/);
assert.doesNotMatch(uncommented, /\bIntersectionObserver\b/);
assert.doesNotMatch(uncommented, /addEventListener\(['"]scroll['"]/);
console.log('static content semantics OK (real HTML, native routes, bindings, links, symbols, accessibility landmarks)');
