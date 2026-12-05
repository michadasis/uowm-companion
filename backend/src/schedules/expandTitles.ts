import { curricula } from './curricula.js';
import type { ClassSession, Exam } from './types.js';

// Latin letters typed for the Greek ones they look like, on both sides alike.
const lookalikes: Record<string, string> = {
  a: 'α',
  b: 'β',
  e: 'ε',
  h: 'η',
  i: 'ι',
  k: 'κ',
  m: 'μ',
  n: 'ν',
  o: 'ο',
  p: 'ρ',
  t: 'τ',
  x: 'χ',
  y: 'υ',
  z: 'ζ',
};

const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ς/g, 'σ')
    .replace(/[a-z]/g, (letter) => lookalikes[letter] ?? letter);

// Words a title can drop or keep alike: "Εισαγωγή στα ΣΗΕ".
const smallWords = new Set(
  'και κι του τησ των το τα τη την τον στη στην στο στον στα στισ στουσ σε με για απο η ο οι'.split(
    ' ',
  ),
);
const roman = /^(?:ι{1,3}|ιv|v|vι{1,3})$/u;

/** A title's words, folded: "Γ.Ν.Φ." gives γ ν φ, "Μ/Γ" stays one word. */
function words(title: string): string[] {
  return (
    fold(title)
      .replace(/(^|\s)([α-ω])\/([α-ω])(?=\s|$)/gu, '$1$2¦$3')
      // A number run onto a word is a word of its own: "ΣΗΕ1".
      .replace(/([α-ω])(\d)/gu, '$1 $2')
      .split(/[\s\-–—,&.:()/]+/u)
      .map((word) => word.replace('¦', '/'))
      .filter((word) => word && !smallWords.has(word))
  );
}

/**
 * How a shortened title's words fit a course's: each the start of the next
 * of its words, or an acronym of as many ("ΣΑΕ" for "Συστήματα Αυτομάτου
 * Ελέγχου"), roman numerals alike. Whether all of the course's words were
 * met, & whether any was shortened; null where they don't fit.
 */
function fit(short: string[], course: string[]): { whole: boolean; shortened: boolean } | null {
  let at = 0;
  let shortened = false;
  for (const word of short) {
    const next = course[at];
    if (next === undefined) return null;
    if (roman.test(next) || (word.length > 1 && roman.test(word))) {
      if (word !== next) return null;
      at += 1;
    } else if (next.startsWith(word)) {
      shortened ||= next !== word;
      at += 1;
    } else if (word.length >= 2 && word.length <= 5 && /^[α-ω]+$/u.test(word)) {
      const span = course.slice(at, at + word.length);
      if (span.length !== word.length || span.some((one, i) => one[0] !== word[i])) return null;
      shortened = true;
      at += word.length;
    } else return null;
  }
  return { whole: at === course.length, shortened };
}

/** The one course a shortened title can be, or null. */
function courseFor(title: string, courses: readonly string[]): string | null {
  const short = words(title);
  if (short.length === 0) return null;
  const fits = courses.flatMap((course) => {
    const found = fit(short, words(course));
    return found ? [{ course, ...found }] : [];
  });
  // Written out in full already: nothing to do. Unless the title shows it is
  // short, an acronym or a full stop, where a site also names a page so: "Εισαγωγή
  // στα ΣΗΕ" is "Εισαγωγή στα Συστήματα Ηλεκτρικής Ενέργειας".
  const visiblyShort = /\.|(?:^|\s)[Α-Ω]{2,5}(?=\s|$)/u.test(title) && /\p{Ll}/u.test(title);
  if (fits.some((one) => one.whole && !one.shortened) && !visiblyShort) return null;
  const only = (list: typeof fits): string | null => {
    const distinct = new Map(list.map((one) => [words(one.course).join(' '), one.course]));
    return distinct.size === 1 ? [...distinct.values()][0]! : null;
  };
  const whole = fits.filter((one) => one.whole && one.shortened);
  if (whole.length) return only(whole);
  // A title that names only a course's first words, "ΦΑΡΜΑΚΟΛ" for
  // "Φαρμακολογία στη Μ/Γ", where no other course starts so.
  return only(fits.filter((one) => one.shortened));
}

/** A course's title as a timetable shows it, its small words lowercase. */
function tidy(course: string): string {
  if (!/\p{Ll}/u.test(course)) return course;
  return course
    .split(' ')
    .map((word, index) => (index > 0 && smallWords.has(fold(word)) ? word.toLowerCase() : word))
    .join(' ');
}

// A slash between two letters is one word, "Μ/Γ"; another sets apart two
// names of a course, the old one first ("Β.Ν./ΒΑΣ.ΚΛΙΝ. ΔΕΞΙΟΤΗΤΕΣ").
const pairedLetters = /(^|\s)([Α-ΩA-Z])\/([Α-ΩA-Z])(?=\s|$)/gu;

/**
 * A timetable's shortened title written out from its department's study
 * programme: "ΤΕΚΜ. ΛΗΨ. ΚΛΙΝ. ΑΠΟΦ." -> "ΤΕΚΜΗΡΙΩΜΕΝΗ ΛΗΨΗ ΚΛΙΝΙΚΗΣ
 * ΑΠΟΦΑΣΗΣ", "Ηλ. Κυκλώματα ΙΙ (Θ)" -> "Ηλεκτρικά Κυκλώματα ΙΙ (Θ)". What
 * closes it in brackets, & a group's letter ("Δεξιότητες Α"), stay. A title
 * no single course fits stays as written.
 */
export function expandTitle(title: string, courses: readonly string[]): string {
  const brackets = /(?:\s*\([^()]*\))+\s*$/u.exec(title)?.[0] ?? '';
  let base = title.slice(0, title.length - brackets.length).trim();
  const group = /\s([Α-ΘΚ-ΩA-HJ-Z])$/u.exec(base);
  // After a word or an abbreviation, "ΔΕΞΙΟΤΗΤΕΣ Α", "ΔΕΞ.Π.Φ. Α", not
  // initials spaced apart, "Μ Φ Λ".
  const groupLetter = group && /[\p{L}.]{2,}\s\p{L}$/u.test(base) ? group[0] : '';
  base = base.slice(0, base.length - groupLetter.length).trim();

  const parts = base
    .replace(pairedLetters, '$1$2¦$3')
    .split('/')
    .map((part) => part.replace(/¦/g, '/').trim())
    .filter(Boolean);
  const expanded = parts.map((part) => courseFor(part, courses));
  if (expanded.every((one) => one === null)) return title;
  // An old name, shortened ("Β.Ν.", "Παιδιατρική. Νοσηλ. ΦΡΟΝΤ"), gives way to
  // the new one written out; a name in full words stays beside it.
  const shortened = (part: string): boolean =>
    part.includes('.') || words(part).every((word) => word.length <= 2);
  const kept = parts.flatMap((part, i) =>
    expanded[i] ? [tidy(expanded[i])] : shortened(part) ? [] : [part],
  );
  return `${kept.join(' / ')}${groupLetter}${brackets}`;
}

/** Classes & exams with their shortened titles written out, where the department's programme is known. */
export function withFullTitles(
  classes: ClassSession[],
  exams: Exam[],
  dept: string,
): { classes: ClassSession[]; exams: Exam[] } {
  const courses = curricula[dept];
  if (!courses) return { classes, exams };
  const cache = new Map<string, string>();
  const full = (title: string): string => {
    if (!cache.has(title)) cache.set(title, expandTitle(title, courses));
    return cache.get(title)!;
  };
  return {
    classes: classes.map((item) => ({ ...item, course: full(item.course) })),
    exams: exams.map((item) => ({ ...item, course: full(item.course) })),
  };
}
