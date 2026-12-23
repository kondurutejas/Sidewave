import { Pressable, Text, type ViewStyle } from 'react-native';

export function Action({ label, onPress, secondary = false, disabled = false, style }: {
  label: string; onPress: () => void; secondary?: boolean; disabled?: boolean; style?: ViewStyle;
}) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={[{ padding: 14, borderRadius: 10, backgroundColor: secondary ? '#DCE9EC' : '#174A5B',
        opacity: disabled ? 0.5 : 1 }, style]}>
      <Text style={{ textAlign: 'center', fontWeight: '600', color: secondary ? '#174A5B' : '#FFFFFF' }}>{label}</Text>
    </Pressable>
  );
}
