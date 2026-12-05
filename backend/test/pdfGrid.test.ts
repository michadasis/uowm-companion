import { describe, expect, it } from 'vitest';

import type { Block } from '../src/content/blocks.js';
import { gridBlocks, listBlocks } from '../src/documents/pdfGrid.js';
import type { PositionedText } from '../src/documents/pdfGrid.js';
import { parseClassTable } from '../src/schedules/parse/classTable.js';
import { parseTimetableGrid } from '../src/schedules/parse/timetableGrid.js';

const piece = (text: string, x: number, y: number, width = 40): PositionedText => ({
  text,
  x,
  y,
  width,
});

const days = ['ΔΕΥΤΕΡΑ', 'ΤΡΙΤΗ', 'ΤΕΤΑΡΤΗ', 'ΠΕΜΠΤΗ', 'ΠΑΡΑΣΚΕΥΗ'];

// An upright page: y grows upwards, so the title sits above the header at a
// larger y & the rows run down to smaller ones.
const upright: PositionedText[] = [
  piece('1o ΕΞΑΜΗΝΟ', 300, 560, 80),
  ...days.map((day, index) => piece(day, 120 + index * 150, 510)),
  piece('9:00-10:00', 40, 476),
  piece('10:00-11:00', 40, 446),
  piece('11:00-12:00', 40, 416),
  piece('Χημεία', 120, 478),
  piece('ΑΠ3_8', 170, 478, 30),
  piece('Μαθηματική Ανάλυση στη', 270, 448, 100),
  piece('γεωμετρία', 270, 438, 50),
  piece('Φυσική', 570, 418),
];

describe('gridBlocks', () => {
  it('rebuilds a weekly grid from where its text sits, with the title above it', () => {
    const blocks = gridBlocks(upright)!;
    expect(blocks[0]).toEqual({ type: 'paragraph', content: [{ text: '1o ΕΞΑΜΗΝΟ' }] });
    const table = blocks[1] as Extract<Block, { type: 'table' }>;
    const text = table.rows.map((row) => row.map((cell) => cell.map((run) => run.text).join('')));
    expect(text[0]).toEqual(['ΩΡΑ', ...days]);
    expect(text[1]).toEqual(['09:00 - 10:00', 'Χημεία\nΑΠ3_8', '', '', '', '']);
    expect(text[2]).toEqual(['10:00 - 11:00', '', 'Μαθηματική Ανάλυση στη\nγεωμετρία', '', '', '']);
    expect(text[3]).toEqual(['11:00 - 12:00', '', '', '', 'Φυσική', '']);
  });

  it('reads a page printed sideways, its days running down the raw coordinates', () => {
    // Turned a quarter: across is y, down is x.
    const sideways = upright.map((item) => ({ ...item, x: item.y, y: item.x }));
    const blocks = gridBlocks(sideways)!;
    const table = blocks.find((block) => block.type === 'table') as Extract<
      Block,
      { type: 'table' }
    >;
    expect(table.rows[0]!.map((cell) => cell.map((run) => run.text).join(''))).toEqual([
      'ΩΡΑ',
      ...days,
    ]);
    expect(table.rows).toHaveLength(4);
  });

  it('sets apart two classes printed side by side in one cell, not interleaving their lines', () => {
    // ECE's sheet: two classes in one slot, each over three lines.
    const blocks = gridBlocks([
      ...days.map((day, index) => piece(day, 120 + index * 150, 510)),
      piece('9:00-10:00', 40, 476),
      piece('10:00-11:00', 40, 446),
      piece('Ψηφιακές Επικοινωνίες (Θ)', 90, 486, 55),
      piece('Κορδάτου -', 106, 481, 23),
      piece('ΑΠ1_6', 111, 475, 13),
      piece('Πολιτική Έρευνας, Τεχνολογίας', 154, 486, 59),
      piece('και Καινοτομίας (Θ) Παυλίδου -', 154, 481, 59),
      piece('ΑΠ1_11', 176, 475, 15),
    ])!;
    const table = blocks.find((block) => block.type === 'table') as Extract<
      Block,
      { type: 'table' }
    >;
    expect(table.rows[1]![1]!.map((run) => run.text).join('')).toBe(
      'Ψηφιακές Επικοινωνίες (Θ)\nΚορδάτου -\nΑΠ1_6\n\n' +
        'Πολιτική Έρευνας, Τεχνολογίας\nκαι Καινοτομίας (Θ) Παυλίδου -\nΑΠ1_11',
    );
    expect(
      parseTimetableGrid(blocks).map(({ course, teacher, room }) => ({ course, teacher, room })),
    ).toEqual([
      { course: 'Ψηφιακές Επικοινωνίες (Θ)', teacher: 'Κορδάτου', room: 'ΑΠ1_6' },
      {
        course: 'Πολιτική Έρευνας, Τεχνολογίας και Καινοτομίας (Θ)',
        teacher: 'Παυλίδου',
        room: 'ΑΠ1_11',
      },
    ]);
  });

  it('keeps a column of rooms beside a class with it, as no class of its own', () => {
    const blocks = gridBlocks([
      ...days.map((day, index) => piece(day, 120 + index * 150, 510)),
      piece('9:00-10:00', 40, 476),
      piece('10:00-11:00', 40, 446),
      piece('Υπολογιστική Μηχανική', 90, 482, 70),
      piece('Κουρτζανίδης', 90, 474, 40),
      piece('ΑΠ3_2', 175, 482, 15),
      piece('ΑΠ3_9', 175, 474, 15),
    ])!;
    const table = blocks.find((block) => block.type === 'table') as Extract<
      Block,
      { type: 'table' }
    >;
    expect(table.rows[1]![1]!.map((run) => run.text).join('')).not.toContain('\n\n');
  });

  it('reads fields set in columns of their own, a little offset, column by column', () => {
    // Agriculture's sheet: title, teacher & room side by side, their lines off.
    const blocks = gridBlocks([
      ...days.map((day, index) => piece(day, 120 + index * 150, 510)),
      piece('9:00-10:00', 40, 476),
      piece('10:00-11:00', 40, 446),
      piece('ΕΦΑΡΜΟΓΕΣ ΠΛΗΡΟΦΟΡΙΚΗΣ', 90, 483.3, 65),
      piece('ΣΤΙΣ ΓΕΩΠΟΝΙΚΕΣ ΕΠΙΣΤΗΜΕΣ', 90, 476.4, 64),
      piece('(Θ)', 119, 469.4, 7),
      piece('ΑΛΒΑΝΟΥ', 169, 476.8, 17),
      piece('ΕΡΓ', 204, 480, 7),
      piece('ΠΛΦ', 202, 473, 10),
    ])!;
    const table = blocks.find((block) => block.type === 'table') as Extract<
      Block,
      { type: 'table' }
    >;
    expect(table.rows[1]![1]!.map((run) => run.text).join('')).toBe(
      'ΕΦΑΡΜΟΓΕΣ ΠΛΗΡΟΦΟΡΙΚΗΣ\nΣΤΙΣ ΓΕΩΠΟΝΙΚΕΣ ΕΠΙΣΤΗΜΕΣ\n(Θ)\nΑΛΒΑΝΟΥ\nΕΡΓ\nΠΛΦ',
    );
    expect(
      parseTimetableGrid(blocks).map(({ course, teacher, room }) => ({ course, teacher, room })),
    ).toEqual([
      {
        course: 'ΕΦΑΡΜΟΓΕΣ ΠΛΗΡΟΦΟΡΙΚΗΣ ΣΤΙΣ ΓΕΩΠΟΝΙΚΕΣ ΕΠΙΣΤΗΜΕΣ (Θ)',
        teacher: 'ΑΛΒΑΝΟΥ',
        room: 'ΕΡΓ ΠΛΦ',
      },
    ]);
  });

  it('pairs classes ruled apart down a cell with rooms ruled at their own height', () => {
    const blocks = gridBlocks([
      ...days.map((day, index) => piece(day, 120 + index * 150, 510)),
      piece('9:00-10:00', 40, 476),
      piece('10:00-11:00', 40, 436),
      piece('ΜΠΧ03 Διαχείριση Ειδικών', 90, 488, 60),
      piece('Αποβλήτων (ΤΑΓΑΡΗΣ)', 90, 482, 50),
      piece('— — —', 90, 476, 20),
      piece('ΧΜΔ07 Ετερογενής Κατάλυση (ΓΟΥΛΑ)', 90, 470, 60),
      piece('ΑΠ2_1', 170, 485, 15),
      piece('— — —', 170, 479, 15),
      piece('ΑΠ2_2', 170, 470, 15),
    ])!;
    expect(
      parseTimetableGrid(blocks).map(({ course, teacher, room }) => ({ course, teacher, room })),
    ).toEqual([
      { course: 'Διαχείριση Ειδικών Αποβλήτων', teacher: 'ΤΑΓΑΡΗΣ', room: 'ΑΠ2_1' },
      { course: 'Ετερογενής Κατάλυση', teacher: 'ΓΟΥΛΑ', room: 'ΑΠ2_2' },
    ]);
  });

  it('leaves a page with no weekday header to be read as text', () => {
    expect(gridBlocks([piece('Ανακοίνωση', 40, 500), piece('Κείμενο', 40, 480)])).toBeNull();
  });

  it('gives classes the grid parser reads, title running on & semester from the heading', () => {
    expect(parseTimetableGrid(gridBlocks(upright)!)).toEqual([
      expect.objectContaining({
        course: 'Χημεία',
        day: 1,
        startTime: '09:00',
        room: 'ΑΠ3_8',
        semester: 'Α΄',
      }),
      expect.objectContaining({
        course: 'Μαθηματική Ανάλυση στη γεωμετρία',
        day: 2,
        startTime: '10:00',
      }),
      expect.objectContaining({ course: 'Φυσική', day: 4, startTime: '11:00' }),
    ]);
  });
});

describe('gridBlocks with the boxes a sheet draws round its classes', () => {
  // Hourly rows 30 apart, & a box over the first two on Monday: the class's
  // text is centred in it, over the line between the rows (Informatics').
  const hours = [
    ...days.map((day, index) => piece(day, 120 + index * 150, 510)),
    piece('11:00–12:00', 40, 476),
    piece('12:00–13:00', 40, 446),
    piece('13:00–14:00', 40, 416),
  ];
  const box = { x0: 75, y0: 432, x1: 205, y1: 490 };
  const tableOf = (blocks: Block[]) =>
    blocks.find((block) => block.type === 'table') as Extract<Block, { type: 'table' }>;
  const cell = (table: Extract<Block, { type: 'table' }>, row: number, col: number) =>
    table.rows[row]![col]!.map((run) => run.text).join('');

  it('keeps a class’s text together in the first row its box covers, & how many rows that is', () => {
    const table = tableOf(
      gridBlocks(
        [
          ...hours,
          piece('Πιθανότητες-Στατιστική', 100, 464, 90),
          piece('Γ. Βασιλειάδης', 110, 452, 60),
          piece('Αμφιθέατρο 2', 110, 440, 60),
        ],
        [box],
      )!,
    );
    expect(cell(table, 1, 1)).toBe('Πιθανότητες-Στατιστική\nΓ. Βασιλειάδης\nΑμφιθέατρο 2');
    expect(cell(table, 2, 1)).toBe('');
    expect(table.spans).toEqual([{ row: 1, col: 1, rows: 2, cols: 1 }]);
    expect(parseTimetableGrid([table])).toEqual([
      expect.objectContaining({
        course: 'Πιθανότητες-Στατιστική',
        day: 1,
        startTime: '11:00',
        endTime: '13:00',
        teacher: 'Γ. Βασιλειάδης',
        room: 'Αμφιθέατρο 2',
      }),
    ]);
  });

  it('keeps one copy of a class a sheet prints again in every hour of its box', () => {
    const table = tableOf(
      gridBlocks(
        [...hours, piece('Ρομποτική (Θ)', 110, 478, 60), piece('Ρομποτική (Θ)', 110, 448, 60)],
        [box],
      )!,
    );
    expect(cell(table, 1, 1)).toBe('Ρομποτική (Θ)');
  });

  it('reads a page with no boxes as before', () => {
    const table = tableOf(
      gridBlocks([
        ...hours,
        piece('Πιθανότητες-Στατιστική', 100, 464, 90),
        piece('Γ. Βασιλειάδης', 110, 452, 60),
      ])!,
    );
    expect(table.spans).toBeUndefined();
    expect(cell(table, 1, 1)).toBe('Πιθανότητες-Στατιστική');
    expect(cell(table, 2, 1)).toBe('Γ. Βασιλειάδης');
  });
});

describe('listBlocks', () => {
  // ΕΞΑΜΗΝΟ · ΗΜΕΡΑ · ΩΡΑ · ΜΑΘΗΜΑ · ΚΑΘΗΓΗΤΗΣ · ΑΙΘΟΥΣΑ, with a semester & a
  // day each written once in a cell merged over the rows they cover, & not
  // at the middle of them.
  const heading = [
    piece('ΕΞΑΜΗΝΟ', 96, 702, 50),
    piece('ΗΜΕΡΑ', 168, 707, 35),
    piece('ΩΡΑ', 241, 707, 20),
    piece('ΜΑΘΗΜΑ', 340, 707, 45),
    piece('ΚΑΘΗΓΗΤΗΣ', 440, 707, 60),
    piece('ΑΙΘΟΥΣΑ', 530, 707, 45),
  ];
  const row = (y: number, time: string, course: string, teacher: string, room: string) => [
    piece(time, 226, y, 50),
    piece(course, 312, y, 100),
    piece(teacher, 440, y, 50),
    piece(room, 530, y, 30),
  ];
  const page1 = [
    ...heading,
    piece('Α', 116, 641, 10),
    piece('ΔΕΥΤΕΡΑ', 165, 660, 40),
    ...row(660, '15:00 – 18:00', 'Μικροοικονομική Ι', 'Κώντσας', 'Μ. ΑΜΦ'),
    // Τρίτη's label sits below its first row & above its second.
    piece('ΤΡΙΤΗ', 173, 590, 26),
    ...row(608, '09:00 – 12:00', 'Μαθηματικά', 'Τρανουλίδης', 'ΑΙΘ. 10'),
    ...row(576, '12:00 – 15:00', 'Στατιστική', 'Τρανουλίδης', 'ΑΙΘ. 10'),
    piece('Γ', 116, 520, 9),
    piece('ΤΡΙΤΗ', 173, 540, 26),
    ...row(545, '11:00 – 13:00', 'Πληροφοριακά Συστήματα', 'Ντιό', 'ΕΡΓ. 12'),
    ...row(510, '13:00 – 16:00', 'Προγραμματισμός', 'Συνδουκάς', 'ΑΙΘ. 08'),
    piece('ΤΕΤΑΡΤΗ', 166, 470, 40),
    ...row(478, '10:00 – 13:00', 'Οικονομετρία', 'Αδαμόπουλος', 'ΑΙΘ. 09'),
  ];
  // The list runs on to a page with no heading of its own.
  const page2 = [
    piece('ΠΕΜΠΤΗ', 166, 740, 39),
    ...row(740, '09:00 – 12:00', 'Διαχείριση Εφοδιαστικής', 'Τσιλιγκαρίδης', 'ΑΙΘ. 08'),
    piece('Ε', 116, 690, 9),
    piece('ΔΕΥΤΕΡΑ', 168, 690, 36),
    ...row(690, '09:00 – 12:00', 'Επιχειρηματικά Σχέδια', 'Καλογιαννίδης', 'ΑΙΘ. 08'),
  ];

  it('gives each row the day & semester of the merged cells it lies in, over pages', () => {
    const first = listBlocks(page1)!;
    const second = listBlocks(page2, first.layout)!;
    const classes = parseClassTable([...first.blocks, ...second.blocks]);
    expect(classes.map((c) => [c.semester, c.day, c.startTime, c.course])).toEqual([
      ['Α΄', 1, '15:00', 'Μικροοικονομική Ι'],
      ['Α΄', 2, '09:00', 'Μαθηματικά'],
      ['Α΄', 2, '12:00', 'Στατιστική'],
      ['Γ΄', 2, '11:00', 'Πληροφοριακά Συστήματα'],
      ['Γ΄', 2, '13:00', 'Προγραμματισμός'],
      ['Γ΄', 3, '10:00', 'Οικονομετρία'],
      ['Γ΄', 4, '09:00', 'Διαχείριση Εφοδιαστικής'],
      ['Ε΄', 1, '09:00', 'Επιχειρηματικά Σχέδια'],
    ]);
    expect(classes[0]).toMatchObject({ teacher: 'Κώντσας', room: 'Μ. ΑΜΦ', endTime: '18:00' });
  });

  it('joins a word or a time a generator split into touching pieces', () => {
    const split = [
      ...heading,
      piece('ΔΕΥΤΕΡΑ', 165, 660, 40),
      piece('15', 226, 660, 9),
      piece(':00', 235, 660, 11),
      piece('–', 248, 660, 5),
      piece('1', 255, 660, 5),
      piece('8', 260, 660, 5),
      piece(':00', 265, 660, 11),
      piece('Διαχείριση Αλυσίδα', 312, 660, 106),
      piece('ς', 418, 660, 4),
      ...row(620, '09:00 – 12:00', 'Λογιστική', 'Κοντέος', 'ΑΙΘ. 09'),
    ];
    const [first] = parseClassTable(listBlocks(split)!.blocks);
    expect(first).toMatchObject({
      startTime: '15:00',
      endTime: '18:00',
      course: 'Διαχείριση Αλυσίδας',
    });
  });

  it('leaves a weekly grid to the grid reader', () => {
    expect(listBlocks(upright)).toBeNull();
  });
});

describe('gridBlocks on other layouts', () => {
  it('reads bare hours on a 12-hour clock & a room column beside each day', () => {
    const blocks = gridBlocks([
      piece('Δευτέρα', 120, 510),
      piece('Αιθ', 175, 510, 15),
      piece('Τρίτη', 230, 510),
      piece('Αιθ', 285, 510, 15),
      piece('Τετάρτη', 340, 510),
      piece('Αιθ', 395, 510, 15),
      piece('12 - 1', 40, 476, 25),
      piece('1 - 2', 40, 446, 25),
      piece('Λογιστική Ι', 225, 478, 45),
      piece('1307', 285, 478, 18),
    ])!;
    const classes = parseTimetableGrid(blocks);
    expect(classes).toEqual([
      expect.objectContaining({
        course: 'Λογιστική Ι',
        day: 2,
        startTime: '12:00',
        endTime: '13:00',
        room: '1307',
      }),
    ]);
  });

  it('splits a cell listing several classes, each closed by its room', () => {
    const classes = parseTimetableGrid(
      gridBlocks([
        ...days.map((day, index) => piece(day, 120 + index * 150, 510)),
        piece('09:00-12:00', 40, 440),
        piece('Πιθανότητες ΙΙ (301)', 100, 480, 80),
        piece('Χατζόπουλος', 100, 470, 50),
        piece('(ΑΙΘ: 5)', 100, 460, 30),
        piece('Μαθηματική', 100, 440, 50),
        piece('Στατιστική (501)', 100, 430, 70),
        piece('Παγκαλίδου', 100, 420, 50),
        piece('(ΑΙΘ: 6)', 100, 410, 30),
        piece('12:00-15:00', 40, 360),
      ])!,
    );
    expect(classes.map((c) => [c.course, c.startTime])).toEqual([
      ['Πιθανότητες ΙΙ (301)', '09:00'],
      ['Μαθηματική Στατιστική (501)', '09:00'],
    ]);
  });
});

describe('listBlocks, a heading typed with Latin letters', () => {
  it('reads "ΗΜ/NIA", its NIA in Latin capitals, as the date heading', () => {
    const blocks = listBlocks([
      piece('ΗΜ/NIA', 60, 707, 40),
      piece('ΩΡΑ', 140, 707, 20),
      piece('ΜΑΘΗΜΑ', 300, 707, 45),
      piece('31/8/2026', 50, 660, 50),
      piece('09:00 – 11:00', 125, 660, 50),
      piece('Γεωλογία', 290, 660, 60),
      piece('1/9/2026', 50, 620, 50),
      piece('11:00 – 13:00', 125, 620, 50),
      piece('Ορυκτολογία', 290, 620, 60),
    ]);
    expect(blocks).not.toBeNull();
    const table = blocks!.blocks.find((block) => block.type === 'table');
    expect(table).toBeDefined();
  });
});

describe('gridBlocks on a ruled sheet with sub-columns under each day', () => {
  // Midwifery's: each day a course, a room & teacher, & a kind sub-column, the
  // text set at the top of rows drawn as rules, hours on a 12-hour clock.
  const dayX = (index: number) => 100 + index * 150;
  const rule = (y: number) => ({ x0: 30, y0: y, x1: 860, y1: y + 0.5 });
  const sheet = [
    ...days.map((day, index) => piece(day, dayX(index) + 40, 510)),
    ...days.flatMap((_, index) => [
      piece('ΜΑΘΗΜΑ', dayX(index), 494),
      piece('ΑΙΘΟΥΣΑ', dayX(index) + 55, 494),
    ]),
    piece('8-9', 40, 470, 20),
    piece('12-1', 40, 440, 20),
    piece('7-8', 40, 410, 20),
    piece('8-9', 40, 380, 20),
    // A teacher beside the course, where the room goes.
    piece('ΑΝΑΤΟΜΙΑ Γ', dayX(0), 470, 60),
    piece('ΔΕΛΗΓΙΑΝΝΗ', dayX(0) + 55, 470, 45),
    piece('Ε', dayX(0) + 115, 470, 8),
    // A room named over two lines, its teacher a third below the time.
    piece('ΦΥΣΙΟΛΟΓΙΑ', dayX(1), 470, 60),
    piece('Εργαστήριο', dayX(1) + 55, 470),
    piece('Ανατομικής', dayX(1) + 55, 461),
    piece('ΛΑΒΑΣΙΔΗΣ', dayX(1) + 55, 452),
    piece('Θ', dayX(1) + 115, 470, 8),
    piece('ΜΑΙΕΥΤ Ι', dayX(2), 440),
    piece('Μ1', dayX(2) + 55, 440, 15),
    piece('ΕΣΚΙΤΖΗΣ', dayX(2) + 55, 431),
    piece('Θ', dayX(2) + 115, 440, 8),
    // Two groups' labs sharing a cell, two evening hours running.
    ...[410, 380].flatMap((y) => [
      piece('Β.Ν. ΔΕΞΙΟΤΗΤΕΣ Α', dayX(0), y, 60),
      piece('ΑΝΑΤΟΜΙΑ Β', dayX(0), y - 12, 50),
      piece('ΚΑΜΠΟΥΡΗΣ', dayX(0) + 55, y, 45),
      piece('ΜΙΓΚΟΣ', dayX(0) + 55, y - 12, 30),
      piece('Ε', dayX(0) + 115, y, 8),
      piece('Ε', dayX(0) + 115, y - 14, 8),
    ]),
  ];

  it('reads each class from its sub-columns, its rows from the rules', () => {
    const classes = parseTimetableGrid(gridBlocks(sheet, [478, 448, 418, 388, 358].map(rule))!);
    expect(classes).toHaveLength(5);
    expect(classes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          course: 'ΑΝΑΤΟΜΙΑ Γ',
          day: 1,
          startTime: '08:00',
          endTime: '09:00',
          teacher: 'ΔΕΛΗΓΙΑΝΝΗ',
          type: 'lab',
        }),
        expect.objectContaining({
          course: 'ΦΥΣΙΟΛΟΓΙΑ',
          day: 2,
          startTime: '08:00',
          teacher: 'ΛΑΒΑΣΙΔΗΣ',
          room: 'Εργαστήριο Ανατομικής',
        }),
        expect.objectContaining({
          course: 'ΜΑΙΕΥΤ Ι',
          day: 3,
          startTime: '12:00',
          endTime: '13:00',
          teacher: 'ΕΣΚΙΤΖΗΣ',
          room: 'Μ1',
        }),
        // The evening's "7-8" & "8-9" are 19:00 & 20:00, each group whole.
        expect.objectContaining({
          course: 'Β.Ν. ΔΕΞΙΟΤΗΤΕΣ Α',
          startTime: '19:00',
          endTime: '21:00',
          teacher: 'ΚΑΜΠΟΥΡΗΣ',
        }),
        expect.objectContaining({
          course: 'ΑΝΑΤΟΜΙΑ Β',
          startTime: '19:00',
          endTime: '21:00',
          teacher: 'ΜΙΓΚΟΣ',
        }),
      ]),
    );
  });
});

describe('gridBlocks on rows of differing heights & days blocked out', () => {
  const hour = (h: number, y: number) => piece(`${h}:00-${h + 1}:00`, 40, y);
  const header = days.map((day, index) => piece(day, 120 + index * 150, 540));

  it('keeps a tall cell’s first line out of the short row above it', () => {
    const tall = (y: number) => [
      piece('ΕΘ504 - ΗΘΙΚΗ ΚΑΙ', 100, y + 16, 80),
      piece('ΔΕΟΝΤΟΛΟΓΙΑ', 100, y + 8, 60),
      piece('ΣΤΗΝ ΕΡΓΟΘΕΡΑΠΕΙΑ', 100, y, 80),
      piece('Κοζέης Νικόλαος', 100, y - 8, 60),
    ];
    const classes = parseTimetableGrid(
      gridBlocks([
        ...header,
        hour(14, 520),
        hour(15, 500),
        hour(16, 480),
        hour(17, 460),
        hour(18, 420),
        hour(19, 360),
        ...[500, 480, 460].flatMap((y) => [
          piece('ΕΘ503 - ΟΡΘΟΠΑΙΔΙΚΗ', 100, y + 4, 80),
          piece('Χρυσάνθου Χρύσανθος', 100, y - 4, 70),
        ]),
        ...tall(420),
        ...tall(360),
      ])!,
    );
    expect(classes.map((c) => [c.course, c.startTime, c.endTime, c.teacher])).toEqual([
      ['ΟΡΘΟΠΑΙΔΙΚΗ', '15:00', '18:00', 'Χρυσάνθου Χρύσανθος'],
      ['ΗΘΙΚΗ ΚΑΙ ΔΕΟΝΤΟΛΟΓΙΑ ΣΤΗΝ ΕΡΓΟΘΕΡΑΠΕΙΑ', '18:00', '20:00', 'Κοζέης Νικόλαος'],
    ]);
  });

  it('gives a label set sideways down a day the hours it blocks out', () => {
    const classes = parseTimetableGrid(
      gridBlocks(
        [
          ...days.map((day, index) => piece(day, 120 + index * 150, 510)),
          hour(8, 476),
          hour(9, 446),
          hour(10, 416),
          hour(11, 386),
          piece('Φυσική', 120, 388),
        ],
        [],
        [piece('ΕΘ304Ε - ΚΛΙΝΙΚΗ ΑΣΚΗΣΗ Ι', 140, 446, 0)],
      )!,
    );
    expect(classes.map((c) => [c.course, c.day, c.startTime, c.endTime])).toEqual([
      ['ΚΛΙΝΙΚΗ ΑΣΚΗΣΗ Ι', 1, '08:00', '11:00'],
      ['Φυσική', 1, '11:00', '12:00'],
    ]);
  });
});
