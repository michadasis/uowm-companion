import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

/** eClass's address; every link the app keeps is on it. */
export const eclassOrigin = 'https://eclass.uowm.gr';

export interface EclassCourse {
  code: string;
  title: string;
  /** The token of the course's announcements feed, the student's own. */
  feedToken: string | null;
}

/**
 * What the app keeps of an eClass sign-in: the student's id & the tokens of
 * their feeds, which eClass hands each student so a feed can be read without
 * signing in. No password & no session — a token opens only its own feed.
 */
export interface EclassLink {
  uid: string;
  calendarToken: string | null;
  courses: EclassCourse[];
  linkedAt: number;
}

// The tokens open the student's feeds, so they live in the device keychain.
const LINK_KEY = 'eclass_link';

interface EclassLinkState {
  link: EclassLink | null;
  hydrated: boolean;
  save: (link: EclassLink) => Promise<void>;
  forget: () => Promise<void>;
}

export const useEclassLink = create<EclassLinkState>((set) => ({
  link: null,
  hydrated: false,
  save: async (link) => {
    try {
      await SecureStore.setItemAsync(LINK_KEY, JSON.stringify(link));
    } catch {
      // A keychain write can fail; keep the link in memory for this session.
    }
    set({ link });
  },
  forget: async () => {
    try {
      await SecureStore.deleteItemAsync(LINK_KEY);
    } catch {
      // The in-memory link is cleared regardless.
    }
    set({ link: null });
  },
}));

/** Reads the saved link once on launch, & in the background check. */
export async function hydrateEclassLink(): Promise<EclassLink | null> {
  if (useEclassLink.getState().hydrated) return useEclassLink.getState().link;
  let link: EclassLink | null = null;
  try {
    const saved = await SecureStore.getItemAsync(LINK_KEY);
    link = saved ? parseLink(JSON.parse(saved)) : null;
  } catch {
    link = null;
  }
  useEclassLink.setState({ link, hydrated: true });
  return link;
}

/**
 * A course's title without the codes eClass adds in brackets at its end:
 * "Γραμμική Άλγεβρα Π-Β-04 (CS149) (CS149)" -> "Γραμμική Άλγεβρα Π-Β-04",
 * "Μαθηματική Ανάλυση ΙΙ (Υποχρεωτικό (Π-Β-03))" -> "Μαθηματική Ανάλυση ΙΙ".
 */
export function cleanTitle(title: string): string {
  let text = title.replace(/\s+/g, ' ').trim();
  for (;;) {
    if (!text.endsWith(')')) return text;
    // Back to the bracket that opens the last group, nested ones counted.
    let depth = 0;
    let open = -1;
    for (let i = text.length - 1; i >= 0; i--) {
      if (text[i] === ')') depth++;
      else if (text[i] === '(' && --depth === 0) {
        open = i;
        break;
      }
    }
    if (open <= 0) return text;
    text = text.slice(0, open).trim();
  }
}

/** A link as the page or the keychain hands it over, or null when it isn't one. */
export function parseLink(value: unknown): EclassLink | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.uid !== 'string' || !/^\d+$/.test(v.uid) || !Array.isArray(v.courses)) return null;
  const token = (t: unknown) => (typeof t === 'string' && /^[0-9a-f-]{20,80}$/i.test(t) ? t : null);
  const courses = v.courses.flatMap((c): EclassCourse[] => {
    if (!c || typeof c !== 'object') return [];
    const course = c as Record<string, unknown>;
    if (typeof course.code !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(course.code)) return [];
    const title = typeof course.title === 'string' ? cleanTitle(course.title) : '';
    return [{ code: course.code, title: title || course.code, feedToken: token(course.feedToken) }];
  });
  return {
    uid: v.uid,
    calendarToken: token(v.calendarToken),
    courses,
    linkedAt: typeof v.linkedAt === 'number' ? v.linkedAt : Date.now(),
  };
}

export function calendarUrl(link: EclassLink): string | null {
  return link.calendarToken
    ? `${eclassOrigin}/main/personal_calendar/icalendar.php?uid=${link.uid}&token=${link.calendarToken}`
    : null;
}

export function feedUrl(link: EclassLink, course: EclassCourse): string | null {
  return course.feedToken
    ? `${eclassOrigin}/modules/announcements/rss.php?c=${encodeURIComponent(course.code)}&uid=${link.uid}&token=${course.feedToken}`
    : null;
}

/** A course's page on eClass, for what the app can't show: documents, submitting work. */
export function courseUrl(code: string): string {
  return `${eclassOrigin}/courses/${encodeURIComponent(code)}/`;
}
