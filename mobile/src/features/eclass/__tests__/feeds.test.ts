import { htmlParagraphs, parseAnnouncements, parseCalendar, upcoming } from '../feeds';
import { calendarUrl, cleanTitle, feedUrl, parseLink } from '../link';

// As eClass writes its personal calendar: the event's own description, then
// an alarm with one of its own; a deadline-less assignment dated to the
// second the feed was made.
const ics = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT',
  'DTSTART:20261208T222136',
  'DURATION:PT00H00M00S',
  'SUMMARY:[DEADLINE] ΔΙΑΚΡΙΤΑ ΜΑΘΗΜΑΤΙΚΑ: Quiz 1',
  'DESCRIPTION:',
  'BEGIN:VALARM',
  'TRIGGER:-PT24H',
  'DESCRIPTION:DEADLINE REMINDER for ΔΙΑΚΡΙΤΑ ΜΑΘΗΜΑΤΙΚΑ: Quiz 1',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20261215T235900',
  'SUMMARY:[DEADLINE] Πιθανότητες-Στατιστική: 2η Εργασία 2026-27, μέρος',
  '  Β',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20261210T100000',
  'SUMMARY:[COURSE] Γραμμική Άλγεβρα Π-Β-04 (CS149): Εξέταση προόδου',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('parseCalendar', () => {
  const fetchedAt = new Date(2026, 11, 8, 22, 21, 36, 400);
  const events = parseCalendar(ics, fetchedAt);

  it('reads the kind, the course & the title, a folded line joined again', () => {
    expect(events[1]).toEqual({
      kind: 'deadline',
      course: 'Πιθανότητες-Στατιστική',
      title: '2η Εργασία 2026-27, μέρος Β',
      at: new Date(2026, 11, 15, 23, 59),
    });
    expect(events[2]).toMatchObject({ kind: 'course', course: 'Γραμμική Άλγεβρα Π-Β-04 (CS149)' });
  });

  it('takes an assignment dated to the moment the feed was made as having no deadline', () => {
    expect(events[0]).toMatchObject({ title: 'Quiz 1', at: null });
  });

  it('lists what is ahead, soonest first', () => {
    expect(upcoming(events, fetchedAt).map((e) => e.title)).toEqual([
      'Εξέταση προόδου',
      '2η Εργασία 2026-27, μέρος Β',
    ]);
  });
});

describe('parseAnnouncements', () => {
  const rss = `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel>
<title>Ανακοινώσεις μαθήματος Φυσική</title>
<item><title>Αλλαγή αίθουσας &amp; ώρας</title>
<link>https://eclass.uowm.gr/modules/announcements/index.php?an_id=4711&amp;course=CS201</link>
<description>&lt;p&gt;Το μάθημα της &lt;b&gt;Πέμπτης&lt;/b&gt; θα γίνει στο Β1.&lt;/p&gt;&lt;p&gt;&amp;nbsp;&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Ώρα 11:00&lt;/li&gt;&lt;/ul&gt;</description>
<pubDate>Thu, 03 Dec 2026 15:21:40 +0300</pubDate><guid isPermaLink="false">2026-12-034711</guid></item>
</channel></rss>`;

  it('reads each item, its HTML as paragraphs', () => {
    expect(parseAnnouncements(rss, { code: 'CS201', title: 'Φυσική' })).toEqual([
      {
        id: 'eclass:CS201:4711',
        course: 'Φυσική',
        courseCode: 'CS201',
        title: 'Αλλαγή αίθουσας & ώρας',
        date: new Date('2026-12-03T12:21:40Z'),
        paragraphs: ['Το μάθημα της Πέμπτης θα γίνει στο Β1.', '• Ώρα 11:00'],
        url: 'https://eclass.uowm.gr/modules/announcements/index.php?an_id=4711&course=CS201',
      },
    ]);
  });

  it('keeps line breaks within a paragraph & drops empty ones', () => {
    expect(htmlParagraphs('<div>Α<br>Β</div><div>&nbsp;</div><p>Γ &laquo;Δ&raquo;</p>')).toEqual([
      'Α\nΒ',
      'Γ «Δ»',
    ]);
  });
});

describe('the link', () => {
  const token = 'a'.repeat(40);

  it('keeps courses with a readable code, titles without eClass’s bracketed codes', () => {
    const link = parseLink({
      uid: '1234',
      calendarToken: token,
      courses: [
        { code: 'CS204', title: 'Γραμμική Άλγεβρα Π-Β-04 (CS149) (CS149)', feedToken: token },
        { code: 'CS221', title: 'Μαθηματική Ανάλυση ΙΙ (Υποχρεωτικό (Π-Β-03))', feedToken: 'x' },
        { code: '../x', title: 'Κακό' },
      ],
    });
    expect(link?.courses).toEqual([
      { code: 'CS204', title: 'Γραμμική Άλγεβρα Π-Β-04', feedToken: token },
      { code: 'CS221', title: 'Μαθηματική Ανάλυση ΙΙ', feedToken: null },
    ]);
    expect(calendarUrl(link!)).toBe(
      `https://eclass.uowm.gr/main/personal_calendar/icalendar.php?uid=1234&token=${token}`,
    );
    expect(feedUrl(link!, link!.courses[0]!)).toBe(
      `https://eclass.uowm.gr/modules/announcements/rss.php?c=CS204&uid=1234&token=${token}`,
    );
    expect(feedUrl(link!, link!.courses[1]!)).toBeNull();
  });

  it('turns down what isn’t a link', () => {
    expect(parseLink({ uid: null, courses: [] })).toBeNull();
    expect(parseLink('nope')).toBeNull();
    expect(cleanTitle('Φυσική')).toBe('Φυσική');
  });
});
