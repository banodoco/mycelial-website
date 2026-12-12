// Match authored words and phrases, not fixed word offsets, so copy edits keep their accents.
// Each opening word and its matching action share one colour and one note.
// A stanza constraint keeps common words like "a" inside their own phrase.
const PHRASES = [
  { id: 'passage', phrase: 'spores', stanza: 0 },
  { id: 'soil', phrase: 'threads', stanza: 0 },
  { id: 'sun', phrase: 'food', stanza: 0 },
  { id: 'passage', phrase: 'trains a lora', stanza: 1 },
  { id: 'soil', phrase: 'builds a tool', stanza: 2 },
  { id: 'sun', phrase: 'sculpts a planet', stanza: 3 },
  { id: 'synthesis', phrase: 'thick unruly strokes' },
  { id: 'hollow', phrase: 'endless content and ever smarter machines' },
  { id: 'kinship', phrase: 'open models and open tools' },
  { id: 'vitality', phrase: 'bustles with this kind of creative life' },
];
// The authored em dash joins life—with; only 'life' carries the accent.
const normalized = word => word.split('—')[0].toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
const split = word => {
  const ink = word.match(/^[A-Za-z0-9']+/)?.[0] || word;
  return { ink, suffix: word.slice(ink.length) };
};

/** The accents of one stanza: `words` are its words in reading order,
 *  `stanza` its index in CONTENT.manifesto.lines. */
export function manifestoConcepts(words, stanza) {
  const tokens = words.map(normalized);
  const matches = new Map();
  for (const { id, phrase, stanza: only } of PHRASES) {
    if (only !== undefined && only !== stanza) continue;
    const role = only === undefined ? 'phrase' : 'organism';
    const phraseWords = phrase.toLowerCase().split(' ');
    const start = tokens.findIndex((_, i) => phraseWords.every((word, j) => tokens[i + j] === word));
    if (start < 0) continue;
    let characterOffset = 0;
    phraseWords.forEach((_, offset) => {
      const { ink, suffix } = split(words[start + offset]);
      matches.set(start + offset, {
        id, role, offset, ink, suffix,
        start, end: start + phraseWords.length - 1, characterOffset, characterTotal: phrase.length,
      });
      characterOffset += ink.length + 1;
    });
  }
  return matches;
}
