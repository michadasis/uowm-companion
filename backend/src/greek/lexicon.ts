import { accentCount, keyOf } from './fold.js';
import { preferredSpellings } from './preferred.js';

/** How the dictionary spells the words that share a key. */
export interface Entry {
  /** Common words: "μαθηματικά". */
  words: string[];
  /** Names: "Παπαδημητρίου". */
  names: string[];
  /** Written in capitals in the dictionary too, an acronym like "ΟΤΕ". */
  acronym: boolean;
}

export type Lexicon = ReadonlyMap<string, Entry>;

// The frequencies come from film subtitles, where a verb or a less formal
// form can win; these spellings are the ones schedules mean.
const corrections = ['πηγές', 'κειμένων', 'μαρμάρων', 'στεφάνου', 'αλεξίου'];

const preferred = new Map(
  [...preferredSpellings, ...corrections].map((word) => [keyOf(word), word]),
);

// Kept between requests: the dictionary's text, & every key looked up so far,
// found or not.
let text: Promise<string> | undefined;
const known = new Map<string, Entry | null>();

const loadText = async (): Promise<string> => {
  const { default: dictionary } = await import('dictionary-el');
  return new TextDecoder().decode(dictionary.dic);
};

/**
 * The dictionary's entries for these keys (see keyOf). It holds some 830,000
 * Greek words, every form spelt out, so a word in capitals finds its accents
 * by lookup. It is read on the first call only.
 */
export async function lookUp(keys: Iterable<string>): Promise<Lexicon> {
  const wanted = new Set([...keys].filter((key) => !known.has(key)));
  if (wanted.size) {
    // A key keeps a word's length, so most lines are passed over without
    // working out their key.
    const lengths = new Set([...wanted].map((key) => key.length));
    const found = new Map<string, Entry>();
    try {
      text ??= loadText();
      const all = await text;
      for (let start = 0; start < all.length;) {
        let end = all.indexOf('\n', start);
        if (end === -1) end = all.length;
        let word = all.slice(start, end);
        start = end + 1;
        if (word.endsWith('\r')) word = word.slice(0, -1);
        if (!lengths.has(word.length)) continue;
        const key = keyOf(word);
        if (!wanted.has(key) || accentCount(word) > 1) continue;
        let entry = found.get(key);
        if (!entry) found.set(key, (entry = { words: [], names: [], acronym: false }));
        if (word === word.toLowerCase()) entry.words.push(word);
        else if (word.length > 1 && word === word.toUpperCase()) entry.acronym = true;
        else entry.names.push(word);
      }
    } catch (error) {
      // Without the dictionary nothing is respelt; a later call tries again.
      text = undefined;
      console.error('Greek dictionary unavailable', error);
      return new Map([...known].filter((pair): pair is [string, Entry] => pair[1] !== null));
    }
    for (const key of wanted) known.set(key, found.get(key) ?? null);
  }
  return new Map([...known].filter((pair): pair is [string, Entry] => pair[1] !== null));
}

/**
 * The spelling of a word, the one used most when the dictionary allows
 * several. A person's name is only ever spelt as a name: a common word can
 * share its letters but not its accent ("ΣΤΑΥΡΟΥ", Σταύρου, not σταυρού).
 */
export function spell(entry: Entry, asName: boolean): string | undefined {
  const choices = asName ? entry.names : entry.words.length ? entry.words : entry.names;
  if (!choices.length) return undefined;
  // A name that could be stressed two ways can't be told: Φλωρά the name, or
  // Φλώρα like the word φλώρα.
  const spellings = new Set(
    [...choices, ...(asName ? entry.words : [])].map((word) => word.toLowerCase()),
  );
  if (asName && spellings.size > 1) return undefined;
  const best = preferred.get(keyOf(choices[0]!));
  return choices.find((word) => word.toLowerCase() === best) ?? choices[0];
}
