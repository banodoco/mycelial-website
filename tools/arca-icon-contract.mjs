import { createHash } from 'node:crypto';

// U01b and U01c both reconstruct the original icon table. Allow only the
// reviewed Arca drawing and its caption to differ from that table.
const ARCA_SHA256 = 'df9adcab0644e8b6b290083caafb7f02599f3a49158e5ee82acd07f7a9e3395c';

function arcaEntry(source) {
  const entries = source.match(/^(?: {2}\/\/.*\n){1,2} {2}arca: I\(.*\),$/gm);
  if (entries?.length !== 1) throw new Error('Expected exactly one Arca drawing with its comment');
  return entries[0];
}

export function undoArcaRedraw(source, fixture) {
  const current = arcaEntry(source);
  if (createHash('sha256').update(current).digest('hex') !== ARCA_SHA256) {
    throw new Error('Cannot reverse an unrecognised Arca drawing');
  }
  return source.replace(current, () => arcaEntry(fixture));
}
