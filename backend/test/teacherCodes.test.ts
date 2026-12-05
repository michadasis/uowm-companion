import { describe, expect, it } from 'vitest';

import type { Block } from '../src/content/blocks.js';
import { teacherKey, withTeacherNames } from '../src/schedules/teacherCodes.js';

const paragraph = (text: string): Block => ({ type: 'paragraph', content: [{ text }] });

// Mineral Resources' key, closing its timetable.
const key = paragraph(
  'ΕΠΕΞΗΓΗΣΕΙΣ ΣΥΝΤΜΗΣΕΩΝ ΑΡΑ ΑΡΑΒΑΝΗ ΦΩΤΕΙΝΗ ΔΙΑΜ ΔΙΑΜΑΝΤΟΠΟΥΛΟΣ ΧΡΗΣΤΟΣ ' +
    'ΚΑΠ ΚΑΠΑΓΕΡΙΔΗΣ ΙΩΑΝΝΗΣ ΚΟΡ ΚΟΡΑΣ-ΚΑΡΑΣΑ ΜΑΡΙΟ-ΜΠΡΟΥΝΟ ΠΑΓ ΠΑΓΟΥΝΗ ΧΡΥΣΟΥΛΑ',
);

describe('teachers’ codes', () => {
  it('reads a key of codes, each the start of the surname after it', () => {
    expect(teacherKey([paragraph('ΕΝΗΜΕΡΩΣΗ 15/10/2026'), key])).toEqual(
      new Map([
        ['ΑΡΑ', 'ΑΡΑΒΑΝΗ ΦΩΤΕΙΝΗ'],
        ['ΔΙΑΜ', 'ΔΙΑΜΑΝΤΟΠΟΥΛΟΣ ΧΡΗΣΤΟΣ'],
        ['ΚΑΠ', 'ΚΑΠΑΓΕΡΙΔΗΣ ΙΩΑΝΝΗΣ'],
        ['ΚΟΡ', 'ΚΟΡΑΣ-ΚΑΡΑΣΑ ΜΑΡΙΟ-ΜΠΡΟΥΝΟ'],
        ['ΠΑΓ', 'ΠΑΓΟΥΝΗ ΧΡΥΣΟΥΛΑ'],
      ]),
    );
  });

  it('writes the codes out, & leaves one the key doesn’t give', () => {
    const { classes, exams } = withTeacherNames(
      [
        { course: 'Γεωχημεία', teacher: 'ΑΡΑ' },
        { course: 'Μεταλλουργία', teacher: 'ΚΑΠ, ΠΑΓ' },
        { course: 'Επιστήμη των Υλικών', teacher: 'ΚΥΡ' },
      ],
      [{ course: 'Γεωχημεία', examiners: ['ΑΡΑ'] }],
      [key],
    );
    expect(classes.map((c) => c.teacher)).toEqual([
      'ΑΡΑΒΑΝΗ ΦΩΤΕΙΝΗ',
      'ΚΑΠΑΓΕΡΙΔΗΣ ΙΩΑΝΝΗΣ, ΠΑΓΟΥΝΗ ΧΡΥΣΟΥΛΑ',
      'ΚΥΡ',
    ]);
    expect(exams[0]?.examiners).toEqual(['ΑΡΑΒΑΝΗ ΦΩΤΕΙΝΗ']);
  });

  it('changes nothing in a schedule with no key', () => {
    const classes = [{ course: 'Φυσική', teacher: 'ΤΑΒ' }];
    expect(withTeacherNames(classes, [], [paragraph('ΩΡΟΛΟΓΙΟ ΠΡΟΓΡΑΜΜΑ')]).classes).toBe(classes);
  });
});
