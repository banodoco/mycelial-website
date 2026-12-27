import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import vm from 'node:vm';
import { buildRuntimeRelease, collectRuntime, MAX_RETAINED_RELEASES, runtimeBootstrap, verifyRetainedReleases } from './build-runtime-release.mjs';

// esbuild resolves macOS's /var symlink when reporting output paths.
const scratch = mkdtempSync(join(realpathSync(tmpdir()), 'banodoco-runtime-'));
const root = join(scratch, 'site');
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const write = (path, data) => {
  mkdirSync(resolve(root, path, '..'), { recursive: true });
  writeFileSync(join(root, path), data);
};
try {
  write('deploy/public-files.json', '{"compactStyles":["journey/site.css"]}');
  const css = '/*! legal */ /* remove */ .fixture { background-image: url("../sample.png"); }';
  write('journey/site.css', css);
  write('main.js', `
    import './organism/hero-spores.js';
    import {value} from './shared.js';
    import {three} from 'three/addons/test/demo.js';
    window.releaseValue = value;
    window.threeValue = three;
    const portraits = new Worker(new URL('./journey/chapters/owned/portrait-worker.js', import.meta.url), {type: 'module'});
    portraits.onmessage = event => { window.portraitValue = event.data; portraits.terminate(); };
  `);
  write('shared.js', "/*! legal */ /* remove */ export const value = 'A';");
  write('hero-deco.js', '// Optional classic entry fixture.');
  write('organism/hero-spores.js', "window.singletonCount=(window.singletonCount||0)+1; window.loadWorker=()=>import('./hero-spores-worker.js');");
  write('organism/hero-spores-worker.js', "import {value} from '../shared.js'; self.postMessage(value);");
  write('vendor/three/addons/test/demo.js', "export { three } from '../../three.module.js';");
  write('vendor/three/addons/unused.js', '// shipped with the family');
  write('journey/chapters/owned/portrait-worker.js', "import {value} from '../../../shared.js'; self.postMessage(value);");
  write('vendor/three/three.module.js', "export const three='three';");
  write('assets/contributor-portraits/profile-sprite.jpg', 'fixture sprite');
  const geometry = Buffer.from('12345678'.repeat(1024));
  write('static/geom/fixture.bin', geometry);
  write('static/geom/manifest.json', '{"version":1,"chapters":{"fixture":{"file":"fixture.bin"}}}');
  write('assets/brand/mycelial-mark.png', 'logo');
  write('assets/cards/arca/poster.jpg', 'poster');
  write('assets/cards/arca/preview.mp4', 'preview');
  write('assets/cards/arca/script.js', '// script');
  const a = buildRuntimeRelease({ root });
  const bootstrapA = readFileSync(join(root, 'runtime-release.js'), 'utf8');
  assert.equal(buildRuntimeRelease({ root, check: true }).hash, a.hash);
  const output = path => readFileSync(join(root, path), 'utf8');
  const jsA = output(join(a.base, 'shared.js'));
  assert.match(jsA, /legal/);
  assert.doesNotMatch(jsA, /remove/);
  const assetBases = Object.fromEntries(Object.entries(a.assets).map(([key, hash]) => [key, `./runtime/assets/${hash}/`]));
  const assertShared = release => {
    const manifest = JSON.parse(output(join(release.base, 'manifest.json')));
    assert.deepEqual(manifest.assets, a.assets);
    assert.deepEqual(readdirSync(join(root, 'runtime/assets')).sort(), Object.values(a.assets).sort());
    for (const [family, paths] of Object.entries({
      three: ['vendor/three/addons/test/demo.js', 'vendor/three/addons/unused.js', 'vendor/three/three.module.js'],
      geom: ['static/geom/fixture.bin', 'static/geom/manifest.json'],
      portraits: ['assets/contributor-portraits/profile-sprite.jpg'],
    })) {
      const base = assetBases[family];
      const pack = JSON.parse(output(join(base, 'manifest.json')));
      assert.equal(pack.hash, a.assets[family]);
      assert.deepEqual(pack.files.map(file => file.path), paths);
      for (const { path, bytes } of pack.files) {
        assert.equal(existsSync(join(root, release.base, path)), false, path);
        assert.equal(output(join(base, path)), output(path));
        assert.equal(bytes, Buffer.byteLength(output(path)));
      }
    }
    assert.match(output(join(release.base, 'main.js')), /three\/addons\/test\/demo.js/);
  };
  assertShared(a);
  const compactCSS = 'deploy/compact/journey/site.css';
  assert.match(output(compactCSS), /legal/);
  assert.match(output(compactCSS), /\.\.\/sample\.png/);
  assert.doesNotMatch(output(compactCSS), /remove/);
  assert.equal(output('journey/site.css'), css);
  write(compactCSS, 'tampered');
  assert.throws(() => buildRuntimeRelease({ root, check: true }), /stale/);
  buildRuntimeRelease({ root });
  write('journey/site.css', css + 'h1 {color:red}');
  assert.throws(() => buildRuntimeRelease({ root, check: true }), /stale/);
  assert.equal(buildRuntimeRelease({ root }).hash, a.hash);
  assert.equal(output('runtime-release.js'), bootstrapA);
  assert.match(output(compactCSS), /color:red/);
  write('shared.js', output('shared.js') + '// comment-only edit');
  assert.throws(() => buildRuntimeRelease({ root, check: true }), /stale/);
  assert.equal(buildRuntimeRelease({ root }).hash, a.hash);
  assert.equal(buildRuntimeRelease({ root, check: true }).hash, a.hash);
  const maps = [];
  const window = {};
  vm.runInNewContext(bootstrapA, { window, document: {
    createElement: () => ({}), head: { appendChild: map => maps.push(JSON.parse(map.textContent)) },
  } });
  assert.equal(window.__runtimeBase, a.base);
  assert.equal(maps[0].imports['./main.js'], a.base + 'main.js');
  assert.deepEqual({ ...window.__runtimeAssets }, assetBases);
  assert.equal(maps[0].imports.three, assetBases.three + 'vendor/three/three.module.js');
  assert.equal(maps[0].imports['three/addons/'], assetBases.three + 'vendor/three/addons/');
  write('shared.js', "export const value='B';");
  assert.throws(() => buildRuntimeRelease({ root, check: true }), /stale/);
  const b = buildRuntimeRelease({ root });
  assert.notEqual(a.hash, b.hash);
  assert.deepEqual(a.assets, b.assets);
  assertShared(b);
  assert.equal(output(join(a.base, 'shared.js')), jsA);
  assert.match(output(join(b.base, 'shared.js')), /export const value=["']B["']/);
  verifyRetainedReleases(root);
  // ?rt= override: a unique retained prefix selects that snapshot; anything
  // else keeps the live base and says why. Nothing outside runtime/<listed>/.
  const history = JSON.parse(readFileSync(join(root, 'runtime-history.json'), 'utf8'));
  assert.deepEqual(history.releases.map(r => r.hash), [a.hash, b.hash]);
  const bootstrapB = readFileSync(join(root, 'runtime-release.js'), 'utf8');
  const boot = (search, script = bootstrapB) => {
    const win = { location: { search, href: 'http://x/' + search } };
    const imports = [], appended = [];
    vm.runInNewContext(script, { window: win, URL, document: {
      createElement: () => ({ style: {}, setAttribute() {}, appendChild(child) { appended.push(child); } }),
      head: { appendChild: map => imports.push(JSON.parse(map.textContent)) },
      body: { appendChild: badge => appended.push(badge) },
    } });
    return { base: win.__runtimeBase, assets: { ...win.__runtimeAssets }, override: win.__runtimeOverride, imports: imports[0].imports, appended };
  };
  assert.equal(boot('').base, b.base);
  assert.equal(boot('').override, undefined);
  assert.equal(boot('?diag=1').base, b.base);
  const older = boot(`?diag=1&rt=${a.hash.slice(0, 8)}`);
  assert.deepEqual(boot('').assets, assetBases);
  assert.deepEqual(older.assets, assetBases);
  assert.equal(older.base, a.base);
  assert.equal(older.imports['./main.js'], a.base + 'main.js');
  assert.equal(older.override.hash, a.hash);
  assert.ok(older.appended.some(node => node.id === 'runtime-override-badge'));
  // The first eight characters can be all digits, a valid prefix even after uppercasing.
  const uppercase = a.hash.slice(0, Math.max(8, a.hash.search(/[a-f]/) + 1)).toUpperCase();
  for (const bad of ['zz', a.hash.slice(0, 7), uppercase, '../../x', 'https%3A%2F%2Fevil', 'f'.repeat(64)]) {
    const result = boot(`?rt=${bad}`);
    assert.equal(result.base, b.base, bad);
    assert.equal(result.override.problem, 'unknown', bad);
  }
  assert.equal(boot(`?rt=${b.hash}`).override.live, true);
  writeFileSync(join(root, 'runtime-history.json'), JSON.stringify({ version: 1, releases: history.releases.slice(1) }));
  assert.throws(() => buildRuntimeRelease({ root, check: true }), /stale/);
  writeFileSync(join(root, 'runtime-history.json'), JSON.stringify(history));
  const originalMain = output('main.js');
  write('main.js', 'import missing from "./absent.js";');
  assert.throws(() => collectRuntime(root), /ENOENT/);
  write('main.js', 'import("../outside.js");');
  assert.throws(() => collectRuntime(root), /escapes source/);
  write('main.js', 'import(window.moduleName);');
  assert.throws(() => collectRuntime(root), /Nonliteral/);
  write('main.js', originalMain);
  const originalA = readFileSync(join(root, a.base, 'shared.js'));
  write(join(a.base, 'shared.js'), 'tampered');
  assert.throws(() => verifyRetainedReleases(root), /Modified immutable/);
  write(join(a.base, 'shared.js'), originalA);
  const manifestPath = join(a.base, 'manifest.json');
  const originalManifest = output(manifestPath);
  write(manifestPath, originalManifest + ' ');
  assert.throws(() => buildRuntimeRelease({ root, check: true }), /manifest differs/);
  write(manifestPath, originalManifest);
  const tampered = JSON.parse(originalManifest);
  tampered.assets.three = a.assets.geom;
  write(manifestPath, JSON.stringify(tampered));
  assert.throws(() => verifyRetainedReleases(root), /hash mismatch/);
  write(manifestPath, originalManifest);
  const sprite = join(assetBases.portraits, 'assets/contributor-portraits/profile-sprite.jpg');
  write(sprite, 'corrupt sprite');
  assert.throws(() => verifyRetainedReleases(root), /Modified immutable/);
  write(sprite, 'fixture sprite');
  console.log('PASS single-line JS edit: new release, same three pack URLs, no embedded duplicates, tampering detected');
  write(join(a.base, 'extra.js'), '// unlisted');
  assert.throws(() => buildRuntimeRelease({ root, check: true }), /Unexpected runtime file/);
  rmSync(join(root, a.base, 'extra.js'));
  console.log('PASS runtime release: source graph closure, missing/escaping imports, stale check, retained A after B, immutable bytes, entry/Three mapping, ?rt= override (prefix, invalid, unknown) and history');

  // Keep the original A/B fixture intact for the HTTP and browser checks.
  const copy = join(scratch, 'retention');
  cpSync(root, copy, { recursive: true });
  testRetention(copy, a, b, history);

  // An old release with embedded assets can still be selected via ?rt=.
  const legacyPaths = ['main.js', 'vendor/three/three.module.js', 'static/geom/manifest.json',
    'static/geom/fixture.bin', 'assets/contributor-portraits/profile-sprite.jpg'];
  const files = legacyPaths.map(path => ({ path, sha256: createHash('sha256').update(output(path)).digest('hex') }));
  const digest = createHash('sha256');
  for (const { path, sha256 } of files) digest.update(path + '\0' + sha256 + '\n');
  const hash = digest.digest('hex');
  const legacyBase = `./runtime/${hash}/`;
  for (const path of legacyPaths) write(join(legacyBase, path), output(path));
  write(join(legacyBase, 'manifest.json'), JSON.stringify({ version: 1, hash, entries: ['main.js'], files }));
  buildRuntimeRelease({ root });
  verifyRetainedReleases(root);
  const mixed = output('runtime-release.js');
  const legacy = boot('?rt=' + hash, mixed);
  assert.deepEqual(legacy.assets, { three: legacyBase, geom: legacyBase, portraits: legacyBase });
  assert.equal(legacy.imports.three, legacyBase + 'vendor/three/three.module.js');
  assert.deepEqual(boot('', mixed).assets, assetBases);
  console.log('PASS mixed history: legacy release still resolves embedded assets');

  const { spawn, execFileSync } = await import('node:child_process');
  const { createServer } = await import('node:http');
  write('serve.py', readFileSync(join(repo, 'serve.py')));
  write('runtime-source.js', readFileSync(join(repo, 'runtime-source.js')));
  mkdirSync(join(root, 'tools'));
  // Some build sandboxes prohibit even loopback listeners. In that case
  // feed HTTP requests to the same handler over streams, with all assertions
  // below still enabled. Only the transport changes.
  function handlerGet(env) {
    return (path, headers = {}) => {
      const request = [`GET ${new URL(path, 'http://localhost/').pathname} HTTP/1.0`,
        ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`), '', ''].join('\r\n');
      const raw = execFileSync('python3', ['-B', '-c', `
import sys
from serve import NoCacheHandler
class Streams:
    def makefile(self, *args):
        return sys.stdin.buffer
    def sendall(self, data):
        sys.stdout.buffer.write(data)
NoCacheHandler(Streams(), ('127.0.0.1', 0), None)
`], { env, cwd: root, input: request });
      const end = raw.indexOf('\r\n\r\n');
      const [statusLine, ...lines] = raw.subarray(0, end).toString().split('\r\n');
      const status = Number(statusLine.split(' ')[1]);
      const fields = new Headers(lines.map(line => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1)]));
      let body = raw.subarray(end + 4);
      if (fields.get('content-encoding') === 'gzip') body = gunzipSync(body);
      return new Response(status === 304 ? null : body, { status, headers: fields });
    };
  }
  async function serverMap(mode) {
    const env = { ...process.env };
    delete env.RUNTIME_MODE;
    if (mode) env.RUNTIME_MODE = mode;
    const reservation = createServer();
    try {
      await new Promise((resolve, reject) => {
        reservation.once('error', reject);
        reservation.listen(0, '127.0.0.1', resolve);
      });
    } catch (error) {
      if (error.code !== 'EPERM' && error.code !== 'EACCES') throw error;
      console.log('Loopback unavailable, testing serve.py via HTTP streams');
      return checkResponses(handlerGet(env), mode);
    }
    const port = reservation.address().port;
    await new Promise(resolve => reservation.close(resolve));
    env.PORT = String(port);
    const processHandle = spawn('python3', [join(root, 'serve.py')], { env, stdio: 'ignore' });
    try {
      const deadline = Date.now() + 5000;
      const get = (path, headers) => fetch(new URL(path, `http://127.0.0.1:${port}/`), { headers, signal: AbortSignal.timeout(5000) });
      while (true) {
        try {
          await get('runtime-release.js');
          break;
        } catch (error) {
          if (Date.now() >= deadline) throw error;
          await new Promise(resolve => setTimeout(resolve, 30));
        }
      }
      return await checkResponses(get, mode);
    } finally {
      processHandle.kill('SIGTERM');
      await new Promise(resolve => processHandle.once('exit', resolve));
    }
  }
  async function checkResponses(get, mode) {
    const entry = await get('runtime-release.js');
    assert.equal(entry.headers.get('cache-control'), 'no-store, must-revalidate');
    const fresh = 'no-store, must-revalidate';
    const policy = mode === 'release' ? 'public, max-age=31536000, immutable' : fresh;
    for (const path of [b.base + 'main.js', b.base + 'journey/chapters/owned/portrait-worker.js', legacyBase + 'vendor/three/three.module.js',
      assetBases.three + 'vendor/three/three.module.js', assetBases.geom + 'static/geom/manifest.json',
      assetBases.portraits + 'assets/contributor-portraits/profile-sprite.jpg']) {
      const response = await get(path);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), policy, path);
      if (mode === 'release') assert.equal(response.headers.has('pragma'), false);
    }
    const missing = await get(b.base + 'missing.js');
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get('cache-control'), fresh);
    const logo = await get('assets/brand/mycelial-mark.png');
    assert.equal(logo.headers.get('cache-control'), mode === 'release' ? 'no-cache' : fresh);
    const recheck = await get('assets/brand/mycelial-mark.png', { 'If-Modified-Since': logo.headers.get('last-modified') });
    assert.equal(recheck.status, 304);
    const cardPolicy = mode === 'release' ? 'public, max-age=300' : fresh;
    const poster = await get('assets/cards/arca/poster.jpg');
    assert.equal(poster.headers.get('cache-control'), cardPolicy);
    const clip = await get('assets/cards/arca/preview.mp4', { Range: 'bytes=1-4' });
    assert.equal(clip.status, 206);
    assert.equal(clip.headers.get('cache-control'), cardPolicy);
    assert.equal(await clip.text(), 'revi');
    assert.equal((await get('assets/cards/arca/script.js')).headers.get('cache-control'), fresh);
    assert.equal((await get('assets/cards/arca/missing.jpg')).headers.get('cache-control'), fresh);
    const bin = assetBases.geom + 'static/geom/fixture.bin';
    const packed = await get(bin, { 'Accept-Encoding': 'gzip' });
    assert.equal(packed.headers.get('cache-control'), policy);
    assert.equal(packed.headers.get('content-encoding'), 'gzip');
    assert.equal(packed.headers.get('vary'), 'Accept-Encoding');
    assert.ok(Number(packed.headers.get('content-length')) < geometry.length);
    assert.deepEqual(Buffer.from(await packed.arrayBuffer()), geometry);
    const raw = await get(bin, { 'Accept-Encoding': 'gzip;q=0' });
    assert.equal(raw.headers.get('content-encoding'), null);
    assert.deepEqual(Buffer.from(await raw.arrayBuffer()), geometry);
    const part = await get(bin, { Range: 'bytes=3-9', 'Accept-Encoding': 'gzip' });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-encoding'), null);
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), geometry.subarray(3, 10));
    return entry.text();
  }
  const [sourceMap, releaseMap] = await Promise.all([serverMap(), serverMap('release')]);
  assert.equal(sourceMap, readFileSync(join(root, 'runtime-source.js'), 'utf8'));
  assert.deepEqual(boot('', sourceMap).assets, { three: './', geom: './', portraits: './' });
  assert.equal(releaseMap, readFileSync(join(root, 'runtime-release.js'), 'utf8'));
  console.log('PASS server modes: fresh entry maps, immutable release assets, revalidated artwork, lossless geometry gzip and raw ranges');

  if (process.argv.includes('--browser')) {
    const { chromium } = await import('playwright-core');
    const index = readFileSync(join(repo, 'index.html'), 'utf8');
    assert.match(index, /<script type="module" onerror="window\.__runtimeLoadFailed\(\)">import '\.\/main\.js';<\/script>/);
    const fallback = index.match(/<script>\s*\/\/ A failed entry[\s\S]*?<\/script>/)[0];
    const server = createServer((request, response) => {
      try {
        const path = new URL(request.url, 'http://localhost').pathname;
        if (path === '/') {
          response.setHeader('Content-Type', 'text/html');
          response.end(`${fallback}<script src="./runtime-release.js" onerror="window.__runtimeLoadFailed()"></script><script type="module" onerror="window.__runtimeLoadFailed()">import './main.js'; import './organism/hero-spores.js'; window.worker = new Worker(window.__runtimeBase+'organism/hero-spores-worker.js',{type:'module'}); window.worker.onmessage=e=>window.workerValue=e.data;</script><body><a href="./static/">Static journey</a></body>`);
        } else {
          response.setHeader('Content-Type', 'application/javascript');
          // Emulate a browser retaining A's map after deployment switched to B.
          response.end(path === '/runtime-release.js' ? bootstrapA : readFileSync(join(root, path)));
        }
      } catch { response.writeHead(404); response.end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const browser = await chromium.launch({ channel: 'chrome', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, headless: true });
    try {
      const page = await browser.newPage();
      const requests = [];
      page.on('request', request => requests.push(new URL(request.url()).pathname));
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForFunction(() => window.workerValue && window.portraitValue);
      assert.deepEqual(await page.evaluate(() => [window.releaseValue, window.workerValue, window.portraitValue, window.singletonCount, window.threeValue]), ['A', 'A', 'A', 1, 'three']);
      assert.ok(requests.filter(path => path.endsWith('.js') && path !== '/runtime-release.js').every(path => path.startsWith('/runtime/' + a.hash + '/') || path.startsWith(assetBases.three.slice(1))));
      await page.close();
      console.log('PASS browser: cached A map after B deploy keeps main/Three/both workers on A and hero singleton evaluates once');
      for (const failed of ['/runtime-release.js', '/runtime/' + a.hash + '/main.js']) {
        const broken = await browser.newPage();
        await broken.route('**' + failed, route => route.abort('connectionreset'));
        await broken.goto(`http://127.0.0.1:${server.address().port}/`);
        const failure = broken.locator('#runtime-load-failure');
        await failure.waitFor({ timeout: 5000 });
        assert.equal(await failure.locator('a').getAttribute('href'), './static/');
        assert.equal(await failure.locator('button').count(), 1);
        await broken.close();
      }
      console.log('PASS browser: bootstrap and entry module network failures preserve a static exit and explicit Reload');
    } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
  }
  assert.ok(runtimeBootstrap('./').includes('const base = "./";'));
} finally { rmSync(scratch, { recursive: true, force: true }); }

function testRetention(root, a, b, history) {
  const write = (path, data) => writeFileSync(join(root, path), data);
  const output = path => readFileSync(join(root, path), 'utf8');
  // Extend the A/B fixture to eight distinct snapshots, keeping a copy of A for a rollback.
  assert.equal(MAX_RETAINED_RELEASES, 6);
  cpSync(join(root, a.base), join(root, 'saved-A'), { recursive: true });
  const hashes = [a.hash, b.hash];
  for (const value of 'CDEFGH') {
    write('shared.js', `export const value='${value}';`);
    hashes.push(buildRuntimeRelease({ root }).hash);
  }
  function assertWindow(expected, current) {
    assert.deepEqual(readdirSync(join(root, 'runtime')).sort(), ['assets', ...expected].sort());
    const releases = JSON.parse(output('runtime-history.json')).releases;
    assert.deepEqual(releases.map(r => r.hash), expected);
    const bootstrap = output('runtime-release.js');
    for (const hash of hashes) assert.equal(bootstrap.includes(hash), expected.includes(hash), hash);
    assert.equal(buildRuntimeRelease({ root, check: true }).hash, current);
  }
  assertWindow(hashes.slice(2), hashes[7]);
  write('runtime-release.js', output('runtime-release.js') + ' ');
  assert.throws(() => buildRuntimeRelease({ root, check: true }), /stale/);
  cpSync(join(root, 'saved-A'), join(root, a.base), { recursive: true });
  assert.throws(() => buildRuntimeRelease({ root, check: true }), /Too many runtime releases/);
  assert.equal(readdirSync(join(root, 'runtime')).length, 8);
  write('runtime-history.json', JSON.stringify({ ...history, releases: [
    history.releases[0], ...JSON.parse(output('runtime-history.json')).releases,
  ] }));
  write('shared.js', "/*! legal */ /* remove */ export const value = 'A';");
  assert.equal(buildRuntimeRelease({ root }).hash, a.hash);
  assertWindow([a.hash, ...hashes.slice(3)], a.hash);
  // Only the sprite changes. Keep both versions through the last reference,
  // then remove the obsolete pack without touching the two shared families.
  write('assets/contributor-portraits/profile-sprite.jpg', 'new sprite');
  const next = buildRuntimeRelease({ root });
  assert.notEqual(next.hash, a.hash);
  assert.notEqual(next.assets.portraits, a.assets.portraits);
  assert.equal(next.assets.three, a.assets.three);
  assert.equal(next.assets.geom, a.assets.geom);
  const pool = join(root, 'runtime/assets');
  for (const value of 'IJKLM') {
    assert.ok(existsSync(join(pool, a.assets.portraits)));
    write('shared.js', `export const value='${value}';`);
    buildRuntimeRelease({ root });
  }
  assert.deepEqual(readdirSync(pool).sort(), Object.values(next.assets).sort());
  verifyRetainedReleases(root);
  console.log('PASS retention: asset-only edit, references and orphan pruning');
  console.log('PASS retention: eight builds, six retained, stale bootstrap, oversized window and rollback');
}
