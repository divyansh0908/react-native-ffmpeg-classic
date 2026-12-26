import { StyleSheet, Text, View } from 'react-native';

const styles = StyleSheet.create({
  label: { color: '#66e4bf', letterSpacing: 2, fontWeight: '600' },
  title: {
    color: 'white',
    fontSize: 36,
    fontWeight: '700',
    marginVertical: 16,
  },
});

type TEngineHeaderProps = {
  /** True when the optional native FFmpeg module is linked. */
  hasPlugin: boolean;
};

/**
 * EngineHeader
 * -----------------------------------------------------------------------------
 * Identifies whether this build uses the native engine alone or also links FFmpeg.
 *
 * @param props - Presentation-only props; True when the optional native FFmpeg module is linked.
 */
export function EngineHeader({ hasPlugin }: TEngineHeaderProps) {
  return (
    <View>
      <Text style={styles.label}>
        {hasPlugin ? 'NATIVE + FFMPEG' : 'NATIVE ONLY'}
      </Text>
      <Text accessibilityRole="header" style={styles.title}>
        Media Forge
      </Text>
    </View>
  );
}
