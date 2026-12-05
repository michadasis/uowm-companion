// Writes src/greek/names.ts: how each teacher's names are spelt on their
// department's own site, for the names the schedules write in capitals
// ("ΖΑΡΑΛΗΣ" -> "Ζαραλής"). Every name in the timetables & exam
// schedules is searched for on its department's WordPress site, whose search
// ignores accents; the spelling the site uses most is kept. Run again when
// the teachers change:
//
//   npx tsx scripts/staff-names.ts [department ids]

import { writeFileSync } from 'node:fs';

import { keyOf } from '../src/greek/fold.js';
import { departments } from '../src/registry/departments.js';
import type { Department } from '../src/registry/index.js';
import { fetchSchedule } from '../src/schedules/fetch.js';

interface Item {
  teacher?: string;
  examiners?: string[];
}

async function json(url: string): Promise<unknown> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/**
 * The Greek words of a department's teachers, three letters or more, by key.
 * The schedules are read by this code as it is now, not the live API, so a
 * change to how teachers are read (codes written out by a key) is seen here
 * before it is deployed.
 */
async function teacherWords(department: Department): Promise<Map<string, string>> {
  const words = new Map<string, string>();
  for (const kind of ['timetable', 'exams'] as const) {
    const schedule = await fetchSchedule(department, kind).catch(() => null);
    const items: Item[] = [...(schedule?.classes ?? []), ...(schedule?.exams ?? [])];
    for (const name of items.flatMap((item) => [item.teacher ?? '', ...(item.examiners ?? [])])) {
      for (const word of name.match(/[Α-ΩΆ-ΏΪΫα-ωά-ώϊϋΐΰ]{3,}/gu) ?? [])
        words.set(keyOf(word), word);
    }
  }
  return words;
}

const accented = (word: string): boolean => /[άέήίόύώΐΰΆΈΉΊΌΎΏ]/u.test(word);
const strip = (html: string): string =>
  html.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ');

/** A page's text, or nothing when it can't be read. */
async function page(url: string): Promise<string> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
}

// Sites with no WordPress search, read whole instead: the page listing the
// department's people.
const peoplePages: Record<string, string[]> = {
  cs: ['https://cs.uowm.gr/el/people/'],
};

/** The spellings a department's site gives a word, counted. */
async function spellingsOnSite(
  site: string,
  word: string,
  people: string[],
): Promise<Map<string, number>> {
  const key = keyOf(word);
  const counts = new Map<string, number>();
  const count = (text: string) => {
    for (const found of strip(text).match(/\p{L}+/gu) ?? []) {
      // A name, as a name is written: a capital, then lowercase.
      if (keyOf(found) === key && /^\p{Lu}\p{Ll}+$/u.test(found) && accented(found))
        counts.set(found, (counts.get(found) ?? 0) + 1);
    }
  };
  for (const text of people) count(text);
  const search = encodeURIComponent(word);
  const hits = (await json(`${site}/wp-json/wp/v2/search?search=${search}&per_page=20`)) as
    { title?: string; url?: string }[] | null;
  for (const hit of Array.isArray(hits) ? hits : []) count(hit.title ?? '');
  let readable = false;
  for (const type of ['pages', 'posts']) {
    const posts = (await json(
      `${site}/wp-json/wp/v2/${type}?search=${search}&per_page=10&_fields=title,content`,
    )) as { title?: { rendered?: string }; content?: { rendered?: string } }[] | null;
    if (!Array.isArray(posts)) continue;
    readable = true;
    for (const post of posts)
      count(`${post.title?.rendered ?? ''} ${post.content?.rendered ?? ''}`);
  }
  // A site that answers the search but keeps its posts' text from the API
  // (Management Science & Technology's): the pages found are read as pages.
  if (!readable && Array.isArray(hits)) {
    for (const hit of hits.slice(0, 5)) if (hit.url) count(await page(hit.url));
  }
  return counts;
}

// Only these departments, when named, added to the names already found:
//   npx tsx scripts/staff-names.ts mst cs
const only = process.argv.slice(2);
const path = 'src/greek/names.ts';

const found = new Map<string, Map<string, number>>();
if (only.length) {
  const { knownNames } = await import('../src/greek/names.js');
  for (const name of knownNames) found.set(keyOf(name), new Map([[name, 1]]));
}
for (const department of departments.filter((d) => !only.length || only.includes(d.id))) {
  const words = await teacherWords(department);
  const people = await Promise.all((peoplePages[department.id] ?? []).map(page));
  for (const word of words.values()) {
    const counts = await spellingsOnSite(department.website, word, people);
    if (!counts.size) continue;
    // What this run finds replaces what an earlier one did.
    found.set(keyOf(word), counts);
  }
  console.log(`${department.id}: ${words.size} words`);
}

const names = [...found.values()]
  .map((tally) => [...tally].sort((a, b) => b[1] - a[1])[0]![0])
  .sort((a, b) => a.localeCompare(b, 'el'));

writeFileSync(
  path,
  `// Generated by scripts/staff-names.ts: teachers' names as their
// departments' sites spell them.
export const knownNames: readonly string[] = [
${names.map((name) => `  '${name}',`).join('\n')}
];
`,
);
console.log(`Wrote ${names.length} names to ${path}`);
