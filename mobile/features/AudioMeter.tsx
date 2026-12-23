import { useTrackVolume } from '@livekit/react-native';
import type { LocalAudioTrack, RemoteAudioTrack } from 'livekit-client';
import { Text, View } from 'react-native';

export function AudioMeter({ track, label }: {
  track: LocalAudioTrack | RemoteAudioTrack; label: string;
}) {
  const volume = useTrackVolume(track);
  const percent = Math.min(100, Math.max(0, volume * 500));
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: '#36525C' }}>{label}: {volume >= 0.005 ? 'Sound detected' : 'No sound detected'}</Text>
      <View style={{ height: 10, backgroundColor: '#DCE9EC', borderRadius: 5, overflow: 'hidden' }}>
        <View style={{ height: 10, width: `${percent}%`, backgroundColor: '#16806A' }} />
      </View>
    </View>
  );
}
