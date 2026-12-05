import { keyOf } from './fold.js';
import { type Entry, type Lexicon, lookUp, spell } from './lexicon.js';
import { knownNames } from './names.js';

// Teachers' names as their departments' sites spell them: surer than any rule.
const siteNames = new Map(knownNames.map((name) => [keyOf(name), name]));

/**
 * What a piece of text is, which decides how it is cased: a course title
 * ("Εισαγωγή στη Στατιστική"), a person ("Παπαδημητρίου") or a place
 * ("Αίθουσα Β9").
 */
export type Field = 'title' | 'name' | 'place';

/** Recases text written in capitals; anything else comes back as it was. */
export type Recase = (text: string, field: Field) => string;

// Latin letters typed in place of the Greek ones they look like: "ΔΙΔAKΤΙΚΗΣ".
const lookalikes: Record<string, string> = {
  A: 'Α',
  B: 'Β',
  E: 'Ε',
  H: 'Η',
  I: 'Ι',
  K: 'Κ',
  M: 'Μ',
  N: 'Ν',
  O: 'Ο',
  P: 'Ρ',
  T: 'Τ',
  X: 'Χ',
  Y: 'Υ',
  Z: 'Ζ',
};

// Words a title keeps lowercase after its first word, as the departments that
// write in lowercase do: "Θεωρία και Μεθοδολογία Σχεδίασης".
const smallWords = new Set(
  (
    'ο η το οι τα του της των τον την τη τους τις στο στη στην στον στα στους στις ' +
    'σε με και κι για από ως προς κατά μετά δια διά περί υπό ή εκ εξ αλλά ανά έως ' +
    'μέσω χωρίς ένα ένας μια μία ενός μιας'
  ).split(' '),
);
const smallLatin = new Set('a an and as at by for in of on or the to with'.split(' '));

// Endings whose accent is the same whatever the word, for words the
// dictionary doesn't have: "ΣΥΜΠΕΡΙΦΟΡΙΚΕΣ", "ΒΙΟΣΤΑΤΙΣΤΙΚΗ", "ΚΑΣΑΠΙΔΟΥ".
const endings = (pairs: string): [string, string][] =>
  pairs.split(' ').map((pair) => {
    const [plain, accented] = pair.split(':');
    return [plain!, accented!];
  });
const wordEndings = endings(
  'οτητασ:ότητας οτητεσ:ότητες οτητων:οτήτων οτητα:ότητα ' +
    'ικουσ:ικούς ικοσ:ικός ικου:ικού ικον:ικόν ικοι:ικοί ικων:ικών ικο:ικό ' +
    'ικησ:ικής ικεσ:ικές ικη:ική ικα:ικά ' +
    'λογιασ:λογίας λογιεσ:λογίες λογιων:λογιών λογια:λογία ' +
    'γραφιασ:γραφίας γραφια:γραφία τροφιασ:τροφίας τροφια:τροφία ' +
    'φοριασ:φορίας φορια:φορία νομιασ:νομίας νομια:νομία ' +
    'θεραπειασ:θεραπείας θεραπεια:θεραπεία ' +
    'ισμουσ:ισμούς ισμοσ:ισμός ισμου:ισμού ισμοι:ισμοί ισμων:ισμών ισμο:ισμό',
);
const nameEndings = endings(
  'οπουλοσ:όπουλος οπουλου:οπούλου οπουλο:όπουλο ' +
    'ιαδησ:ιάδης ιαδου:ιάδου ιαδη:ιάδη ιδησ:ίδης ιδου:ίδου ιδη:ίδη ' +
    'ακησ:άκης ακου:άκου ακοσ:άκος ακη:άκη ογλου:όγλου ' +
    'ουδησ:ούδης ουδη:ούδη ιωτησ:ιώτης ιωτη:ιώτη ιου:ίου',
);

// A compound's accent is its last part's: "ΕΡΓΟΘΕΡΑΠΕΙΑ" as "θεραπεία".
const minimumPart = 5;

const greek = /[Α-ΩΆ-ΏΪΫα-ωά-ώϊϋΐΰ]/u;
const roman = /^(Ι{1,3}|Ι?V|VΙ{0,3}|Ι?Χ)$/u;

interface Token {
  text: string;
  isWord: boolean;
}

function tokens(text: string): Token[] {
  return text
    .split(/([\p{L}\p{M}\p{N}_]+)/u)
    .filter((part) => part !== '')
    .map((part) => ({ text: part, isWord: /^[\p{L}\p{M}\p{N}_]+$/u.test(part) }));
}

const isCapitals = (word: string): boolean => /\p{Lu}/u.test(word) && !/\p{Ll}/u.test(word);

/** A Greek word in capitals, with any Latin lookalikes made Greek; or null. */
function greekCapitals(word: string): string | null {
  if (!isCapitals(word) || !greek.test(word) || /[\p{N}_]/u.test(word)) return null;
  const mapped = word.replace(/[A-Z]/g, (letter) => lookalikes[letter] ?? letter);
  return /[A-Z]/.test(mapped) ? null : mapped;
}

const finalSigma = (word: string): string => word.replace(/σ$/u, 'ς');
const capitalise = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** Every key a word in capitals may be looked up under: itself & its last parts. */
function keysOf(word: string): string[] {
  const key = keyOf(word);
  const keys = [key];
  for (let start = 2; key.length - start >= minimumPart; start++) keys.push(key.slice(start));
  return keys;
}

/** How a word in capitals is spelt, or undefined when that can't be told. */
function spelling(word: string, lexicon: Lexicon, asName: boolean): string | undefined {
  const key = keyOf(word);
  return asName ? nameSpelling(key, lexicon) : wordSpelling(key, lexicon);
}

const byEnding = (key: string, pairs: [string, string][]): string | undefined => {
  for (const [plain, accented] of pairs) {
    if (key.length > plain.length + 1 && key.endsWith(plain))
      return finalSigma(key.slice(0, -plain.length) + accented);
  }
  return undefined;
};

function wordSpelling(key: string, lexicon: Lexicon): string | undefined {
  const entry: Entry | undefined = lexicon.get(key);
  if (entry && (entry.words.length || entry.names.length)) return spell(entry, false);
  if (entry?.acronym) return undefined;
  const ending = byEnding(key, wordEndings);
  if (ending) return ending;
  for (let start = 2; key.length - start >= minimumPart; start++) {
    const part = lexicon.get(key.slice(start));
    const found = part && spell(part, false);
    if (found) return key.slice(0, start) + found.toLowerCase();
  }
  return undefined;
}

// Surnames that start with one of these keep the accent of the name after it:
// "ΚΑΡΑΓΙΑΝΝΗΣ" as "Γιάννης".
const namePrefixes = ['παπα', 'καρα', 'χατζη'];

/**
 * A surname's or first name's spelling, only where it can be told for sure:
 * an ending that always takes the same accent ("-ΟΠΟΥΛΟΥ", "-ΙΔΗΣ"), a name
 * the dictionary has, or one of those after Παπα-, Καρα- or Χατζη-; first of
 * all, the spelling the teacher's department's site gives it. Three letters
 * or fewer are taken for initials, "ΤΑΒ".
 */
function nameSpelling(key: string, lexicon: Lexicon): string | undefined {
  if (key.length <= 3) return undefined;
  const onSite = siteNames.get(key);
  if (onSite) return onSite;
  const ending = byEnding(key, nameEndings);
  if (ending) return ending;
  const entry = lexicon.get(key);
  const found = entry && spell(entry, true);
  if (found) return found;
  const prefix = namePrefixes.find((start) => key.startsWith(start));
  const part = prefix && lexicon.get(key.slice(prefix.length));
  const rest = part && spell(part, true);
  return rest ? prefix + rest.toLowerCase() : undefined;
}

/**
 * Prepares to recase these texts: looks up, once, the words they hold in
 * capitals. "ΓΕΝΙΚΑ ΜΑΘΗΜΑΤΙΚΑ" becomes "Γενικά Μαθηματικά", with the accents
 * the dictionary gives. Acronyms, codes & roman numerals stay as written; a
 * name with a part that can't be told stays in capitals whole.
 */
export async function prepareRecase(texts: Iterable<string>): Promise<Recase> {
  const keys = new Set<string>();
  for (const text of texts) {
    for (const token of tokens(text)) {
      const word = token.isWord ? greekCapitals(token.text) : null;
      if (word && word.length > 1) for (const key of keysOf(word)) keys.add(key);
    }
  }
  const lexicon = keys.size ? await lookUp(keys) : new Map<string, Entry>();
  return (text, field) => recase(text, field, lexicon);
}

/**
 * Whether a word is one of a run of initials joined by full stops, as in
 * "ΔΙ.ΜΕ.Π.Α." or "Σ.Α.Β.": such a run stays as written.
 */
function inInitials(parts: Token[], index: number): boolean {
  let first = index;
  while (parts[first - 1]?.text === '.' && parts[first - 2]?.isWord) first -= 2;
  let last = index;
  while (parts[last + 1]?.text === '.' && parts[last + 2]?.isWord) last += 2;
  if (first === last) return false;
  for (let at = first; at <= last; at += 2) if (parts[at]!.text.length > 2) return false;
  return true;
}

/** Keeps a diaeresis the capitals wrote, "ΓΟΝΕΪΚΟΤΗΤΑ", where the spelling has none. */
function withDiaeresis(word: string, spelt: string): string {
  if (!/[ΪΫ]/u.test(word) || word.length !== spelt.length) return spelt;
  return [...spelt]
    .map((letter, index, letters) => {
      // After an accented vowel the two are read apart anyway: Ντέιβιντ.
      if (/[άέήίόύώ]/u.test(letters[index - 1] ?? '')) return letter;
      if (word[index] === 'Ϊ' && letter === 'ι') return 'ϊ';
      if (word[index] === 'Ϊ' && letter === 'ί') return 'ΐ';
      if (word[index] === 'Ϋ' && letter === 'υ') return 'ϋ';
      return letter;
    })
    .join('');
}

function recase(text: string, field: Field, lexicon: Lexicon): string {
  if (!/\p{Lu}/u.test(text)) return text;
  const asName = field === 'name';
  const allCapitals = !/\p{Ll}/u.test(text);
  if (asName && !allCapitals) return text;
  const parts = tokens(text);

  // Each word's new spelling, before casing; null keeps it as written.
  const spelt = parts.map((token, index): string | null => {
    if (!token.isWord) return null;
    const word = greekCapitals(token.text);
    if (!word || word.length < 2 || roman.test(word) || inInitials(parts, index)) return null;
    const after = parts[index + 1]?.text ?? '';
    // The first part of a compound, "ΑΓΡΟ-ΜΕΤΕΩΡΟΛΟΓΙΑ", has no accent of its own;
    // a name's does, "ΜΑΡΙΟ-ΜΠΡΟΥΝΟ".
    if (!asName && after === '-' && parts[index + 2]?.isWord && /ο$/u.test(keyOf(word)))
      return keyOf(word);
    const found = spelling(word, lexicon, asName);
    // Two letters are an abbreviation, "(ΑΠ)", unless a joining word: "ΜΕ".
    if (found && word.length === 2 && !smallWords.has(found)) return null;
    if (found) return withDiaeresis(word, found);
    // An abbreviation, "ΒΑΣ." or "ΤΡ.": its first letter stays a capital.
    if (allCapitals && after.startsWith('.')) return word.toLowerCase().replace(/ς$/u, 'σ');
    return null;
  });

  if (asName) {
    const unknown = parts.some(
      (token, index) =>
        spelt[index] === null && greekCapitals(token.text) !== null && token.text.length > 2,
    );
    if (unknown) return text;
  }

  // In a title that is only partly in capitals ("Αγγλικά Ι ΑΓΩΓΗ ΥΓΕΙΑΣ"),
  // longer words are respelt, & the small words between them.
  const respelt = spelt.map((word, index) => {
    if (word === null || allCapitals) return word !== null;
    if (parts[index]!.text.length >= 4) return true;
    const neighbour = (step: number): boolean => {
      for (let at = index + step; at >= 0 && at < parts.length; at += step)
        if (parts[at]!.isWord) return spelt[at] !== null && parts[at]!.text.length >= 4;
      return false;
    };
    return smallWords.has(word) && (neighbour(-1) || neighbour(1));
  });

  // Text of codes & short words only, "9 / ΑΓΡΟ" or "ΕΧ (ΝΕΟ)", is more likely
  // shorthand than words, & stays as written.
  const latinWords = parts.filter((token) => token.isWord && /^[A-Z]{4,}$/.test(token.text));
  const recaseLatin = allCapitals && !asName && latinWords.length >= 2;
  if (!recaseLatin && !parts.some((token, index) => respelt[index] && token.text.length >= 5))
    return text;

  let first = true;
  return parts
    .map((token, index) => {
      if (!token.isWord) {
        if (/[(:\-–—/[]/u.test(token.text)) first = true;
        return token.text;
      }
      const opensPart = first;
      first = false;
      if (recaseLatin && /^[A-Z]+$/.test(token.text) && token.text.length > 1) {
        const lower = token.text.toLowerCase();
        if (token.text.length < 4 && !smallLatin.has(lower)) return token.text;
        return smallLatin.has(lower) && !opensPart ? lower : capitalise(lower);
      }
      const word = spelt[index];
      if (word == null || !respelt[index]) return token.text;
      if (!asName && smallWords.has(word) && !opensPart) return word;
      return capitalise(word);
    })
    .join('');
}
