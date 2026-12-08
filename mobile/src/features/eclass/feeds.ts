/**
 * Readers for the two feeds eClass gives each student: the personal calendar
 * (iCalendar) & each course's announcements (RSS). Both are read on the phone
 * from links that carry the student's own token, so they need no sign-in.
 */

export type DeadlineKind = 'deadline' | 'course' | 'personal' | 'other';

export interface EclassEvent {
  kind: DeadlineKind;
  /** The course's title, as eClass writes it before the colon. */
  course: string | null;
  title: string;
  /** When it is due or held; null for an assignment with no deadline set. */
  at: Date | null;
}

export interface EclassAnnouncement {
  id: string;
  course: string;
  courseCode: string;
  title: string;
  date: Date | null;
  /** The announcement's text, its HTML reduced to paragraphs. */
  paragraphs: string[];
  url: string;
}

/** Unfolds an iCalendar's long lines & reads a property's value, its escapes undone. */
function icsValue(event: string, name: string): string | null {
  const match = new RegExp(`^${name}(?:;[^:\\r\\n]*)?:(.*)$`, 'm').exec(event);
  if (!match) return null;
  return match[1]!
    .replace(/\\n/gi, '\n')
    .replace(/\\([,;\\])/g, '$1')
    .trim();
}

/** "20261208T222136", in Greek time as eClass writes it, or a date with no time. */
function icsDate(value: string): Date | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value);
  if (!match) return null;
  const [, y, mo, d, h = '00', mi = '00', s = '00', utc] = match;
  return utc
    ? new Date(Date.UTC(+y!, +mo! - 1, +d!, +h, +mi, +s))
    : new Date(+y!, +mo! - 1, +d!, +h, +mi, +s);
}

/**
 * The events of the personal calendar. eClass dates an assignment that has
 * no deadline at the moment the feed is made — to the second, unlike any real
 * deadline — so one dated within a minute of `fetchedAt` has none.
 */
export function parseCalendar(ics: string, fetchedAt: Date): EclassEvent[] {
  const unfolded = ics.replace(/\r?\n[ \t]/g, '');
  return unfolded
    .split('BEGIN:VEVENT')
    .slice(1)
    .map((block) => block.split('END:VEVENT')[0]!)
    .map((block) => {
      // The alarm inside an event has a DESCRIPTION of its own; read the event's.
      const event = block.split('BEGIN:VALARM')[0]!;
      const summary = icsValue(event, 'SUMMARY') ?? '';
      const tag = /^\[([A-Z]+)\]\s*/.exec(summary);
      const rest = tag ? summary.slice(tag[0].length) : summary;
      const colon = rest.indexOf(': ');
      const start = icsValue(event, 'DTSTART');
      let at = start ? icsDate(start) : null;
      if (at && Math.abs(at.getTime() - fetchedAt.getTime()) < 60_000 && at.getSeconds() !== 0) {
        at = null;
      }
      const kind: DeadlineKind =
        tag?.[1] === 'DEADLINE'
          ? 'deadline'
          : tag?.[1] === 'COURSE'
            ? 'course'
            : tag?.[1] === 'PERSONAL'
              ? 'personal'
              : 'other';
      return {
        kind,
        course: colon > 0 ? rest.slice(0, colon).trim() : null,
        title: colon > 0 ? rest.slice(colon + 2).trim() : rest.trim(),
        at,
      };
    });
}

/** What is still ahead, soonest first; those with no date after them. */
export function upcoming(events: EclassEvent[], now: Date): EclassEvent[] {
  const dated = events
    .filter((event) => event.at && event.at.getTime() >= now.getTime())
    .sort((a, b) => a.at!.getTime() - b.at!.getTime());
  return dated;
}

const entities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  laquo: '«',
  raquo: '»',
  rsquo: '’',
  lsquo: '‘',
  hellip: '…',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const value =
        code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : +code.slice(1);
      return Number.isFinite(value) ? String.fromCodePoint(value) : whole;
    }
    return entities[code.toLowerCase()] ?? whole;
  });
}

/** An announcement's HTML as paragraphs of plain text: what a reader needs of eClass's editor. */
export function htmlParagraphs(html: string): string[] {
  const text = decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, '\n\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, ''),
  );
  return text
    .split(/\n\s*\n/)
    .map((paragraph) =>
      paragraph
        .split('\n')
        .map((line) => line.replace(/[ \t ]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n'),
    )
    .filter(Boolean);
}

function tagText(item: string, tag: string): string {
  const match = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(item);
  if (!match) return '';
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(match[1]!);
  return cdata ? cdata[1]! : decodeEntities(match[1]!);
}

/** A course's announcements, from its feed. */
export function parseAnnouncements(
  xml: string,
  course: { code: string; title: string },
): EclassAnnouncement[] {
  return xml
    .split(/<item>/)
    .slice(1)
    .map((item) => {
      const url = tagText(item, 'link').trim();
      const guid = tagText(item, 'guid').trim();
      const date = new Date(tagText(item, 'pubDate'));
      return {
        id: `eclass:${course.code}:${/an_id=(\d+)/.exec(url)?.[1] ?? guid}`,
        course: course.title,
        courseCode: course.code,
        title: decodeEntities(tagText(item, 'title')).trim(),
        date: Number.isNaN(date.getTime()) ? null : date,
        paragraphs: htmlParagraphs(tagText(item, 'description')),
        url,
      };
    });
}
