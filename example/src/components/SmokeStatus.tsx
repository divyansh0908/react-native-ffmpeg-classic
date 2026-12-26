import { StyleSheet, Text } from 'react-native';

const styles = StyleSheet.create({
  message: { fontSize: 18, lineHeight: 27, color: '#c3d3dd' },
});

type TSmokeStatusProps = {
  /** Current user-facing progress, completion or error text. */
  message: string;
};

/**
 * SmokeStatus
 * -----------------------------------------------------------------------------
 * Announces the current media operation, successful completion or failure.
 *
 * @param props - Presentation-only props; Current user-facing progress, completion or error text.
 */
export function SmokeStatus({ message }: TSmokeStatusProps) {
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={styles.message}
      testID="smoke-status"
    >
      {message}
    </Text>
  );
}
