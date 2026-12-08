import { render, screen } from '@testing-library/react-native';

import '@/i18n';
import { useSettings } from '@/features/settings/store';

import { SafeAreaProvider } from 'react-native-safe-area-context';

import CourseScreen from '@/app/course';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
  useLocalSearchParams: () => ({ name: 'Πιθανότητες-Στατιστική' }),
}));

const classes = [
  {
    course: 'Πιθανότητες-Στατιστική',
    day: 3,
    startTime: '11:00',
    endTime: '13:00',
    room: 'Β1',
    teacher: 'Γ. Βασιλειάδης',
  },
  {
    course: 'Πιθανότητες-Στατιστική (ΑΠ)',
    day: 1,
    startTime: '15:00',
    endTime: '17:00',
    room: 'Εργ. Α4',
    type: 'tutorial',
  },
  { course: 'Μεταγλωττιστές', day: 2, startTime: '11:00', endTime: '13:00' },
];
const exams = [
  { course: 'ΠΙΘΑΝΟΤΗΤΕΣ ΣΤΑΤΙΣΤΙΚΗ', date: '2027-01-25', startTime: '09:00', room: 'Αμφ. 2' },
];

jest.mock('@/features/schedules/useSchedule', () => ({
  useSchedule: (_dept: string, kind: 'timetable' | 'exams') => ({
    data: kind === 'timetable' ? { classes } : { exams },
  }),
}));

beforeEach(() => useSettings.setState({ departmentId: 'cs' }));

it('gathers every hour of the course, its tutorial too, & its exam', async () => {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <CourseScreen />
    </SafeAreaProvider>,
  );

  expect(screen.getByRole('header', { name: 'Πιθανότητες-Στατιστική' })).toBeOnTheScreen();
  expect(screen.getByText('Γ. Βασιλειάδης')).toBeOnTheScreen();
  // Monday's tutorial first, then Wednesday's lecture.
  expect(screen.getByText('Δευτέρα')).toBeOnTheScreen();
  expect(screen.getByText('15:00 - 17:00')).toBeOnTheScreen();
  expect(screen.getByText('Τετάρτη')).toBeOnTheScreen();
  expect(screen.getByText('Εργ. Α4')).toBeOnTheScreen();
  expect(screen.queryByText('Μεταγλωττιστές')).toBeNull();
  expect(screen.getByText('Αμφ. 2')).toBeOnTheScreen();
});
