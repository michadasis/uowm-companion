import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, userEvent, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Dimensions } from 'react-native';

import '@/i18n';
import * as api from '@/lib/api';

import { useSettings } from '@/features/settings/store';

import { MenuView } from '../MenuView';
import type { MenuResponse } from '../schema';
import type { AcademicCalendar } from '@/features/calendar/schema';

jest.mock('@/lib/api', () => ({
  ...jest.requireActual<typeof import('@/lib/api')>('@/lib/api'),
  apiUrl: 'https://backend.test',
  getJson: jest.fn(),
}));
const getJson = api.getJson as jest.MockedFunction<typeof api.getJson>;

/** Answers the menu, & the academic calendar when there is one. */
function serve(menuBody: unknown, calendar?: AcademicCalendar) {
  getJson.mockImplementation((path: string) => {
    if (path.startsWith('/api/calendar')) {
      return calendar
        ? Promise.resolve(calendar as never)
        : Promise.reject(new Error('no calendar'));
    }
    return Promise.resolve(menuBody as never);
  });
}

const menu: MenuResponse = {
  cycleWeeks: 2,
  week: 1,
  currentWeek: 1,
  days: [
    {
      day: 'monday',
      lunch: {
        first: [{ el: 'Κρεατόσουπα', en: 'Meat soup' }],
        main: [{ el: 'Μοσχαράκι κοκκινιστό', en: 'Braised veal' }],
        extra: [{ el: 'Γλυκό', en: 'Sweet' }],
      },
      dinner: { first: [], main: [], extra: [] },
    },
  ],
  breakfast: [{ category: 'drinks', items: [{ el: 'Τσάι', en: 'Tea' }] }],
  sourceUrl: 'https://uowm.gr/menu.pdf',
};

// Monday 23 November 2026 at 13:00, when lunch is served.
async function renderMenu(now = new Date(2026, 10, 23, 13)) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = await render(<MenuView now={now} />, { wrapper });
  // The cards are laid out once the room for them is measured, which a
  // device reports & the tests do here, once the menu is in.
  const pager = await screen.findByTestId('menu-pager').catch(() => null);
  if (pager) {
    await act(() =>
      fireEvent(pager, 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: Dimensions.get('window').width, height: 600 } },
      }),
    );
  }
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  useSettings.setState({ showBreakfast: false });
});

// One card's width & the gap after it, as the screen lays them out at the
// test window's width: what one swipe moves the list by.
const step = Dimensions.get('window').width - 32 + 8;

/** Moves the cards as a swipe settles: `by` days on (+) or back (-) from today. */
function swipe(by: number, todayIndex = 120) {
  fireEvent.scroll(screen.getByTestId('menu-days'), {
    nativeEvent: {
      contentOffset: { x: step * (todayIndex + by), y: 0 },
      contentSize: { width: step * 241, height: 600 },
      layoutMeasurement: { width: step, height: 600 },
    },
  });
}

const none = { first: [], main: [], extra: [] };
const lunch = (main: string) => ({ ...none, main: [{ el: main, en: main }] });
const cycle = {
  ...menu,
  weeks: [
    { week: 1, days: [{ day: 'monday', lunch: lunch('Φακές'), dinner: none }] },
    {
      week: 2,
      days: [
        { day: 'monday', lunch: lunch('Φασολάδα'), dinner: lunch('Ομελέτα') },
        { day: 'tuesday', lunch: lunch('Γεμιστά'), dinner: none },
        { day: 'sunday', lunch: lunch('Μουσακάς'), dinner: none },
      ],
    },
  ],
  cycleAnchor: '2025-09-08',
} satisfies MenuResponse;

describe('MenuView', () => {
  it('shows the day as one card, its lunch & then its dinner, with their courses', async () => {
    serve(menu);
    await renderMenu();

    const card = await screen.findByTestId('menu-card-2026-11-23');
    expect(card).toHaveTextContent(
      /Δευτέρα 23 Νοεμβρίου.*Σήμερα.*Μεσημεριανό.*Πρώτο πιάτο.*Κρεατόσουπα.*Κυρίως πιάτο.*Μοσχαράκι κοκκινιστό.*Βραδινό/,
    );
  });

  it('says when a meal has no menu', async () => {
    serve(menu);
    await renderMenu();
    const today = within(await screen.findByTestId('menu-card-2026-11-23'));
    expect(today.getByTestId('menu-meal-dinner')).toHaveTextContent(
      /Δεν υπάρχει μενού γι’ αυτό το γεύμα./,
    );
  });

  it('leaves breakfast, the same every day, off the cards unless asked for', async () => {
    serve(menu);
    await renderMenu();
    await screen.findByText('Μοσχαράκι κοκκινιστό');

    expect(screen.queryByTestId('menu-meal-breakfast')).toBeNull();
    expect(screen.queryByText('Τσάι')).toBeNull();
  });

  it('shows breakfast over lunch once it is turned on in Περισσότερα', async () => {
    useSettings.setState({ showBreakfast: true });
    serve(menu);
    await renderMenu();

    const today = await screen.findByTestId('menu-card-2026-11-23');
    expect(today).toHaveTextContent(/Πρωινό.*Ροφήματα.*Τσάι.*Μεσημεριανό.*Βραδινό/);
  });

  it('explains when there is no menu at all', async () => {
    serve({ ...menu, days: [] });
    await renderMenu();

    expect(await screen.findByRole('header', { name: 'Κανένα μενού ακόμα' })).toBeOnTheScreen();
  });

  it('offers a retry when the menu fails to load', async () => {
    getJson.mockRejectedValue(new Error('boom'));
    await renderMenu();

    expect(await screen.findByRole('button', { name: 'Δοκίμασε ξανά' })).toBeOnTheScreen();
  });

  it('shows the week the phone is in, worked out from every week of the cycle', async () => {
    serve(cycle);
    // Monday 13 October 2025 is week 2 of the cycle.
    await renderMenu(new Date(2025, 9, 13, 12));

    expect(await screen.findByText('Φασολάδα')).toBeOnTheScreen();
  });

  describe('fitting the day to the card', () => {
    const card = () => screen.getByTestId('menu-card-scroll-2026-11-23');
    const measure = (viewport: number, content: number) => {
      fireEvent(card(), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 300, height: viewport } },
      });
      fireEvent(card(), 'contentSizeChange', 300, content);
    };

    it('sets a day that fits roomily, & lets it stay put', async () => {
      serve(menu);
      await renderMenu();
      await act(() => measure(500, 400));

      expect(card()).toHaveProp('scrollEnabled', false);
      expect(screen.getByText('Μοσχαράκι κοκκινιστό')).toHaveStyle({ fontSize: 19 });
    });

    it('sets a long day tighter, a step at a time, stopping at the first that fits', async () => {
      serve(menu);
      await renderMenu();
      const dish = () => screen.getByText('Μοσχαράκι κοκκινιστό');
      const besideItsDishes = () => screen.queryAllByText('Κυρίως πιάτο')[0];

      await act(() => measure(400, 520));
      expect(dish()).toHaveStyle({ fontSize: 16 });
      await act(() => fireEvent(card(), 'contentSizeChange', 300, 450));
      expect(dish()).toHaveStyle({ fontSize: 16 });
      expect(besideItsDishes()).not.toHaveStyle({ width: 92 });

      // The tightest sets each course's name beside its dishes.
      await act(() => fireEvent(card(), 'contentSizeChange', 300, 420));
      expect(dish()).toHaveStyle({ fontSize: 14 });
      expect(besideItsDishes()).toHaveStyle({ width: 92 });

      // Fitted: it stays put, & doesn't scroll.
      await act(() => fireEvent(card(), 'contentSizeChange', 300, 390));
      expect(dish()).toHaveStyle({ fontSize: 14 });
      expect(card()).toHaveProp('scrollEnabled', false);
    });

    it('scrolls only a day too long for even the tightest', async () => {
      serve(menu);
      await renderMenu();
      await act(() => measure(300, 600));
      await act(() => fireEvent(card(), 'contentSizeChange', 300, 500));
      await act(() => fireEvent(card(), 'contentSizeChange', 300, 450));
      await act(() => fireEvent(card(), 'contentSizeChange', 300, 420));

      expect(card()).toHaveProp('scrollEnabled', true);
    });

    it('lets a day with breakfast shown scroll, set as roomily as ever', async () => {
      useSettings.setState({ showBreakfast: true });
      serve(menu);
      await renderMenu();
      await act(() => measure(300, 600));

      expect(card()).toHaveProp('scrollEnabled', true);
      expect(screen.getByText('Μοσχαράκι κοκκινιστό')).toHaveStyle({ fontSize: 19 });
    });
  });

  describe('when the restaurant is closed', () => {
    const calendar: AcademicCalendar = {
      academicYear: '2026-2027',
      periods: [
        { kind: 'exams', term: 'spring', from: '2027-06-07', to: '2027-06-25', name: 'Εξεταστική' },
        { kind: 'resits', term: null, from: '2027-08-30', to: '2027-09-24', name: 'Επαναληπτική' },
      ],
      holidays: [
        { from: '2026-12-24', to: '2027-01-06', name: 'Διακοπές Χριστουγέννων', key: 'christmas' },
      ],
      source: { url: 'https://www.uowm.gr/', label: 'ΠΔΜ' },
    };

    it('shows a day of the Christmas break closed, with no menu', async () => {
      serve(menu, calendar);
      // Monday 28 December 2026, a Monday's menu & all.
      await renderMenu(new Date(2026, 11, 28, 13));

      const day = await screen.findByTestId('menu-card-2026-12-28');
      expect(day).toHaveTextContent(/Η λέσχη είναι κλειστή.*Διακοπές Χριστουγέννων/);
      expect(day).not.toHaveTextContent(/Μοσχαράκι κοκκινιστό/);
      expect(screen.queryByTestId('menu-closure')).toBeNull();
    });

    it('shows the summer closed, after the spring exams', async () => {
      serve(menu, calendar);
      await renderMenu(new Date(2027, 6, 5, 13));

      const day = await screen.findByTestId('menu-card-2027-07-05');
      expect(day).toHaveTextContent(/Η λέσχη είναι κλειστή.*Καλοκαιρινές διακοπές/);
      expect(day).not.toHaveTextContent(/Μοσχαράκι κοκκινιστό/);
    });

    it('shows the menu over the first days of the resits, saying it may not have reopened', async () => {
      serve(menu, calendar);
      // Monday 30 August 2027, the resits' first day.
      await renderMenu(new Date(2027, 7, 30, 13));

      const day = await screen.findByTestId('menu-card-2027-08-30');
      expect(day).toHaveTextContent(/Μοσχαράκι κοκκινιστό/);
      expect(screen.getAllByTestId('menu-closure')[0]).toHaveTextContent(
        'Η λέσχη μπορεί να μην έχει ανοίξει ακόμα για τη νέα ακαδημαϊκή χρονιά.',
      );
    });

    it('says nothing on an ordinary day', async () => {
      serve(menu, calendar);
      await renderMenu();
      await screen.findByText('Μοσχαράκι κοκκινιστό');

      expect(screen.queryByTestId('menu-closure')).toBeNull();
    });
  });

  describe('swiping the days', () => {
    it('swipes on to tomorrow, its card beside today’s', async () => {
      serve(cycle);
      // Monday 23 November 2026 at 13:00, week 2 of the cycle.
      await renderMenu(new Date(2026, 10, 23, 13));
      await screen.findByText('Φασολάδα');
      expect(screen.getByTestId('menu-card-2026-11-24')).toHaveTextContent(/Αύριο.*Γεμιστά/);

      await act(() => swipe(1));

      expect(screen.getByRole('button', { name: 'Τρί 24', selected: true })).toBeOnTheScreen();
    });

    it('carries on from Sunday into the next week, & its menu', async () => {
      serve(cycle);
      await renderMenu(new Date(2026, 10, 29, 13));
      await screen.findByText('Μουσακάς');
      expect(screen.getByTestId('menu-card-2026-11-30')).toHaveTextContent(/Φακές/);

      await act(() => swipe(1));

      expect(screen.getByRole('button', { name: 'Δευ 30', selected: true })).toBeOnTheScreen();
    });

    it('goes back to yesterday & the weeks before, the strip following', async () => {
      serve(cycle);
      await renderMenu(new Date(2026, 10, 23, 13));
      await screen.findByText('Φασολάδα');

      await act(() => swipe(-1));
      expect(screen.getByRole('button', { name: 'Κυρ 22', selected: true })).toBeOnTheScreen();

      await act(() => swipe(-15));
      expect(screen.getByRole('button', { name: 'Κυρ 8', selected: true })).toBeOnTheScreen();
    });

    it('jumps to a day tapped on the strip', async () => {
      serve(cycle);
      const user = userEvent.setup();
      await renderMenu(new Date(2026, 10, 23, 13));
      await screen.findByText('Φασολάδα');

      await user.press(screen.getByRole('button', { name: 'Κυρ 29' }));

      expect(screen.getByRole('button', { name: 'Κυρ 29', selected: true })).toBeOnTheScreen();
    });
  });
});
