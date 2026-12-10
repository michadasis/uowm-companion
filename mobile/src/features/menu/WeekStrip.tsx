import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { Animated, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { isoDay, weekDates } from '@/features/calendar/status';

export interface WeekStripProps {
  /** Every day the cards below run through, in order. */
  dates: Date[];
  /** How far the cards have scrolled, live, as the finger moves them. */
  scrollX: Animated.Value;
  /** How far one card is from the next. */
  step: number;
  /** The strip's width: one week's. */
  width: number;
  /** The Monday (YYYY-MM-DD) of the week shown: the only one read aloud. */
  shownWeek: string;
  /** Draws a day of the strip. */
  renderDay: (date: Date) => ReactNode;
  /** Styles each week's row: its padding & the gaps between days. */
  rowStyle?: StyleProp<ViewStyle>;
}

/**
 * The strip of the week above the cards, moving in step with them. It holds
 * every week side by side & is moved by the cards' own scrolling: still while
 * the swipe stays within a week, & sliding from one week to the next exactly
 * as far as the card has gone from a Sunday to the Monday after it.
 */
export function WeekStrip({
  dates,
  scrollX,
  step,
  width,
  shownWeek,
  renderDay,
  rowStyle,
}: WeekStripProps) {
  // Each week's Monday, & where its first & last days sit among the cards.
  const weeks = useMemo(() => {
    const found: { monday: Date; first: number; last: number }[] = [];
    dates.forEach((date, index) => {
      const monday = isoDay(weekDates(date, false).get(1)!);
      const current = found[found.length - 1];
      if (current && isoDay(current.monday) === monday) current.last = index;
      else found.push({ monday: weekDates(date, false).get(1)!, first: index, last: index });
    });
    return found;
  }, [dates]);

  // Still within a week; from a Sunday's card to the next Monday's, the strip
  // moves one week's width.
  const translateX = useMemo(() => {
    if (weeks.length < 2 || step <= 0 || width <= 0) return 0;
    const input: number[] = [];
    const output: number[] = [];
    weeks.forEach((week, k) => {
      input.push(week.first * step, week.last * step);
      output.push(-k * width || 0, -k * width || 0);
    });
    return scrollX.interpolate({ inputRange: input, outputRange: output, extrapolate: 'clamp' });
  }, [weeks, scrollX, step, width]);

  return (
    <View style={{ overflow: 'hidden', width }} testID="menu-week">
      <Animated.View
        testID="menu-week-row"
        style={{ flexDirection: 'row', width: width * weeks.length, transform: [{ translateX }] }}
      >
        {weeks.map((week) => (
          <View
            key={isoDay(week.monday)}
            style={[{ width, flexDirection: 'row' }, rowStyle]}
            // The weeks out of sight are kept from screen readers.
            importantForAccessibility={
              isoDay(week.monday) === shownWeek ? 'auto' : 'no-hide-descendants'
            }
            accessibilityElementsHidden={isoDay(week.monday) !== shownWeek}
          >
            {[...weekDates(week.monday, false).values()].map((date) => renderDay(date))}
          </View>
        ))}
      </Animated.View>
    </View>
  );
}
