import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { createStyles, Text, useTheme } from '@/design';

export interface DayDotProps {
  /** The day's short name: "Τρί". */
  label: string;
  date: Date;
  selected: boolean;
  today: boolean;
  /** A day with no menu, set quieter. */
  off: boolean;
  onPress: () => void;
  testID?: string;
}

/**
 * A day of the Λέσχη's week strip: its short name over a small dot. The day
 * shown takes the brand's colour, its dot growing into it; today is a ring of
 * it, its name a shade stronger, so the two are told apart at a glance.
 */
export function DayDot({ label, date, selected, today, off, onPress, testID }: DayDotProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  const progress = useSharedValue(selected ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(selected ? 1 : 0, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
    });
  }, [selected, progress]);

  // Today, when it isn't the day shown, is a ring in the brand's colour: in
  // the app's own palette, & still told apart from the day shown, filled.
  const rest = today ? `${colors.primary}00` : colors.border;
  const dot = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [rest, colors.primary]),
    transform: [{ scale: 1 + progress.value * 0.3 }],
  }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label} ${date.getDate()}`}
      onPress={onPress}
      hitSlop={8}
      style={styles.day}
      testID={testID}
    >
      <Text
        variant="label"
        color={selected ? 'primary' : today ? 'text' : off ? 'textDisabled' : 'textMuted'}
      >
        {label}
      </Text>
      <View style={styles.dotSlot}>
        <Animated.View
          style={[
            styles.dot,
            today ? { borderWidth: 1.5, borderColor: colors.primary } : null,
            dot,
          ]}
        />
      </View>
    </Pressable>
  );
}

const useStyles = createStyles((theme) => ({
  day: {
    flex: 1,
    alignItems: 'center',
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[1],
  },
  // Room for the dot at its largest, so growing never moves the row.
  dotSlot: {
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
}));
