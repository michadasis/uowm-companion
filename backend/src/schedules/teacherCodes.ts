import type { Block } from '../content/blocks.js';

import type { ClassSession, Exam } from './types.js';

const fold = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// The heading of a key to abbreviations: "ΕΠΕΞΗΓΗΣΕΙΣ ΣΥΝΤΜΗΣΕΩΝ".
const keyHeading = /συντμησ|συντομογραφ|επεξηγησεισ? κωδικ/u;

const code = /^[Α-ΩΪΫ]{2,5}$/u;

/**
 * The teachers' short codes a schedule explains in a key of its own
 * (Mineral Resources'): "ΑΡΑ ΑΡΑΒΑΝΗ ΦΩΤΕΙΝΗ ΑΣΒ ΑΣΒΕΣΤΑ ΑΡΓΥΡΩ …". Each code
 * is followed by the surname it is the start of, then the first names, up to
 * the next code.
 */
export function teacherKey(blocks: Block[]): Map<string, string> {
  const key = new Map<string, string>();
  for (const block of blocks) {
    if (block.type !== 'paragraph') continue;
    const text = block.content.map((run) => run.text).join('');
    const heading = keyHeading.exec(fold(text).replace(/ς/gu, 'σ'));
    if (!heading) continue;
    const words = text.slice(heading.index).split(/\s+/u).filter(Boolean);
    const starts = words.flatMap((word, index) => {
      const next = words[index + 1];
      return code.test(word) && next && next.length > word.length && next.startsWith(word)
        ? [index]
        : [];
    });
    starts.forEach((start, at) => {
      const name = words.slice(start + 1, starts[at + 1] ?? words.length).join(' ');
      if (name) key.set(words[start]!, name);
    });
  }
  return key;
}

/**
 * Classes & exams with their teachers' codes written out by the schedule's
 * key: "ΚΑΠ, ΠΑΓ" -> "ΚΑΠΑΓΕΡΙΔΗΣ ΙΩΑΝΝΗΣ, ΠΑΓΟΥΝΗ ΧΡΥΣΟΥΛΑ". A code the key
 * doesn't give stays as written.
 */
export function withTeacherNames(
  classes: ClassSession[],
  exams: Exam[],
  blocks: Block[],
): { classes: ClassSession[]; exams: Exam[] } {
  const key = teacherKey(blocks);
  if (key.size === 0) return { classes, exams };
  const spell = (teachers: string): string =>
    teachers
      .split(/(\s*[,/&]\s*)/u)
      .map((part) => key.get(part.trim()) ?? part)
      .join('');
  return {
    classes: classes.map((item) =>
      item.teacher === undefined ? item : { ...item, teacher: spell(item.teacher) },
    ),
    exams: exams.map((item) =>
      item.examiners ? { ...item, examiners: item.examiners.map(spell) } : item,
    ),
  };
}
