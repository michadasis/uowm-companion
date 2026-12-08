import { useTheme } from '../theme';
import type { ColorTokens } from '../tokens/colors';

import * as glyphs from './glyphs';

// The one place icons come from, so the app keeps to a single set. Names say
// what an icon means here rather than what it depicts, which lets a glyph be
// swapped without touching the screens that use it.
const icons = {
  home: glyphs.HouseIcon,
  announcements: glyphs.MegaphoneIcon,
  schedule: glyphs.CalendarDotsIcon,
  menu: glyphs.ForkKnifeIcon,
  more: glyphs.SquaresFourIcon,
  search: glyphs.MagnifyingGlassIcon,
  close: glyphs.XIcon,
  back: glyphs.ArrowLeftIcon,
  forward: glyphs.CaretRightIcon,
  check: glyphs.CheckIcon,
  retry: glyphs.ArrowClockwiseIcon,
  empty: glyphs.TrayIcon,
  offline: glyphs.WifiSlashIcon,
  error: glyphs.WarningCircleIcon,
  department: glyphs.GraduationCapIcon,
  location: glyphs.MapPinIcon,
  language: glyphs.TranslateIcon,
  appearance: glyphs.PaletteIcon,
  about: glyphs.InfoIcon,
  designSystem: glyphs.SparkleIcon,
  externalLink: glyphs.ArrowSquareOutIcon,
  date: glyphs.CalendarBlankIcon,
  grades: glyphs.ExamIcon,
  // The restaurant: its meals & its courses.
  breakfast: glyphs.CoffeeIcon,
  lunch: glyphs.SunIcon,
  dinner: glyphs.MoonIcon,
  soup: glyphs.BowlSteamIcon,
  mainDish: glyphs.ForkKnifeIcon,
  dessert: glyphs.CakeIcon,
  bread: glyphs.BreadIcon,
  spread: glyphs.CookieIcon,
  egg: glyphs.EggIcon,
  time: glyphs.ClockIcon,
  filePdf: glyphs.FilePdfIcon,
  fileDoc: glyphs.FileDocIcon,
  fileXls: glyphs.FileXlsIcon,
  filePpt: glyphs.FilePptIcon,
  file: glyphs.FileIcon,
  // The university's own services, linked from Home & More.
  eclass: glyphs.BooksIcon,
  mail: glyphs.EnvelopeSimpleIcon,
  books: glyphs.BookOpenIcon,
  website: glyphs.GlobeIcon,
  student: glyphs.StudentIcon,
  calendar: glyphs.CalendarCheckIcon,
  notifications: glyphs.BellIcon,
} as const;

export type IconName = keyof typeof icons;

export interface IconProps {
  name: IconName;
  size?: number;
  color?: keyof ColorTokens;
  weight?: 'regular' | 'bold' | 'fill';
}

export function Icon({ name, size, color = 'text', weight = 'regular' }: IconProps) {
  const theme = useTheme();
  const Glyph = icons[name];
  return <Glyph size={size ?? theme.size.icon.md} color={theme.colors[color]} weight={weight} />;
}
