#!/usr/bin/env node
import { chromium } from 'playwright-core';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { RUBRIC_LEGS, evaluateLeg, evaluateParity, formatReport, buildHtmlGallery } from './transition-rubric-oracle.mjs';
import { captureLeg } from './transition-sampler.mjs';
import { measureLeg } from './transition-measures.mjs';
import { makeMedia } from './transition-media.mjs';

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sizes = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };
const usage = `node tools/record-transitions.mjs [--url http://127.0.0.1:8141]
  [--set connect|adjacent|minimum|all | --routes 'purpose>connect,intro:equip']
  [--viewports desktop,mobile] [--out /tmp/mycelial-transitions] [--hud | --no-hud] [--slowmo]
  Defaults to the minimum set with HUD. Quote routes containing >.
  For visual review fill in a copy of review-template.json, then run
  node tools/record-transitions.mjs --out DIR --review FILE (no browser).`;

function route(raw) {
  const aliases = { intro: 'mission', purpose: 'final', ownership: 'owned' };
  const names = Object.keys(aliases).concat([...new Set(RUBRIC_LEGS.all.map(l => l.split('>')[0]))]);
  for (const a of names) for (const b of names) {
    if (['>', '>>', ':', 'to', '-to-', '>to', '>to>'].some(sep => a + sep + b === raw)) {
      const leg = (aliases[a] ?? a) + '>' + (aliases[b] ?? b);
      if (RUBRIC_LEGS.all.includes(leg)) return leg;
    }
  }
  throw new Error('Invalid route ' + raw);
}

export function options(args) {
  const str = { type: 'string' }, flag = { type: 'boolean' };
  const { values: v } = parseArgs({ args, options: {
    url: str, set: str, routes: str, viewports: str, out: str, review: str,
    hud: flag, 'no-hud': flag, slowmo: flag, help: flag,
  } });
  if (v.set != null && v.routes != null) throw new Error('Choose --set or --routes');
  if (v.hud && v['no-hud']) throw new Error('Choose --hud or --no-hud');
  const list = s => s.toLowerCase().replaceAll(/\s/g, '').split(',');
  const legs = v.routes != null ? list(v.routes).map(route) : RUBRIC_LEGS[v.set ?? 'minimum'];
  const screens = list(v.viewports ?? 'desktop,mobile');
  if (!Array.isArray(legs) || screens.some(name => !Object.hasOwn(sizes, name))) throw new Error(usage);
  return { legs: [...new Set(legs)], screens: [...new Set(screens)], help: v.help,
    hud: !v['no-hud'], slowmo: v.slowmo, review: v.review,
    out: resolve(v.out ?? '/tmp/mycelial-transitions'), url: v.url ?? 'http://127.0.0.1:8141' };
}

const json = data => JSON.stringify(data, null, 2) + '\n';
const readJSON = async path => JSON.parse(await readFile(path, 'utf8'));

async function record(browser, config, leg, screen) {
  const { out, url, slowmo, hud } = config;
  const mobile = screen === 'mobile', size = sizes[screen];
  const viewport = size.width + 'x' + size.height;
  const base = leg.replace('>', '-to-') + '-' + viewport;
  const files = { json: base + '.json' };
  let telemetry = { leg, viewport, evidence_errors: [] };
  const dir = await mkdtemp(join(out, '.record-'));
  try {
    const context = await browser.newContext({
      viewport: size, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1,
      reducedMotion: 'no-preference', recordVideo: { dir, size },
    });
    let trace, video, firstFrame;
    const frames = [];
    let sampling = false;
    try {
      const page = await context.newPage();
      video = page.video();
      await page.screencast.start({ size, onFrame({ timestamp, data }) {
        firstFrame ??= timestamp;
        if (sampling) frames.push({ timestamp, data });
      } });
      trace = await captureLeg(page, url, leg, () => { sampling = true; });
      await page.screencast.stop();
    } finally { await context.close(); }
    files.trace = base + '.frames.json.gz';
    await writeFile(join(out, files.trace), gzipSync(JSON.stringify(trace), { level: 1 }));
    telemetry = measureLeg(trace, leg, viewport);
    const media = { video: base + '.mp4', sheet: base + '-sheet.png' };
    if (slowmo) media.slowmo = base + '-0.25x.mp4';
    const result = await makeMedia({ frames, trace, leg, viewport, out, files: media, hud,
      webm: await video.path(), firstFrame });
    Object.assign(files, media);
    telemetry.stats.video = result.video;
    telemetry.evidence_errors.push(...result.errors);
  } catch (e) {
    console.error(leg, viewport, e.message);
    telemetry.evidence_errors.push('Capture failed. ' + e.message);
    process.exitCode = 1;
  } finally { await rm(dir, { recursive: true, force: true }); }
  return { ...telemetry, files };
}

function reviewTemplate({ leg }) {
  const [, to] = leg.split('>');
  const fields = { full_speed: null, framing_clear: null, observation: '' };
  if (['inspire','equip','connect'].includes(to))
    Object.assign(fields, { readable: null, markers_attached: null, no_clipping: null, no_flicker: null });
  const cue = { inspire: 'spore_flash', equip: 'under_cap', connect: 'web_onset',
    manifesto: 'accents_followed', mission: 'nav_docked' }[to];
  if (cue) fields[cue] = null;
  return fields;
}

function comparison(row) {
  const first = row.items?.filter(i => Number.isFinite(i.element_onset))
    .sort((a, b) => a.element_onset - b.element_onset)[0];
  return { leg: row.leg, viewport: row.viewport, duration: row.duration, headline: row.headline?.onset,
    element: first?.element_onset, label: first?.label_onset, delta: first?.delta, verdict: row.verdict };
}

export async function publish(out, results, reviewing = false) {
  const comparisons = {};
  const parity = {};
  for (const leg of new Set(results.map(r => r.leg))) {
    const pair = results.filter(r => r.leg === leg);
    const at = v => pair.find(r => r.viewport === v);
    const score = parity[leg] = evaluateParity(at('1440x900'), at('390x844'));
    for (const row of pair) {
      const single = evaluateLeg(row);
      Object.assign(row, single, { parity: score });
      row.holds = [...new Set([...single.holds, ...score.holds])];
      row.watches = [...new Set([...single.watches, ...score.watches])];
      if (row.holds.length) row.verdict = 'HOLD';
      (comparisons[leg.split('>')[1]] ??= []).push(comparison(row));
      await writeFile(join(out, row.files.json), json(row));
    }
  }
  const time = x => Number.isFinite(x) ? x.toFixed(2) : '—';
  const md = ['# Transition review', '',
    'Times in seconds relative to settle. Δ is element minus label. Open index.html for video and contact sheets.',
    'Unreviewed footage remains on HOLD. Copy review-template.json, complete the visual checks and re-run with --review FILE.',
    'Use true for a confirmed check and false for a failure. For spore_flash, true means a flash was seen. Record the moment in observation.', ''];
  for (const [to, rows] of Object.entries(comparisons)) {
    md.push('## To ' + to, '', '| From | Viewport | Flight | Headline | First element | Label | Δ | Verdict |',
      '|---|---|---:|---:|---:|---:|---:|---|');
    for (const r of rows) md.push('| ' + [r.leg.split('>')[0], r.viewport,
      ...[r.duration, r.headline, r.element, r.label, r.delta].map(time), r.verdict].join(' | ') + ' |');
    md.push('');
  }
  md.push('## Findings', '', '```text', formatReport(results), '```', '');
  const save = (name, body) => writeFile(join(out, name), body);
  if (!reviewing) await save('review-template.json', json(Object.fromEntries(results.map(r => [r.files.json, reviewTemplate(r)]))));
  await save('summary.json', json({ results, parity, comparisons }));
  await save('summary.md', md.join('\n'));
  await save('index.html', buildHtmlGallery(results, out));
}

async function main(config) {
  if (config.help) return console.log(usage);
  const { out, review } = config;
  if (review) {
    const { results } = await readJSON(join(out, 'summary.json'));
    const observations = await readJSON(review);
    for (const row of results) {
      if (observations[row.files.json]) row.review = observations[row.files.json];
    }
    await publish(out, results, true);
    return;
  }
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: chrome, headless: true,
    args: ['--use-angle=metal', '--enable-gpu', '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const results = [];
  try {
    for (const leg of config.legs) {
      for (const screen of config.screens) {
        console.log('Recording', leg, screen);
        const row = await record(browser, config, leg, screen);
        results.push(row);
        await writeFile(join(out, row.files.json), json({ ...row, ...evaluateLeg(row) }));
      }
    }
  } finally { await browser.close(); }
  await publish(out, results);
  console.log(`${results.length} recordings · ${results.filter(r => r.verdict === 'HOLD').length} HOLD · ${join(out, 'index.html')}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main(options(process.argv.slice(2)));
