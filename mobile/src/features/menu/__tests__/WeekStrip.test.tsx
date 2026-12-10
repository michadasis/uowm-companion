import { act, render, screen } from '@testing-library/react-native';
import { Animated, Text } from 'react-native';

import { isoDay } from '@/features/calendar/status';

import { WeekStrip } from '../WeekStrip';

// Friday 11 to Tuesday 15 December 2026: three days of one week, two of the next.
const dates = [11, 12, 13, 14, 15].map((day) => new Date(2026, 11, day, 12));
const step = 100;
const width = 300;

async function renderStrip() {
  const scrollX = new Animated.Value(0);
  await render(
    <WeekStrip
      dates={dates}
      scrollX={scrollX}
      step={step}
      width={width}
      shownWeek="2026-12-07"
      renderDay={(date) => <Text key={isoDay(date)}>{date.getDate()}</Text>}
    />,
  );
  return scrollX;
}

const offset = () => {
  const style = screen.getByTestId('menu-week-row').props.style as {
    transform: { translateX: number }[];
  };
  return style.transform[0]!.translateX;
};

describe('WeekStrip', () => {
  it('lays each week out as a row, side by side', async () => {
    await renderStrip();
    expect(screen.getByText('7')).toBeOnTheScreen();
    // The next week, out of sight, is kept from screen readers.
    expect(screen.queryByText('20')).toBeNull();
    expect(screen.getByText('20', { includeHiddenElements: true })).toBeTruthy();
  });

  it('stays still while the cards move within a week', async () => {
    const scrollX = await renderStrip();
    await act(() => scrollX.setValue(step * 1.5));
    expect(offset()).toBe(0);
    await act(() => scrollX.setValue(step * 2));
    expect(offset()).toBe(0);
  });

  it('slides a week over exactly as far as the card goes from Sunday to Monday', async () => {
    const scrollX = await renderStrip();
    await act(() => scrollX.setValue(step * 2.5));
    expect(offset()).toBe(-width / 2);
    await act(() => scrollX.setValue(step * 3));
    expect(offset()).toBe(-width);
    await act(() => scrollX.setValue(step * 4));
    expect(offset()).toBe(-width);
  });
  it("draws only the weeks near the one shown, keeping the others' place", async () => {
    // Ten weeks of days, from Monday 2 November 2026; the fourth week is shown.
    const many = Array.from({ length: 70 }, (_, i) => new Date(2026, 10, 2 + i, 12));
    await render(
      <WeekStrip
        dates={many}
        scrollX={new Animated.Value(0)}
        step={step}
        width={width}
        shownWeek="2026-11-23"
        renderDay={(date) => <Text key={isoDay(date)}>{isoDay(date)}</Text>}
      />,
    );
    const drawn = (day: string) => screen.queryByText(day, { includeHiddenElements: true });
    // Two weeks either side of it are drawn, ready to slide in…
    expect(drawn('2026-11-09')).toBeTruthy();
    expect(drawn('2026-12-13')).toBeTruthy();
    // …& the ones further off aren't, though the row stays ten weeks wide.
    expect(drawn('2026-12-14')).toBeNull();
    expect(drawn('2026-11-08')).toBeNull();
    const row = screen.getByTestId('menu-week-row').props.style as { width: number };
    expect(row.width).toBe(width * 10);
  });
});
