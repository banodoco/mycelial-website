import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const script = 'tools/build-reasons.js';

function check(cwd, expectedError) {
  const file = join(cwd, 'ownership/reasons.js');
  const before = readFileSync(file, 'utf8');
  const result = spawnSync(process.execPath, [script, '--check'], { cwd, encoding: 'utf8' });
  assert.equal(result.status, expectedError ? 1 : 0, result.stderr || result.stdout);
  if (expectedError) assert.match(result.stderr, expectedError);
  assert.equal(readFileSync(file, 'utf8'), before, '--check must leave reasons.js unchanged');
}

check(root);

const dir = mkdtempSync(join(tmpdir(), 'test-build-reasons-'));
try {
  mkdirSync(join(dir, 'tools'));
  mkdirSync(join(dir, 'ownership'));
  copyFileSync(join(root, script), join(dir, script));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  const owner = "Object.freeze({ username: 'alice', granted: 1, total: 1 })";
  const entry = "Object.freeze({ sentence: 'Made art.', evidence: [] })";
  const reasons = `Object.freeze({ alice: ${entry} })`;

  function fixture(value, expectedError, rows = owner) {
    writeFileSync(join(dir, 'ownership/data.js'), `export const OWNERSHIP = [${rows}];`);
    writeFileSync(join(dir, 'ownership/reasons.js'), `export const REASONS = ${value};`);
    check(dir, expectedError);
  }

  fixture(reasons);
  fixture('Object.freeze({})', /missing REASONS entry.*alice/);
  fixture(`Object.freeze({ alice: ${entry}, bob: ${entry} })`, /orphaned REASONS entries: bob/);
  fixture(reasons, /duplicate owner.*alice/, `${owner}, ${owner}`);
  fixture(reasons, /regex parsed 0 owners.*OWNERSHIP has 1/, owner.replace('username: ', 'username:'));
  fixture(`{ alice: ${entry} }`, /REASONS must be a frozen object/);
  fixture(reasons.replace(entry, '{}'), /alice must be a frozen object/);
  fixture(reasons.replace('Made art.', '  '), /alice\.sentence/);
  fixture(reasons.replace('[]', 'null'), /alice\.evidence must be an array/);
  fixture(reasons.replace('[]', '[{ message_id: 123 }]'), /alice\.evidence\[0\]\.message_id/);
  fixture('Object.freeze(', /check failed.*ownership\/reasons\.js/);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log('Ownership reasons checks passed.');
