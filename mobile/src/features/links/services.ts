import type { IconName } from '@/design';

export type ServiceId = 'eclass' | 'students' | 'webmail' | 'eudoxus';

export interface Service {
  id: ServiceId;
  icon: IconName;
  url: string;
}

/**
 * The university's own services a student opens every week, in the order
 * they are most used. Their names are in the translations, under
 * `links.services.<id>`.
 */
export const services: readonly Service[] = [
  { id: 'eclass', icon: 'eclass', url: 'https://eclass.uowm.gr/' },
  { id: 'students', icon: 'student', url: 'https://students.uowm.gr/' },
  // The university's page that leads to its mail, Outlook or Roundcube.
  { id: 'webmail', icon: 'mail', url: 'https://webmail.uowm.gr/' },
  { id: 'eudoxus', icon: 'books', url: 'https://service.eudoxus.gr/student/' },
];
