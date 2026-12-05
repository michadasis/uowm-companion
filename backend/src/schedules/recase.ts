import { prepareRecase } from '../greek/letterCase.js';

import type { ClassSession, Exam } from './types.js';

/**
 * Courses, teachers & rooms written in capitals, recased: "ΓΕΝΙΚΑ
 * ΜΑΘΗΜΑΤΙΚΑ" reads "Γενικά Μαθηματικά", as departments that write in
 * lowercase have it. The document itself, the Original view, stays as written.
 */
export async function recaseSchedule(
  classes: ClassSession[],
  exams: Exam[],
): Promise<{ classes: ClassSession[]; exams: Exam[] }> {
  try {
    return await recaseAll(classes, exams);
  } catch (error) {
    // Capitals are only untidy; the schedule still goes out as parsed.
    console.error('Recasing the schedule failed', error);
    return { classes, exams };
  }
}

async function recaseAll(
  classes: ClassSession[],
  exams: Exam[],
): Promise<{ classes: ClassSession[]; exams: Exam[] }> {
  const texts = [
    ...classes.flatMap((item) => [item.course, item.teacher, item.room]),
    ...exams.flatMap((item) => [item.course, item.room, ...(item.examiners ?? [])]),
  ].filter((text): text is string => text !== undefined);
  if (!texts.some((text) => /\p{Lu}{2}/u.test(text))) return { classes, exams };

  const recase = await prepareRecase(texts);
  const title = (text: string): string => recase(text, 'title');
  const place = (text: string | undefined): string | undefined =>
    text === undefined ? text : recase(text, 'place');
  const name = (text: string | undefined): string | undefined =>
    text === undefined ? text : recase(text, 'name');

  return {
    classes: classes.map((item) => ({
      ...item,
      course: title(item.course),
      ...(item.teacher !== undefined && { teacher: name(item.teacher) }),
      ...(item.room !== undefined && { room: place(item.room) }),
    })),
    exams: exams.map((item) => ({
      ...item,
      course: title(item.course),
      ...(item.room !== undefined && { room: place(item.room) }),
      ...(item.examiners && {
        examiners: item.examiners.map((examiner) => recase(examiner, 'name')),
      }),
    })),
  };
}
