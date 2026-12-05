import type { Block, Inline } from '../content/blocks.js';

/** A piece of text on a PDF page, where it starts & how far it runs. */
export interface PositionedText {
  text: string;
  x: number;
  y: number;
  width: number;
}

/** A filled box drawn on a PDF page, in the same space as its text. */
export interface PageBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The same piece on the page as read: `across` grows left to right along a
 * row, `down` grows top to bottom. A page laid out sideways keeps its days
 * running down the raw coordinates; this undoes that.
 */
interface Placed {
  text: string;
  across: number;
  down: number;
  width: number;
}

// Latin letters that look Greek, as typed into a Greek heading: "ΗΜ/NIA".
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

function fold(text: string): string {
  const folded = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  // In text that is Greek at all, a Latin lookalike is a Greek letter mistyped.
  return /[α-ω]/u.test(folded)
    ? folded.replace(/[abehikmnoptxyz]/g, (c) => lookalikes[c]!)
    : folded;
}

const weekdays = ['δευτερα', 'τριτη', 'τεταρτη', 'πεμπτη', 'παρασκευη', 'σαββατο'];

function weekdayOf(text: string): number | undefined {
  const folded = fold(text);
  const index = weekdays.findIndex((day) => folded === day || folded.startsWith(`${day} `));
  return index === -1 ? undefined : index + 1;
}

const columnLabel =
  /^(μαθημα|μαθ\.?|καθηγ\.?|καθ\.?|αιθ\.?|αιθουσα|ομαδα|θ-ε-απ|διδασκων|καθηγητης|\s)+$/u;

const timeOfDay = /\d{1,2}[:.]\d{2}/;
const timeRange = /(\d{1,2}[:.]\d{2})\s*[-–]\s*(\d{1,2}[:.]\d{2})/;

// Pieces this close on the axis that separates rows count as one line.
const lineTolerance = 3;

function groupBy<T>(items: T[], key: (item: T) => number, tolerance: number): T[][] {
  const sorted = [...items].sort((a, b) => key(a) - key(b));
  const groups: T[][] = [];
  for (const item of sorted) {
    const group = groups.at(-1);
    if (group && Math.abs(key(item) - key(group[0]!)) <= tolerance) group.push(item);
    else groups.push([item]);
  }
  return groups;
}

/**
 * Finds the row of weekday names a timetable grid is headed by, & from it how
 * the page is turned: days side by side along y (a page printed upright) or
 * along x (one printed sideways).
 */
function orient(items: PositionedText[]): {
  placed: Placed[];
  headerDown: number;
  /** Where a point of the page falls, turned the same way as the text. */
  toPlaced: (x: number, y: number) => { across: number; down: number };
} | null {
  const days = items.filter((item) => weekdayOf(item.text) !== undefined);
  for (const axis of ['y', 'x'] as const) {
    for (const row of groupBy(days, (item) => item[axis], lineTolerance)) {
      const distinct = new Set(row.map((item) => weekdayOf(item.text)));
      if (distinct.size < 3) continue;

      const along = axis === 'y' ? 'x' : 'y';
      const monday = row.reduce((a, b) => (weekdayOf(a.text)! < weekdayOf(b.text)! ? a : b));
      const friday = row.reduce((a, b) => (weekdayOf(a.text)! > weekdayOf(b.text)! ? a : b));
      const acrossSign = friday[along] >= monday[along] ? 1 : -1;
      // Rows run away from the header; most of the page's text sits that way.
      const beyond = items.filter((item) => item[axis] > row[0]![axis]).length;
      const downSign = beyond > items.length / 2 ? 1 : -1;

      const placed = items.map((item) => ({
        text: item.text,
        across: item[along] * acrossSign,
        down: item[axis] * downSign,
        width: item.width,
      }));
      const toPlaced = (x: number, y: number) => {
        const point = { x, y };
        return { across: point[along] * acrossSign, down: point[axis] * downSign };
      };
      return { placed, headerDown: row[0]![axis] * downSign, toPlaced };
    }
  }
  return null;
}

// Pieces on one line further apart than this are separate fields — a course &
// its room set in sub-columns — rather than words of one phrase.
const fieldGap = 8;

function joinLines(pieces: Placed[]): string {
  return groupBy(pieces, (piece) => piece.down, lineTolerance)
    .flatMap((line) => {
      const fields: string[] = [];
      let previous: Placed | undefined;
      for (const piece of line.sort((a, b) => a.across - b.across)) {
        const text = piece.text.trim();
        const gap = previous ? piece.across - (previous.across + previous.width) : Infinity;
        // Pieces that touch, with no space at either edge, are one word some
        // generators split ("15" ":00", "1" "8").
        const touching = gap < 1 && !/\s$/.test(previous!.text) && !/^\s/.test(piece.text);
        if (fields.length && touching) fields[fields.length - 1] = `${fields.at(-1)!}${text}`;
        else if (fields.length && gap <= fieldGap)
          fields[fields.length - 1] = `${fields.at(-1)!} ${text}`;
        else fields.push(text);
        previous = piece;
      }
      return fields.map((field) => field.replace(/\s+/g, ' ').trim());
    })
    .filter(Boolean)
    .join('\n');
}

/**
 * The columns of text a cell sets side by side, left to right: two classes
 * sharing a slot, each a few lines tall, with clear space between them. Read
 * line by line across, as one, their lines would interleave. A column of a
 * single line — a room printed beside a title — is no class of its own & goes
 * with the column nearest it.
 */
function sideBySide(pieces: Placed[]): Placed[][] {
  const columns: { pieces: Placed[]; left: number; right: number }[] = [];
  for (const piece of [...pieces].sort((a, b) => a.across - b.across)) {
    const column = columns.at(-1);
    if (column && piece.across < column.right + 3) {
      column.pieces.push(piece);
      column.right = Math.max(column.right, piece.across + piece.width);
    } else {
      columns.push({ pieces: [piece], left: piece.across, right: piece.across + piece.width });
    }
  }
  // A class has a title, a line of some length; a column of short lines only
  // is a list of rooms ("ΑΠ3_9" / "&" / "ΑΠ3_2") beside one.
  const tall = columns.filter(
    (column) =>
      groupBy(column.pieces, (piece) => piece.down, lineTolerance).length >= 2 &&
      column.pieces.some((piece) => piece.text.trim().length > 12),
  );
  if (tall.length < 2) return [pieces];
  const parts = tall.map((column) => [...column.pieces]);
  for (const column of columns) {
    if (tall.includes(column)) continue;
    const distance = (other: (typeof tall)[number]): number =>
      Math.max(other.left - column.right, column.left - other.right, 0);
    const nearest = tall.reduce((a, b) => (distance(b) < distance(a) ? b : a));
    parts[tall.indexOf(nearest)]!.push(...column.pieces);
  }
  return parts;
}

/**
 * One class's text, its fields read column by column: a sheet that sets the
 * title, the teacher & the room in narrow columns of their own, side by side
 * (Agriculture's), offsets their lines a little, & read line by line across
 * they interleave — "ΣΤΙΣ ΓΕΩΠΟΝΙΚΕΣ ΕΠΙΣΤΗΜΕΣ ΑΛΒΑΝΟΥ ΕΡΓ". The title's
 * column, the one with the most text, comes first, then the others left to
 * right, each read top to bottom. Columns are told apart by the gap between
 * a line's fields, as joinLines tells its fields apart.
 */
function classText(pieces: Placed[]): string {
  const columns: { pieces: Placed[]; right: number }[] = [];
  for (const piece of [...pieces].sort((a, b) => a.across - b.across)) {
    const column = columns.at(-1);
    if (column && piece.across <= column.right + fieldGap) {
      column.pieces.push(piece);
      column.right = Math.max(column.right, piece.across + piece.width);
    } else {
      columns.push({ pieces: [piece], right: piece.across + piece.width });
    }
  }
  // Classes stacked down a cell between rules ("— — —"), their rooms in a
  // column beside, pair by row: read across, each keeps its room.
  const isRule = (piece: Placed): boolean => /^(?:[—–]\s*){2,}$/u.test(piece.text.trim());
  if (columns.length < 2) return joinLines(pieces);
  if (pieces.some(isRule)) return ruledText(columns, isRule) ?? joinLines(pieces);
  // Only where the columns' lines sit a little apart do they interleave; a
  // sheet whose fields share each line's height reads well line by line.
  // The title's column is the first from the left with words in it, not a
  // room's number ("15") set before it.
  const lettered = (column: (typeof columns)[number]): number =>
    column.pieces
      .map((piece) => piece.text)
      .join('')
      .replace(/[^Α-ωΆ-ώA-Za-z]/gu, '').length;
  const title = columns.find((column) => lettered(column) >= 3) ?? columns[0]!;
  const titleDowns = title.pieces.map((piece) => piece.down);
  const top = Math.min(...titleDowns) - lineTolerance;
  const bottom = Math.max(...titleDowns) + lineTolerance;
  // A field beside the title, within its height but on none of its lines.
  const offset = columns.some(
    (column) =>
      column !== title &&
      column.pieces.some(
        (piece) =>
          piece.down >= top &&
          piece.down <= bottom &&
          titleDowns.every((down) => Math.abs(down - piece.down) > 1.5),
      ),
  );
  if (!offset) return joinLines(pieces);
  return [title, ...columns.filter((column) => column !== title)]
    .map((column) => joinLines(column.pieces))
    .join('\n');
}

/**
 * Classes stacked down a cell between rules, each column ruled at its own
 * height: the titles' column cut at its rules, the rooms' at theirs, & the
 * nth room set with the nth class. Read across instead, a room column's rule
 * can fall inside a title: "Διαχείριση Ειδικών" / "— — —" / "Αποβλήτων". Null
 * where the columns don't hold as many classes each.
 */
function ruledText(
  columns: { pieces: Placed[] }[],
  isRule: (piece: Placed) => boolean,
): string | null {
  const segmentsOf = (pieces: Placed[]): string[] => {
    const parts: Placed[][] = [[]];
    for (const piece of [...pieces].sort((a, b) => a.down - b.down)) {
      if (isRule(piece)) parts.push([]);
      else parts.at(-1)!.push(piece);
    }
    return parts.filter((part) => part.length > 0).map(joinLines);
  };
  const split = columns.map((column) => segmentsOf(column.pieces));
  const count = split[0]!.length;
  if (count < 2 || split.some((parts) => parts.length !== count)) return null;
  return Array.from({ length: count }, (_, i) => split.map((parts) => parts[i]).join('\n')).join(
    '\n— — —\n',
  );
}

// A blank line keeps classes set side by side apart in the cell's text.
const cellText = (pieces: Placed[]): string => sideBySide(pieces).map(classText).join('\n\n');

/** Which of a day's sub-columns a piece is in: the course, the room, or the kind. */
type SubColumn = 0 | 1 | 2;

const courseLabel = /^(μαθημα|μαθ\.?)$/u;
const roomLabel = /^(αιθουσα|αιθ\.?)$/u;

/**
 * The sub-columns a sheet sets under each day, labelled on a line of their
 * own ("ΜΑΘΗΜΑ", "ΑΙΘΟΥΣΑ"), with an unlabelled one after them for the kind
 * of class, Θ or Ε (Midwifery's). For each day that has them, a function
 * telling a piece's sub-column, & where the day's first sub-column starts;
 * null for a sheet without.
 */
function subColumns(
  labels: Placed[],
  columnOf: (piece: Placed) => number,
): { part: Map<number, (piece: Placed) => SubColumn>; start: Map<number, number> } | null {
  const centre = (piece: Placed): number => piece.across + piece.width / 2;
  const byDay = new Map<number, (piece: Placed) => SubColumn>();
  const start = new Map<number, number>();
  for (const course of labels.filter((piece) => courseLabel.test(fold(piece.text)))) {
    const day = columnOf(course);
    const room = labels.find(
      (piece) =>
        roomLabel.test(fold(piece.text)) &&
        columnOf(piece) === day &&
        centre(piece) > centre(course),
    );
    // Only a day of these two sub-columns & the kind's: a sheet that labels
    // more (Occupational Therapy's "Θ-Ε-ΑΠ", "ΟΜΑΔΑ") sets its cells out otherwise.
    const others = labels.filter(
      (piece) =>
        columnOf(piece) === day &&
        !courseLabel.test(fold(piece.text)) &&
        !roomLabel.test(fold(piece.text)),
    );
    if (day === 0 || !room || others.length) continue;
    const [c, r] = [centre(course), centre(room)];
    start.set(day, c - (r - c) / 2);
    byDay.set(day, (piece) => {
      const at = centre(piece);
      return at < (c + r) / 2 ? 0 : at < r + (r - c) / 2 ? 1 : 2;
    });
  }
  return byDay.size >= 3 ? { part: byDay, start } : null;
}

/**
 * A cell on a sheet with sub-columns: each class starts on the line of its
 * kind's mark, & its course, its room & teachers and its kind are read each
 * from its own sub-column, top to bottom. Read across instead, a teacher set
 * beside a course runs into its title ("ΑΝΑΤΟΜΙΑ Γ ΔΕΛΗΓΙΑΝΝΗ"), & two groups'
 * labs sharing an hour into one. The teachers, the names in capitals in the
 * room's sub-column, are marked italic, as a document that marks them so:
 * the course is before them & the room after. Classes are set apart by a
 * rule, "— — —".
 */
function subColumnCell(pieces: Placed[], part: (piece: Placed) => SubColumn): Inline {
  const marks = groupBy(
    pieces.filter((piece) => part(piece) === 2),
    (piece) => piece.down,
    lineTolerance,
  ).map((line) => Math.min(...line.map((piece) => piece.down)));
  const starts = marks.length > 1 ? marks : [0];
  const classes = starts.map((): Placed[][] => [[], [], []]);
  for (const piece of pieces) {
    // A class's lines go with the mark nearest them: a second group's mark
    // can sit half a line below its first line.
    const distances = starts.map((start) => Math.abs(piece.down - start));
    const nearest = marks.length > 1 ? distances.indexOf(Math.min(...distances)) : 0;
    classes[nearest]![part(piece)]!.push(piece);
  }
  const runs: Inline = [];
  for (const [course, room, kind] of classes) {
    const { places, teachers } = roomAndTeachers(joinLines(room!));
    // A stray full stop on a line of its own is no part of the title.
    const title = joinLines(course!)
      .split('\n')
      .filter((line) => /[\p{L}\d]/u.test(line))
      .join('\n');
    if (!title && !teachers.length && !places.length) continue;
    if (runs.length) runs.push({ text: '\n— — —\n' });
    runs.push({ text: title });
    if (teachers.length) runs.push({ text: '\n' }, { text: teachers.join(', '), italic: true });
    // A kind typed as the Latin E it looks like is the Greek Ε.
    const after = [...places, joinLines(kind!).replace(/E/g, 'Ε')].filter(Boolean);
    if (after.length) runs.push({ text: `\n${after.join('\n')}` });
  }
  return runs;
}

// A teacher's line in a room's sub-column: surnames in capitals, several by a
// slash, or a first name after ("ΗΛΙΑ ΕΙΡΗΝΗ", "ΙΩΑΝΝΟΥ /ΠΗΤΤΑ", "Χ’ΠΑΝΑΓΙΩΤΙΔΟΥ").
const capitalNames = /^\/?[Α-ΩΆ-ΏΪΫ’'-]{3,}(?:\s*\/?\s*[Α-ΩΆ-ΏΪΫ’'-]{3,})*\/?$/u;
// A room's code opening a teacher's line: "Μ1 ΙΩΑΝΝΟΥ /ΠΗΤΤΑ".
const roomCode = /^([Α-ΩA-Z]{1,3}\d{1,2})\s+(.+)$/u;

/** A room's sub-column split into its places & its teachers, in order. */
function roomAndTeachers(text: string): { places: string[]; teachers: string[] } {
  const places: string[] = [];
  const names: string[] = [];
  for (const line of text.split('\n').filter(Boolean)) {
    const coded = roomCode.exec(line);
    if (coded && capitalNames.test(coded[2]!)) {
      places.push(coded[1]!);
      names.push(coded[2]!);
    } else if (capitalNames.test(line)) names.push(line);
    // The end of a name the column was too narrow for: "Χ’ΠΑΝΑΓΙΩΤΙΔΟ" / "Υ".
    else if (names.length && /^[Α-ΩΆ-Ώ]{1,2}$/u.test(line)) names[names.length - 1] += line;
    // A room named over two lines ("Εργαστήριο" / "Ανατομικής") is one.
    else if (places.length && /\p{Ll}/u.test(places.at(-1)!) && /\p{Ll}/u.test(line))
      places[places.length - 1] = `${places.at(-1)!} ${line}`;
    else places.push(line);
  }
  // A name wrapped at its slash ("ΑΝΑΣΤΑΣΙΑΔΟΥ" / "/ΒΟΓΔΟΠΟΥΛΟΥ") is one list.
  const teachers = names.reduce<string[]>((list, name) => {
    const previous = list.at(-1);
    if (previous !== undefined && (previous.endsWith('/') || name.startsWith('/')))
      list[list.length - 1] = `${previous}${name}`.replace(/\s*\/\s*/gu, '/');
    else list.push(name.replace(/\s*\/\s*/gu, '/'));
    return list;
  }, []);
  return { places, teachers };
}

// Some grids give bare hours, on a 12-hour clock: "9 - 10", "12 - 1", "1 - 2".
const hourRange = /^(\d{1,2})\s*[-–]\s*(\d{1,2})$/;

// No class starts before 8 in the morning: a smaller hour is the afternoon's.
const fromHour = (hour: number): string =>
  `${String(hour < 8 ? hour + 12 : hour).padStart(2, '0')}:00`;

const pad = (time: string): string => time.replace('.', ':').replace(/^(\d):/, '0$1:');

const isTime = (text: string): boolean => timeOfDay.test(text) || hourRange.test(text.trim());

/** A box's extent on the page as read. */
interface PlacedBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function placedBox(
  box: PageBox,
  toPlaced: (x: number, y: number) => { across: number; down: number },
): PlacedBox {
  const a = toPlaced(box.x0, box.y0);
  const b = toPlaced(box.x1, box.y1);
  return {
    left: Math.min(a.across, b.across),
    right: Math.max(a.across, b.across),
    top: Math.min(a.down, b.down),
    bottom: Math.max(a.down, b.down),
  };
}

/**
 * Where a ruled grid's rows begin, & where the last one ends, from the rules
 * drawn across its time column; null for a grid that draws none, or whose
 * rules don't put each time in a row of its own.
 */
function rowRules(
  boxes: PlacedBox[],
  times: Placed[],
  rows: { down: number }[],
  typicalGap: number,
): number[] | null {
  if (times.length === 0) return null;
  const left = Math.min(...times.map((piece) => piece.across));
  const right = Math.max(...times.map((piece) => piece.across + piece.width));
  const middle = (left + right) / 2;
  // A rule is a thin box, drawn as a filled rectangle, across the times.
  const lines = groupBy(
    boxes
      .filter(
        (box) =>
          box.bottom - box.top <= 2 &&
          box.left <= middle &&
          box.right >= middle &&
          box.right - box.left >= right - left,
      )
      .map((box) => (box.top + box.bottom) / 2),
    (down) => down,
    lineTolerance,
  ).map((group) => group[0]!);

  const edges: number[] = [];
  for (const [index, row] of rows.entries()) {
    const above = lines.filter((down) => down < row.down).at(-1);
    const below = lines.find((down) => down > row.down);
    if (above === undefined || below === undefined) return null;
    // Two times in one row, or a row far taller than the rest: not this grid's rules.
    if (rows[index + 1] && rows[index + 1]!.down < below) return null;
    if (below - above > typicalGap * 3) return null;
    edges.push(above);
    if (index === rows.length - 1) edges.push(below);
  }
  return edges;
}

/**
 * Rebuilds a timetable grid from where its text sits on a PDF page, which the
 * text layer alone loses: the weekday names head the columns, the times down
 * the first column start the rows, & every other piece of text falls into the
 * cell its position puts it in. The result is a table with the weekday header
 * the grid parser reads, preceded by the lines above it (a title naming the
 * semester, say). A page with no such grid gives null & is read as text.
 *
 * A sheet that draws a box round each class, as tall as the hours it runs
 * (Informatics'), centres its text in the box, over the line between two
 * rows; by position alone the title falls in one row & the teacher & room in
 * the next. The boxes put a class's text back together, in the first row its
 * box covers, & the table records how many rows that is.
 */
export function gridBlocks(
  items: PositionedText[],
  boxes: PageBox[] = [],
  turned: PositionedText[] = [],
): Block[] | null {
  const oriented = orient(items.filter((item) => item.text.trim()));
  if (!oriented) return null;
  const { placed, headerDown, toPlaced } = oriented;

  const headerLine = placed
    .filter((piece) => Math.abs(piece.down - headerDown) <= lineTolerance)
    .sort((a, b) => a.across - b.across);
  const header = headerLine.filter((piece) => weekdayOf(piece.text) !== undefined);
  // Every label on the header line heads a column; one past the first day that
  // is not a day itself ("Αιθ" for the room) belongs to the day before it.
  const firstDay = headerLine.indexOf(header[0]!);
  const labels = headerLine.slice(firstDay);
  let day = 0;
  const owners = labels.map((label) => (weekdayOf(label.text) !== undefined ? ++day : day));
  const centres = labels.map((piece) => piece.across + piece.width / 2);
  const firstGap = (centres[1] ?? centres[0]! + 100) - centres[0]!;
  // Column edges sit halfway between neighbouring labels.
  const edges = [
    centres[0]! - firstGap / 2,
    ...centres.slice(1).map((centre, index) => (centre + centres[index]!) / 2),
  ];
  const columnOf = (piece: Placed): number => {
    const centre = piece.across + piece.width / 2;
    let column = 0;
    edges.forEach((edge, index) => {
      if (centre >= edge) column = owners[index]!;
    });
    return column; // 0 is the time column
  };

  const below = placed.filter((piece) => piece.down > headerDown + lineTolerance);

  // The time column's lines that hold a time start the rows.
  const anchors = groupBy(
    below.filter((piece) => columnOf(piece) === 0),
    (piece) => piece.down,
    lineTolerance,
  )
    .map((line) => ({
      down: line[0]!.down,
      text: line
        .sort((a, b) => a.across - b.across)
        .map((piece) => piece.text.trim())
        .join(' '),
    }))
    .filter((line) => isTime(line.text));
  // A time printed over two lines ("9:00-" above "10:00") is one row.
  const rowsAt: { down: number; text: string; top: number }[] = [];
  for (const anchor of anchors) {
    const previous = rowsAt.at(-1);
    const complete = (text: string): boolean => timeRange.test(text) || hourRange.test(text.trim());
    if (previous && !complete(previous.text) && anchor.down - previous.top < 14) {
      previous.text = `${previous.text} ${anchor.text}`;
      // A time over two lines centres on the middle of them.
      previous.down = (previous.top + anchor.down) / 2;
    } else rowsAt.push({ ...anchor, top: anchor.down });
  }
  if (rowsAt.length < 2) return null;

  const gaps = rowsAt.slice(1).map((row, index) => row.down - rowsAt[index]!.down);
  const typicalGap = gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)]!;
  // A time sits in the middle of its row, as does the cell's text beside it,
  // which may run above & below the time: rows split halfway between times.
  // A ruled sheet draws its rows, though, & may set the text at their top
  // (Midwifery's, three lines & four below the time): there the rules divide.
  const lead = typicalGap * 0.5;
  const ruled = rowRules(
    boxes.map((box) => placedBox(box, toPlaced)),
    below.filter((piece) => columnOf(piece) === 0 && isTime(piece.text.trim())),
    rowsAt,
    typicalGap,
  );
  // Rows of differing heights (Occupational Therapy's tall evening hours below
  // short ones) part halfway between their own times, each row's text being
  // centred on its time; half a typical row above each time would cut into
  // the taller.
  const uneven = Math.max(...gaps) > Math.min(...gaps) * 1.3;
  const halfway = (index: number): number => {
    const at = (row: number): number => rowsAt[row]!.down;
    if (index === 0) return at(0) - (at(1) - at(0)) / 2;
    if (index === rowsAt.length) return at(index - 1) + (at(index - 1) - at(index - 2)) / 2;
    return (at(index - 1) + at(index)) / 2;
  };
  const startOf = (index: number) =>
    ruled?.[index] ?? (uneven ? halfway(index) : rowsAt[index]!.down - lead);
  // Within a column, a line close to halfway goes with the row its text
  // block leaves room for: the boundary moves into the emptiest band near
  // halfway, "ΕΘ301 -" opening a tall cell kept from the short one above.
  const linesOf = new Map<number, number[]>();
  for (const piece of below) {
    const column = columnOf(piece);
    if (column > 0) linesOf.set(column, [...(linesOf.get(column) ?? []), piece.down]);
  }
  const startIn = (column: number, index: number): number => {
    if (ruled || !uneven || index === 0) return startOf(index);
    const top = rowsAt[index - 1]!.down;
    const bottom = rowsAt[index]!.down;
    const middle = halfway(index);
    const reach = (bottom - top) * 0.3;
    const [from, to] = [middle - reach, middle + reach];
    const stops = [
      top,
      ...(linesOf.get(column) ?? [])
        .filter((down) => down > top + lineTolerance && down < bottom - lineTolerance)
        .sort((a, b) => a - b),
      bottom,
    ];
    let best = { length: -1, at: middle };
    stops.slice(1).forEach((stop, at) => {
      const low = Math.max(stops[at]!, from);
      const high = Math.min(stop, to);
      if (high - low > best.length) best = { length: high - low, at: (low + high) / 2 };
    });
    return best.length > 0 ? best.at : middle;
  };
  const end =
    ruled?.at(-1) ?? (uneven ? halfway(rowsAt.length) : rowsAt.at(-1)!.down - lead + typicalGap);

  // On a 12-hour clock the hours run on through the afternoon & evening: a
  // second "8-9", below "7-8", is 20:00.
  let latest = 0;
  const hoursOf = (start: number, finish: number): [number, number] => {
    let from = Number(fromHour(start).slice(0, 2));
    while (from < latest && from + 12 < 24) from += 12;
    let to = Number(fromHour(finish).slice(0, 2));
    while (to <= from && to + 12 <= 24) to += 12;
    latest = from;
    return [from, to];
  };
  const clock = (hour: number): string => `${String(hour).padStart(2, '0')}:00`;

  const timeText = rowsAt.map((row, index) => {
    const hours = hourRange.exec(row.text.trim());
    if (hours) {
      const [from, to] = hoursOf(Number(hours[1]), Number(hours[2]));
      return `${clock(from)} - ${clock(to)}`;
    }
    const range = timeRange.exec(row.text);
    if (range) return `${pad(range[1]!)} - ${pad(range[2]!)}`;
    const start = timeOfDay.exec(row.text)?.[0];
    const next = rowsAt[index + 1] ? timeOfDay.exec(rowsAt[index + 1]!.text)?.[0] : undefined;
    return start && next ? `${pad(start)} - ${pad(next)}` : row.text;
  });

  // Labels for each day's sub-columns sit between the weekdays & the first row.
  const labelled = subColumns(
    below.filter(
      (piece) =>
        piece.down < rowsAt[0]!.down - lineTolerance && (ruled === null || piece.down < ruled[0]!),
    ),
    columnOf,
  );
  // The last sub-column must hold the kinds' marks, Θ or Ε, & little else: a
  // sheet labelled the same but setting its teachers under the course
  // (Mechanical Engineering's) is read as before.
  const lastColumn = labelled
    ? below.filter((piece) => {
        const centre = piece.across + piece.width / 2;
        let day = 0;
        labelled.start.forEach((start, index) => {
          if (centre >= start && index > day) day = index;
        });
        return (
          piece.down > rowsAt[0]!.down - lineTolerance && labelled.part.get(day)?.(piece) === 2
        );
      })
    : [];
  const kindMarks = lastColumn.filter((piece) => /^[ΘΕE]$/u.test(piece.text.trim()));
  const days =
    labelled && kindMarks.length >= 3 && kindMarks.length >= lastColumn.length * 0.8
      ? labelled
      : null;
  // A sheet with sub-columns sets its days apart where each day's first one
  // starts: halfway between the weekday names can fall in the day before's
  // last, narrow one (the kind's).
  const starts = days && days.start.size === header.length ? days.start : null;
  const dayOf = (piece: Placed): number => {
    if (!starts) return columnOf(piece);
    const centre = piece.across + piece.width / 2;
    let day = 0;
    starts.forEach((start, index) => {
      if (centre >= start && index > day) day = index;
    });
    return day;
  };

  // A class's box: about a column wide & most of a row tall at least, below
  // the header, over the times of the rows it covers. Smaller boxes behind
  // single lines, rules & the table's own background are none.
  const dayGaps = centres
    .slice(1)
    .map((centre, index) => centre - centres[index]!)
    .filter((gap) => gap > 0)
    .sort((a, b) => a - b);
  const columnWidth = dayGaps[Math.floor(dayGaps.length / 2)] ?? firstGap;
  const classBoxes = boxes
    .map((box) => {
      const a = toPlaced(box.x0, box.y0);
      const b = toPlaced(box.x1, box.y1);
      const left = Math.min(a.across, b.across);
      const right = Math.max(a.across, b.across);
      const top = Math.min(a.down, b.down);
      const bottom = Math.max(a.down, b.down);
      const covered = rowsAt.flatMap((row, index) =>
        row.down >= top && row.down <= bottom ? [index] : [],
      );
      const column = dayOf({ text: '', across: left, down: top, width: right - left });
      return { left, right, top, bottom, column, first: covered[0], last: covered.at(-1) };
    })
    .filter(
      (box) =>
        box.first !== undefined &&
        box.column > 0 &&
        box.top > headerDown &&
        box.right - box.left >= columnWidth * 0.5 &&
        box.right - box.left <= columnWidth * 1.3 &&
        box.bottom - box.top >= typicalGap * 0.6 &&
        box.last! - box.first < 6,
    );
  // The tallest box a piece sits in, in its own column.
  const boxOf = (piece: Placed, column: number) =>
    classBoxes
      .filter((box) => {
        const centre = piece.across + piece.width / 2;
        return (
          box.column === column &&
          centre >= box.left &&
          centre <= box.right &&
          piece.down >= box.top &&
          piece.down <= box.bottom
        );
      })
      .sort((a, b) => b.last! - b.first! - (a.last! - a.first!))[0];
  const spans = new Map<string, { row: number; col: number; rows: number; cols: number }>();

  const cells: Placed[][][] = rowsAt.map(() => header.map(() => []));
  // Lines of column labels only, three or more, under the weekday names: not
  // a line of rooms that happens to repeat "ΑΙΘ" in "(ΑΙΘ: 5)".
  const labelLines = groupBy(
    below.filter((piece) => columnOf(piece) > 0),
    (piece) => piece.down,
    lineTolerance,
  )
    .filter((line) => line.length >= 3 && line.every((piece) => columnLabel.test(fold(piece.text))))
    .map((line) => line[0]!.down);
  const after: Placed[] = [];
  // What each box holds, & the row each piece's position alone puts it in.
  const inBox = new Map<(typeof classBoxes)[number], { piece: Placed; row: number }[]>();
  for (const piece of below) {
    const column = dayOf(piece);
    if (piece.down >= end) {
      after.push(piece);
      continue;
    }
    if (column === 0) continue;
    // Above the first time sit the first row's upper lines, or labels some
    // grids put under the weekday names ("ΜΑΘΗΜΑ", "ΑΙΘ.").
    // A line of such labels can fall below where the first row is taken to
    // start, when rows differ in height (Occupational Therapy's).
    if (
      columnLabel.test(fold(piece.text)) &&
      (piece.down < startOf(0) ||
        labelLines.some((down) => Math.abs(down - piece.down) <= lineTolerance))
    )
      continue;
    let row = 0;
    rowsAt.forEach((_, index) => {
      if (piece.down >= startIn(column, index)) row = index;
    });
    const box = boxOf(piece, column);
    if (box) inBox.set(box, [...(inBox.get(box) ?? []), { piece, row }]);
    else cells[row]![column - 1]!.push(piece);
  }

  for (const [box, held] of inBox) {
    // A sheet that prints a class again in every hour of its box (ECE's)
    // has the same text in each row: once is the class.
    const byRow = new Map<number, Placed[]>();
    for (const { piece, row } of held) byRow.set(row, [...(byRow.get(row) ?? []), piece]);
    const texts = new Set([...byRow.values()].map((pieces) => cellText(pieces)));
    const pieces =
      byRow.size > 1 && texts.size === 1
        ? byRow.get(Math.min(...byRow.keys()))!
        : held.map(({ piece }) => piece);
    cells[box.first!]![box.column - 1]!.push(...pieces);
    // Row 0 of the table is the header the parser looks for.
    if (box.last! > box.first!) {
      spans.set(`${box.first}:${box.column}`, {
        row: box.first! + 1,
        col: box.column,
        rows: box.last! - box.first! + 1,
        cols: 1,
      });
    }
  }

  // A label set sideways in a day's column blocks the day out ("ΕΘ304Ε -
  // ΚΛΙΝΙΚΗ ΑΣΚΗΣΗ Ι", a day of clinical practice): it holds every hour up &
  // down from where it is printed, until another class or the table's edge.
  for (const label of turned) {
    const at = toPlaced(label.x, label.y);
    const piece: Placed = { text: label.text, across: at.across, down: at.down, width: 0 };
    const column = dayOf(piece);
    if (column === 0 || piece.down < startOf(0) || piece.down >= end) continue;
    let row = 0;
    rowsAt.forEach((_, index) => {
      if (piece.down >= startOf(index)) row = index;
    });
    const free = (index: number): boolean => cells[index]![column - 1]!.length === 0;
    if (!free(row)) continue;
    let first = row;
    while (first > 0 && free(first - 1)) first -= 1;
    let last = row;
    while (last < rowsAt.length - 1 && free(last + 1)) last += 1;
    cells[first]![column - 1]!.push(piece);
    if (last > first) {
      spans.set(`${first}:${column}`, {
        row: first + 1,
        col: column,
        rows: last - first + 1,
        cols: 1,
      });
    }
  }

  const asInline = (text: string): Inline => (text ? [{ text }] : []);
  const inlineOf = (cell: Placed[], day: number): Inline => {
    const part = days?.part.get(day);
    return part ? subColumnCell(cell, part) : asInline(cellText(cell));
  };
  const table: Block = {
    type: 'table',
    header: null,
    rows: [
      [asInline('ΩΡΑ'), ...header.map((piece) => asInline(piece.text.trim()))],
      ...cells.map((row, index) => [
        asInline(timeText[index]!),
        ...row.map((cell, column) => inlineOf(cell, column + 1)),
      ]),
    ],
    ...(spans.size ? { spans: [...spans.values()] } : {}),
  };

  const above = placed.filter((piece) => piece.down < headerDown - lineTolerance);
  const paragraphs = (pieces: Placed[]): Block[] =>
    joinLines(pieces)
      .split('\n')
      .filter(Boolean)
      .map((text) => ({ type: 'paragraph', content: [{ text }] }));

  return [...paragraphs(above), table, ...paragraphs(after)];
}

/**
 * Joins pieces of one word that a generator split ("Αλυσίδα" "ς"), so the
 * whole word falls in one column: pieces on a line that touch, with no space
 * at the edge between them.
 */
function mergeTouching(pieces: Placed[]): Placed[] {
  const merged: Placed[] = [];
  for (const line of groupBy(pieces, (piece) => piece.down, lineTolerance)) {
    let previous: Placed | undefined;
    for (const piece of line.sort((a, b) => a.across - b.across)) {
      const gap = previous ? piece.across - (previous.across + previous.width) : Infinity;
      if (previous && gap < 1 && !/\s$/.test(previous.text) && !/^\s/.test(piece.text)) {
        previous.text += piece.text;
        previous.width = piece.across + piece.width - previous.across;
      } else {
        previous = { ...piece };
        merged.push(previous);
      }
    }
  }
  return merged;
}

/** Whether three weekday names or more sit side by side on one line. */
function hasWeekdayRow(placed: Placed[]): boolean {
  const days = placed.filter((piece) => weekdayOf(piece.text) !== undefined);
  return groupBy(days, (piece) => piece.down, lineTolerance).some(
    (line) => new Set(line.map((piece) => weekdayOf(piece.text))).size >= 3,
  );
}

// Column headings a schedule set out as a list uses, matched against a
// heading's folded text.
const listHeading =
  /^(εξαμ|ημερα|ημερομην|ημ\/νια|ωρα|ωρες|κυμα|μαθημα|τιτλος|καθηγητ|διδασκ|εισηγητ|εξεταστ|επιτηρητ|αιθουσ|τροπος|ατομα|χωρητικ|αρ\.?\s?επιτ|δηλ)/u;

// The columns a list must have: what is held, when in the day & on which day.
const courseHeading = /^(μαθημα|τιτλος)/u;
const timeHeading = /^(ωρ|κυμα)/u;
const dayHeading = /^(ημερα|ημερομην|ημ\/νια)/u;

// Columns whose cells are often merged over many rows, their text centred.
const spanning = /^(εξαμ|ημερα|ημερομην|ημ\/νια)/u;

/**
 * Rebuilds a schedule set out as a list — a heading row such as ΕΞΑΜΗΝΟ ·
 * ΗΜΕΡΑ · ΩΡΑ · ΜΑΘΗΜΑ · ΚΑΘΗΓΗΤΗΣ · ΑΙΘΟΥΣΑ, then a row per class or exam —
 * from where its text sits. Each time in the time column starts a row; other
 * text joins the row it sits nearest. A day or semester written once in a cell
 * merged over several rows goes to every row it is the nearest of its column
 * to. Upright pages only; a page with no such heading row gives null.
 */
/** The columns a list's heading row set out, kept for the pages it runs on to. */
export type ListLayout = Placed[];

export function listBlocks(
  items: PositionedText[],
  carried?: ListLayout,
): { blocks: Block[]; layout: ListLayout } | null {
  const placed = mergeTouching(
    items
      .filter((item) => item.text.trim())
      .map((item) => ({ text: item.text, across: item.x, down: -item.y, width: item.width })),
  );

  // A page headed by weekday names side by side is a grid, not a list.
  if (orient(items.filter((item) => item.text.trim())) && hasWeekdayRow(placed)) return null;

  // The heading row; its cells may sit at slightly different heights.
  const headings = placed.filter(
    (piece) => piece.text.trim().length <= 25 && listHeading.test(fold(piece.text)),
  );
  const line = groupBy(headings, (piece) => piece.down, 15)
    .filter((group) => group.some((piece) => courseHeading.test(fold(piece.text))))
    .filter((group) => group.some((piece) => timeHeading.test(fold(piece.text))))
    .filter((group) => group.some((piece) => dayHeading.test(fold(piece.text))))
    .sort((a, b) => b.length - a.length)[0];
  // A page that goes on with the list from the page before needn't repeat
  // the heading: its columns are where they were.
  const found = line && line.length >= 3 ? [...line].sort((a, b) => a.across - b.across) : null;
  if (!found && !carried) return null;
  const labels = found ?? carried!;
  const centres = labels.map((piece) => piece.across + piece.width / 2);
  const edges = centres.slice(1).map((centre, index) => (centre + centres[index]!) / 2);
  const columnOf = (piece: Placed): number => {
    const centre = piece.across + piece.width / 2;
    return edges.filter((edge) => centre >= edge).length;
  };
  const timeColumn = labels.findIndex((piece) => timeHeading.test(fold(piece.text)));
  const headingTop = found ? Math.min(...found.map((piece) => piece.down)) : -Infinity;
  const headingBottom = found ? Math.max(...found.map((piece) => piece.down)) : -Infinity;

  const below = placed.filter((piece) => piece.down > headingBottom + lineTolerance);
  const rowsAt = groupBy(
    below.filter((piece) => columnOf(piece) === timeColumn),
    (piece) => piece.down,
    lineTolerance,
  )
    .filter((group) => timeOfDay.test(joinLines(group)))
    .map((group) => group[0]!.down);
  if (rowsAt.length < 2) return null;

  const gaps = rowsAt.slice(1).map((down, index) => down - rowsAt[index]!);
  const widest = Math.max(...gaps);
  const nearestRow = (down: number): number =>
    rowsAt.reduce(
      (best, at, index) => (Math.abs(at - down) < Math.abs(rowsAt[best]! - down) ? index : best),
      0,
    );

  const cells: Placed[][][] = rowsAt.map(() => labels.map(() => []));
  const merged: Placed[][] = labels.map(() => []);
  const after: Placed[] = [];
  const before: Placed[] = [];
  for (const piece of below) {
    // On a page that runs on without a heading, text well above the first
    // row is the page's own title.
    if (piece.down < rowsAt[0]! - widest) {
      before.push(piece);
      continue;
    }
    // Text well past the last row is a footnote or a signature.
    if (piece.down > rowsAt.at(-1)! + widest) {
      after.push(piece);
      continue;
    }
    const column = columnOf(piece);
    if (spanning.test(fold(labels[column]!.text))) merged[column]!.push(piece);
    else cells[nearestRow(piece.down)]![column]!.push(piece);
  }
  // A merged cell's text need not sit at the middle of the rows it spans. It
  // does sit within one of them; & within a day (or a date) the times run
  // forward, so where they run back is where the next cell begins.
  const minutes = cells.map((row) => {
    const time = /(\d{1,2})[:.](\d{2})/.exec(joinLines(row[timeColumn]!));
    return time ? Number(time[1]) * 60 + Number(time[2]) : undefined;
  });
  const runsBack = (row: number): boolean =>
    row > 0 && minutes[row] !== undefined && minutes[row - 1] !== undefined
      ? minutes[row] <= minutes[row - 1]!
      : false;
  const rowOf = (down: number): number => {
    let row = 0;
    rowsAt.forEach((at, index) => {
      if (index > 0 && down >= (rowsAt[index - 1]! + at) / 2) row = index;
    });
    return row;
  };
  const semesterColumn = labels.findIndex((piece) => /^εξαμ/u.test(fold(piece.text)));
  const dayColumn = labels.findIndex((piece) => /^ημερα$/u.test(fold(piece.text)));
  merged.forEach((pieces, column) => {
    if (column === semesterColumn && dayColumn >= 0) return; // read from the days below
    const anchored = groupBy(pieces, (piece) => piece.down, 14)
      .map((group) => ({ row: rowOf(group[0]!.down), pieces: group }))
      .sort((a, b) => a.row - b.row);
    if (anchored.length === 0) return;
    const firstBack = (from: number, to: number): number | undefined => {
      for (let row = from + 1; row <= to; row++) if (runsBack(row)) return row;
      return undefined;
    };
    // Rows before the first label, up to where the times run back, carry on
    // the page before's.
    const lead = firstBack(-1, anchored[0]!.row) ?? 0;
    anchored.forEach((label, index) => {
      const next = anchored[index + 1];
      const start =
        index === 0 ? lead : (firstBack(anchored[index - 1]!.row, label.row) ?? label.row);
      const end = next ? (firstBack(label.row, next.row) ?? next.row) : rowsAt.length;
      for (let row = start; row < end; row++) cells[row]![column] = label.pieces;
    });
  });

  // A semester's rows run through the week once: where the days run back to
  // its start, the next semester begins. An earlier hour of the same day may
  // also mark one, or only parallel classes; it is counted on only when the
  // days alone don't account for every semester named on the page.
  if (semesterColumn >= 0 && dayColumn >= 0) {
    const days = cells.map((row) => weekdayOf(joinLines(row[dayColumn]!).split('\n')[0] ?? ''));
    const back = (row: number, sameDayToo: boolean): boolean => {
      const day = days[row];
      const before = days[row - 1];
      if (row === 0 || day === undefined || before === undefined) return false;
      return day < before || (sameDayToo && day === before && runsBack(row));
    };
    const semesterLabels = groupBy(merged[semesterColumn]!, (piece) => piece.down, 14);
    const fits = (starts: number[]) => {
      const offset = starts.length - semesterLabels.length;
      return offset === 0 || offset === 1;
    };
    const rows = rowsAt.map((_, row) => row);
    const strong = [0, ...rows.filter((row) => back(row, false))];
    const weak = [0, ...rows.filter((row) => back(row, true))];
    const starts = fits(strong) ? strong : fits(weak) ? weak : null;
    if (starts) {
      // Rows above the page's first label continue the semester of the page before.
      const offset = starts.length - semesterLabels.length;
      starts.forEach((start, run) => {
        const end = starts[run + 1] ?? rowsAt.length;
        const label = run - offset >= 0 ? semesterLabels[run - offset]! : [];
        for (let row = start; row < end; row++) cells[row]![semesterColumn] = label;
      });
    } else if (semesterLabels.length) {
      rowsAt.forEach((at, row) => {
        cells[row]![semesterColumn] = semesterLabels.reduce((best, group) =>
          Math.abs(group[0]!.down - at) < Math.abs(best[0]!.down - at) ? group : best,
        );
      });
    }
  }

  const asInline = (text: string): Inline => (text ? [{ text }] : []);
  const table: Block = {
    type: 'table',
    header: null,
    rows: [
      labels.map((piece) => asInline(piece.text.trim())),
      ...cells.map((row) => row.map((cell) => asInline(joinLines(cell).replace(/\n/g, ' ')))),
    ],
  };
  const above = [...placed.filter((piece) => piece.down < headingTop - lineTolerance), ...before];
  const paragraphs = (pieces: Placed[]): Block[] =>
    joinLines(pieces)
      .split('\n')
      .filter(Boolean)
      .map((text) => ({ type: 'paragraph', content: [{ text }] }));
  return { blocks: [...paragraphs(above), table, ...paragraphs(after)], layout: labels };
}
