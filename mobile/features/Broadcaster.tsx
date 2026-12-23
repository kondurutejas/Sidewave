import { AudioSession } from '@livekit/react-native';
import * as Store from 'expo-secure-store';
import { Room, RoomEvent, Track } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { Pressable, SafeAreaView, ScrollView, Text, TextInput, View } from 'react-native';

const API = process.env.EXPO_PUBLIC_API_URL;
type Circle = { name: string; code: string; me: string; role: string; members: { id: string; name: string }[] };
type Session = { id: string; state: string; mic: boolean };

export default function Broadcaster({ onBack }: { onBack: () => void }) {
  const [token, setToken] = useState<string | null>(null);
  const [circle, setCircle] = useState<Circle | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [form, setForm] = useState({ name: '', code: '' });
  const [switching, setSwitching] = useState(false);
  const [level, setLevel] = useState('Checking microphone input');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const room = useRef<Room | null>(null);

  async function api(path: string, method = 'GET', body?: object) {
    const r = await fetch(API + path, { method, body: body && JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Authorization: token ?? '' } });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'Request failed.');
    return data;
  }
  async function attempt(fn: () => Promise<void>) {
    setBusy(true); setError('');
    try { await fn(); } catch (e: any) { setError(e.message || 'Something went wrong.'); }
    setBusy(false);
  }
  useEffect(() => { Store.getItemAsync('token').then(setToken); }, []);
  useEffect(() => {
    if (!token) return;
    void api('/circle').then(setCircle).catch(e => setError(e.message));
  }, [token]);

  useEffect(() => {
    const r = room.current;
    if (!session || !r) return;
    if (!session.mic) { setLevel('Microphone muted'); return; }
    let active = true, pending = false;
    const sample = async () => {
      if (!active || pending || room.current !== r) return;
      pending = true;
      try {
        const track = r.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack;
        const report = await track?.getRTCStatsReport();
        let value: number | undefined;
        report?.forEach(stat => {
          const s = stat as { type?: string; kind?: string; mediaType?: string; audioLevel?: number };
          if (s.type === 'media-source' && (s.kind === 'audio' || s.mediaType === 'audio')
            && typeof s.audioLevel === 'number') value = s.audioLevel;
        });
        if (active) setLevel(value !== undefined
          ? (value >= 0.005 ? 'Microphone input detected' : 'Low microphone input')
          : r.localParticipant.isSpeaking ? 'LiveKit detects voice' : 'Input level unavailable');
      } catch {
        if (active) setLevel('Input level unavailable');
      } finally { pending = false; }
    };
    void sample();
    const timer = setInterval(sample, 1000);
    return () => { active = false; clearInterval(timer); };
  }, [session?.id, session?.mic]);

  async function stop() {
    const r = room.current;
    room.current = null;
    setSession(null);
    await r?.disconnect().catch(() => {});
    await AudioSession.stopAudioSession().catch(() => {});
    await api('/live', 'DELETE').catch(e => setError(e.message));
  }

  async function goLive() {
    const grant = await api('/live', 'POST');
    const r = new Room();
    room.current = r;
    r.on(RoomEvent.Reconnecting, () => setSession(s => s && { ...s, state: 'Reconnecting' }))
      .on(RoomEvent.Reconnected, () => setSession(s => s && { ...s, state: 'Connected' }))
      .on(RoomEvent.Disconnected, () => {
        if (room.current !== r) return;
        room.current = null;
        setSession(null);
        setError('Your broadcast disconnected.');
        void AudioSession.stopAudioSession().catch(() => {});
        void api('/live', 'DELETE').catch(() => {});
      });
    try {
      await AudioSession.configureAudio({ ios: { defaultOutput: 'speaker' } });
      await AudioSession.startAudioSession();
      await r.connect(grant.url, grant.token, { autoSubscribe: false });
      await r.localParticipant.setMicrophoneEnabled(true);
      setLevel('Checking microphone input');
      setSession({ id: grant.id, state: 'Connected', mic: true });
    } catch {
      room.current = null;
      await r.disconnect().catch(() => {});
      await AudioSession.stopAudioSession().catch(() => {});
      await api('/live', 'DELETE').catch(() => {});
      throw new Error('Could not go live. Check microphone access in Settings and your connection.');
    }
  }

  async function toggleMic() {
    const on = !session?.mic;
    try {
      await room.current!.localParticipant.setMicrophoneEnabled(on);
      setSession(s => s && { ...s, mic: on });
    } catch { throw new Error('Microphone unavailable. Check microphone access in Settings.'); }
  }

  async function join() {
    if (token) {
      await api('/circle/join', 'POST', { code: form.code });
      setCircle(await api('/circle'));
      setSwitching(false);
    } else {
      const data = await api('/session', 'POST', form);
      await Store.setItemAsync('token', data.token);
      setToken(data.token);
    }
    setForm(f => ({ ...f, code: '' }));
  }

  const Button = ({ label, onPress, red }: { label: string; onPress: () => void; red?: boolean }) => (
    <Pressable disabled={busy} onPress={onPress} accessibilityRole="button"
      style={{ backgroundColor: red ? '#B3261E' : '#174A5B', padding: 14, borderRadius: 8, opacity: busy ? 0.5 : 1 }}>
      <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
  const big = { fontSize: 28, fontWeight: '700' as const, color: '#102A33' };
  const input = { borderBottomWidth: 1, padding: 12, color: '#102A33' };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F2F7F8' }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
        {session ? <>
          <Text style={big}>You are live</Text>
          <Text>{session.state}. Your mic is {session.mic ? 'on' : 'off'}.</Text>
          <Text>{level}</Text>
          <Button label={session.mic ? 'Mute mic' : 'Unmute mic'} onPress={() => attempt(toggleMic)} />
          <Button red label="End live" onPress={() => attempt(stop)} />
        </> : !token || switching ? <>
          <Text style={big}>{switching ? 'Join admin circle' : 'Sidewave'}</Text>
          {!token && <TextInput placeholder="Your name" value={form.name} onChangeText={v => setForm(f => ({ ...f, name: v }))} style={input} />}
          <TextInput placeholder="Admin invite code" value={form.code} autoCapitalize="characters"
            autoCorrect={false} onChangeText={v => setForm(f => ({ ...f, code: v }))} style={input} />
          <Button label="Join circle" onPress={() => attempt(join)} />
          {switching && <Button label="Cancel" onPress={() => { setSwitching(false); setError(''); }} />}
        </> : <>
          <Text style={big}>{circle?.name ?? 'Loading your circle'}</Text>
          <Text>Broadcast to your admin dashboard.</Text>
          <Button label="Go live" onPress={() => attempt(goLive)} />
          <Button label="Join another admin circle" onPress={() => { setSwitching(true); setError(''); }} />
        </>}
        {!session && <Button label="Back to modes" onPress={onBack} />}
        {!!error && <Text accessibilityLiveRegion="polite" style={{ color: '#B3261E' }}>{error}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}
