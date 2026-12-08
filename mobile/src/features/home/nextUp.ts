import { nextExam } from '@/features/schedules/nextExam';
import type { ClassSession, Exam } from '@/features/schedules/schema';
import {
  currentSemester,
  groupOf,
  minutesOf,
  nextClass,
  PDE_GROUP,
  semestersOf,
} from '@/features/schedules/timetable';
import type { UpcomingClass } from '@/features/schedules/timetable';
import { filterByCourses, selectedCourseKeys } from '@/features/universis/match';
import type { StudentCourse } from '@/features/universis/types';

export type NextUp =
  /** `later`: the student's classes after it the same day, in order. */
  | { kind: 'class'; upcoming: UpcomingClass; later: ClassSession[] }
  | { kind: 'exam'; exam: Exam }
  /** Nothing to show; `personalised` says whether the app knows whose schedule this is. */
  | { kind: 'none'; personalised: boolean };

export interface NextUpInput {
  classes: ClassSession[];
  exams: Exam[];
  /** The student's Universis courses, when linked. */
  courses?: StudentCourse[];
  /** The semesters the student follows; empty when none is picked. */
  semesters: readonly string[];
  now?: Date;
  /** Whether classes are held on a day, from the academic calendar, when it is known. */
  isTeachingDay?: (date: Date) => boolean;
}

// An exam that started a while ago is over; it should not hold the card.
const examGraceMinutes = 180;

/**
 * The letters of a semester label. The documents disagree on the tick after
 * the letter — "Γ΄", "Γ'" & "Γ’" all mean the third semester — & an exam shared
 * by two semesters lists both, as "Ε’, Ζ’".
 */
function semesterLetters(label: string): string[] {
  return label
    .split(',')
    .map((part) => /[Α-Ω]+/u.exec(part.trim())?.[0])
    .filter((letters): letters is string => letters !== undefined);
}

// "Mine", for a linked student, is the current declaration; should that be
// empty (between declaration periods, say) it is whatever is still owed.
function personalKeys(courses: StudentCourse[]): Set<string> | null {
  const registered = selectedCourseKeys(courses, 'registered');
  if (registered && registered.size > 0) return registered;
  return selectedCourseKeys(courses, 'owed');
}

function minutesUntilExam(exam: Exam, now: Date): number | null {
  if (!exam.date) return null;
  const start = new Date(`${exam.date}T${exam.startTime ?? '00:00'}:00`);
  if (Number.isNaN(start.getTime())) return null;
  return (start.getTime() - now.getTime()) / 60_000;
}

/**
 * The student's own classes & exams: narrowed by their Universis courses, or
 * failing that by the semesters they picked, each or its pair in this half
 * of the year ("Α΄" saved in the winter is "Β΄" in the spring). Null when the
 * app can't tell whose schedule it is.
 */
export function mySchedule({
  classes,
  exams,
  courses,
  semesters: saved,
}: Pick<NextUpInput, 'classes' | 'exams' | 'courses' | 'semesters'>): {
  classes: ClassSession[];
  exams: Exam[];
} | null {
  const keys = courses ? personalKeys(courses) : null;
  const offered = [
    ...semestersOf(classes),
    ...exams.flatMap((exam) => (exam.semester ? semesterLetters(exam.semester) : [])),
  ];
  const mine = [...new Set(saved.map((one) => currentSemester(one, offered) ?? one))];
  if (!keys && mine.length === 0) return null;

  const pde = mine.includes(PDE_GROUP);
  const wanted = mine.flatMap((one) => (one === PDE_GROUP ? [] : semesterLetters(one).slice(0, 1)));
  return {
    classes: keys
      ? filterByCourses(classes, keys)
      : classes.filter((session) => mine.includes(groupOf(session) ?? '')),
    exams: keys
      ? filterByCourses(exams, keys)
      : exams.filter((exam) =>
          exam.track === 'pde'
            ? pde
            : exam.semester !== undefined &&
              semesterLetters(exam.semester).some((letter) => wanted.includes(letter)),
        ),
  };
}

/**
 * What the Home screen's "next up" card should show: the student's next class
 * or exam, whichever comes first. It only answers for a schedule it can call
 * the student's own — narrowed by their Universis courses, or failing that by
 * the semesters they picked. Without either, the next class in a whole
 * department's timetable would be somebody else's, so it shows none.
 */
export function pickNextUp({
  classes,
  exams,
  courses,
  semesters,
  now = new Date(),
  isTeachingDay,
}: NextUpInput): NextUp {
  const mine = mySchedule({ classes, exams, courses, semesters });
  if (!mine) return { kind: 'none', personalised: false };
  const { classes: myClasses, exams: myExams } = mine;

  const upcoming = nextClass(myClasses, now, isTeachingDay);
  const exam = nextExam(myExams, now);
  const examMinutes = exam ? minutesUntilExam(exam, now) : null;
  const examIsAhead = exam !== undefined && examMinutes !== null && examMinutes > -examGraceMinutes;

  if (examIsAhead && (!upcoming || examMinutes <= upcoming.minutesUntil)) {
    return { kind: 'exam', exam };
  }
  if (upcoming) {
    const start = minutesOf(upcoming.session.startTime) ?? 0;
    const later = myClasses
      .filter(
        (session) =>
          session.day === upcoming.session.day && (minutesOf(session.startTime) ?? -1) > start,
      )
      .sort((a, b) => (minutesOf(a.startTime) ?? 0) - (minutesOf(b.startTime) ?? 0));
    return { kind: 'class', upcoming, later };
  }
  return { kind: 'none', personalised: true };
}
