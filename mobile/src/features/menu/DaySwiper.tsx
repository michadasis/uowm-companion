import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { spring } from '@/design/tokens/motion';

export interface DaySwiperProps {
  /** Moves to the next day (1) or the one before (-1). */
  onStep: (by: 1 | -1) => void;
  canNext: boolean;
  canPrevious: boolean;
  children: ReactNode;
}

const slide = { duration: 200, easing: Easing.out(Easing.cubic) };

/**
 * The day's menu, swiped like a page: left for the next day, right for the
 * one before. The card follows the finger, leaves the way it was thrown & the
 * next day comes in from the other side. Past the last day it can show, it
 * only gives a little & springs back.
 */
export function DaySwiper({ onStep, canNext, canPrevious, children }: DaySwiperProps) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);

  const gesture = useMemo(() => {
    // The new day comes in from the side the old one did not leave by.
    const arrive = (by: 1 | -1) => {
      onStep(by);
      x.set(by * width);
      x.set(withTiming(0, slide));
    };
    return Gesture.Pan()
      .withTestId('menu-day-swipe')
      .activeOffsetX([-12, 12])
      .failOffsetY([-12, 12])
      .onUpdate((event) => {
        const allowed = event.translationX < 0 ? canNext : canPrevious;
        x.set(allowed ? event.translationX : event.translationX * 0.2);
      })
      .onEnd((event) => {
        const by = event.translationX < 0 ? 1 : -1;
        const allowed = by === 1 ? canNext : canPrevious;
        const far = Math.abs(event.translationX) > width * 0.22 || Math.abs(event.velocityX) > 700;
        if (allowed && far) {
          x.set(
            withTiming(-by * width, slide, (finished) => {
              if (finished) scheduleOnRN(arrive, by);
            }),
          );
        } else {
          x.set(withSpring(0, spring.snappy));
        }
      });
  }, [canNext, canPrevious, onStep, width, x]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={style}>{children}</Animated.View>
    </GestureDetector>
  );
}
