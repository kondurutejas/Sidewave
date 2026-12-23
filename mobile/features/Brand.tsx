import { Image, Text, View } from 'react-native';

export function Brand({ compact = false }: { compact?: boolean }) {
  const size = compact ? 36 : 64;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: compact ? 10 : 14 }}>
      <Image source={require('../assets/sidewave-icon.png')} accessibilityLabel="Sidewave logo"
        style={{ width: size, height: size, borderRadius: size * 0.22 }} />
      <Text style={{ fontSize: compact ? 18 : 28, fontWeight: '700', color: '#102A33', letterSpacing: -0.8 }}>
        Sidewave
      </Text>
    </View>
  );
}
