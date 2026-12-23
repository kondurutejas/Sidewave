import { AudioSession } from '@livekit/react-native';
import * as Store from 'expo-secure-store';
import { RemoteAudioTrack, Room, RoomEvent, Track } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Platform, SafeAreaView, Share, Text, TextInput, View } from 'react-native';
import { AudioMeter } from './AudioMeter';
import { Action } from './UI';

const API = process.env.EXPO_PUBLIC_API_URL;
const STORAGE = 'sidewave.admin.token';
type Member = { id: string; name: string; live: string | null };
type Circle = { name: string; code: string; me: string; role: string; members: Member[] };
type Grant = { url: string; token: string };

async function request<T>(path: string, method = 'GET', token?: string, body?: object): Promise<T> {
  if (!API) throw new Error('The Sidewave server address is missing.');
  const response = await fetch(API + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data as T;
}

export default function Admin({ onBack }: { onBack: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [circle, setCircle] = useState<Circle | null>(null);
  const [connection, setConnection] = useState<'off' | 'connecting' | 'on' | 'reconnecting'>('off');
  const [tracks, setTracks] = useState<Set<string>>(new Set());
  const [speaking, setSpeaking] = useState<Set<string>>(new Set());
  const [muted, setMuted] = useState<Set<string>>(new Set());
  const [monitorId, setMonitorId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const room = useRef<Room | null>(null);
  const audio = useRef(new Map<string, RemoteAudioTrack>());
  const silent = useRef(new Set<string>());

  useEffect(() => {
    let active = true;
    Store.getItemAsync(STORAGE).then(t => { if (active) setToken(t); })
      .catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true, pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const data = await request<Circle>('/circle', 'GET', token);
        if (data.role !== 'admin') throw new Error('This session is not an admin dashboard.');
        if (active) { setCircle(data); setRefreshError(''); }
      } catch (e: any) {
        if (active) setRefreshError(e.message || 'Could not refresh the circle.');
      } finally { pending = false; }
    };
    void refresh();
    const timer = setInterval(refresh, 3000);
    return () => { active = false; clearInterval(timer); };
  }, [token]);

  useEffect(() => () => {
    const r = room.current;
    room.current = null;
    if (r) {
      void r.disconnect().catch(() => {});
      void AudioSession.stopAudioSession().catch(() => {});
    }
  }, []);

  useEffect(() => {
    setMonitorId(current => current && tracks.has(current) ? current : tracks.values().next().value ?? null);
  }, [tracks]);

  async function attempt(fn: () => Promise<void>) {
    setBusy(true); setError('');
    try { await fn(); }
    catch (e: any) { setError(e.message || 'Something went wrong.'); }
    finally { setBusy(false); }
  }

  async function create() {
    const data = await request<{ token: string }>('/admin/session', 'POST', undefined,
      { name: 'Admin', circleName: name.trim() });
    await Store.setItemAsync(STORAGE, data.token);
    setToken(data.token);
  }

  function clearAudio() {
    audio.current.clear();
    silent.current.clear();
    setTracks(new Set()); setSpeaking(new Set()); setMuted(new Set());
    setMonitorId(null);
  }

  async function listen() {
    if (!token) return;
    setConnection('connecting');
    const r = new Room();
    room.current = r;
    r.on(RoomEvent.TrackSubscribed, (track, _publication, participant) => {
      if (room.current !== r || track.kind !== Track.Kind.Audio) return;
      const remote = track as RemoteAudioTrack;
      audio.current.set(participant.identity, remote);
      remote.setVolume(silent.current.has(participant.identity) ? 0 : 1);
      setTracks(new Set(audio.current.keys()));
    });
    r.on(RoomEvent.TrackUnsubscribed, (track, _publication, participant) => {
      if (room.current !== r || audio.current.get(participant.identity) !== track) return;
      audio.current.delete(participant.identity);
      setTracks(new Set(audio.current.keys()));
    });
    r.on(RoomEvent.ParticipantDisconnected, participant => {
      if (room.current !== r) return;
      audio.current.delete(participant.identity);
      setTracks(new Set(audio.current.keys()));
    });
    r.on(RoomEvent.ActiveSpeakersChanged, participants => {
      if (room.current === r) setSpeaking(new Set(participants.map(p => p.identity)));
    });
    r.on(RoomEvent.Reconnecting, () => { if (room.current === r) setConnection('reconnecting'); });
    r.on(RoomEvent.Reconnected, () => { if (room.current === r) setConnection('on'); });
    r.on(RoomEvent.Disconnected, () => {
      if (room.current !== r) return;
      room.current = null;
      clearAudio(); setConnection('off');
      setError('Audio disconnected. Start listening to reconnect.');
      void AudioSession.stopAudioSession().catch(() => {});
    });
    try {
      const grant = await request<Grant>('/admin/listen', 'POST', token);
      await AudioSession.setDefaultRemoteAudioTrackVolume(1);
      await AudioSession.startAudioSession();
      await r.connect(grant.url, grant.token, { autoSubscribe: true });
      if (room.current === r) setConnection('on');
    } catch (e) {
      if (room.current === r) room.current = null;
      await r.disconnect().catch(() => {});
      await AudioSession.stopAudioSession().catch(() => {});
      clearAudio(); setConnection('off');
      throw e;
    }
  }

  async function stop() {
    const r = room.current;
    room.current = null;
    clearAudio(); setConnection('off');
    await r?.disconnect().catch(() => {});
    await AudioSession.stopAudioSession().catch(() => {});
  }

  function toggle(id: string) {
    const track = audio.current.get(id);
    if (!track) return;
    const next = new Set(silent.current);
    if (next.has(id)) next.delete(id); else next.add(id);
    try {
      track.setVolume(next.has(id) ? 0 : 1);
      silent.current = next; setMuted(new Set(next));
    } catch { setError('Could not change this stream’s volume.'); }
  }

  async function useSpeaker() {
    await AudioSession.selectAudioOutput(Platform.OS === 'ios' ? 'force_speaker' : 'speaker');
  }

  async function forget() {
    await Store.deleteItemAsync(STORAGE);
    setToken(null); setCircle(null); setName('');
  }

  const members = circle?.members.filter(m => m.id !== circle.me) ?? [];
  const monitorTrack = monitorId ? audio.current.get(monitorId) : undefined;
  const monitorName = members.find(m => m.id === monitorId)?.name;
  const on = connection !== 'off';
  const title = { color: '#102A33', fontSize: 28, fontWeight: '700' as const };
  const header = (
    <View style={{ gap: 14, paddingBottom: 12 }}>
      <Text style={{ color: '#174A5B', fontWeight: '700', letterSpacing: 2 }}>SIDEWAVE · ADMIN</Text>
      <Text style={title}>{circle?.name ?? 'Admin dashboard'}</Text>
      {!loaded ? <Text>Loading…</Text> : !token ? <>
        <Text>Create a circle and share its invite code with your broadcasters.</Text>
        <TextInput value={name} onChangeText={setName} maxLength={30} placeholder="Circle name"
          style={{ padding: 12, borderBottomWidth: 1, color: '#102A33' }} />
        <Action label="Create circle" disabled={busy || !name.trim()} onPress={() => void attempt(create)} />
      </> : circle ? <>
        <Text selectable style={{ fontSize: 20, fontWeight: '600', color: '#174A5B' }}>Invite code: {circle.code}</Text>
        <Action secondary label="Share invite code" onPress={() => void attempt(async () => {
          await Share.share({ message: 'Join my Sidewave circle. Invite code: ' + circle.code });
        })} disabled={busy} />
        <Action label={on ? 'Stop listening' : 'Start listening'} disabled={busy}
          onPress={() => void attempt(on ? stop : listen)} />
        <Text>{connection === 'on' ? 'Listening to live broadcasters' : connection === 'off'
          ? 'Listening is off' : connection === 'reconnecting' ? 'Reconnecting audio…' : 'Connecting audio…'}</Text>
        {connection === 'on' && <>
          <Action secondary label="Use device speaker" disabled={busy} onPress={() => void attempt(useSpeaker)} />
          {monitorTrack && <AudioMeter key={monitorId} track={monitorTrack}
            label={`Received audio${monitorName ? ' · ' + monitorName : ''}`} />}
        </>}
        <Text style={{ fontSize: 20, fontWeight: '700', color: '#102A33' }}>Broadcasters ({members.length})</Text>
      </> : <Text>Loading your circle…</Text>}
      {!!(error || refreshError) && <Text accessibilityLiveRegion="polite" style={{ color: '#B3261E' }}>{error || refreshError}</Text>}
    </View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F2F7F8' }}>
      <FlatList data={members} keyExtractor={m => m.id} contentContainerStyle={{ padding: 24, gap: 12 }}
        keyboardShouldPersistTaps="handled" ListHeaderComponent={header}
        ListEmptyComponent={circle ? <Text>Waiting for broadcasters to join.</Text> : null}
        renderItem={({ item }) => (
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 12, padding: 16, gap: 8 }}>
            <Text style={{ color: '#102A33', fontWeight: '700', fontSize: 18 }}>{item.name}</Text>
            <Text style={{ color: '#36525C' }}>{tracks.has(item.id) ? muted.has(item.id) ? 'Muted for you'
              : speaking.has(item.id) ? 'Speaking' : 'Audio connected' : item.live ? 'Live · waiting for audio' : 'Offline'}</Text>
            {tracks.has(item.id) && <Action secondary label={muted.has(item.id) ? 'Unmute' : 'Mute'}
              onPress={() => toggle(item.id)} />}
            {tracks.has(item.id) && monitorId !== item.id && <Action secondary label="Monitor sound"
              onPress={() => setMonitorId(item.id)} />}
          </View>
        )}
        ListFooterComponent={<View style={{ gap: 12, paddingTop: 12 }}>
          {token && !on && <Action secondary label="Remove dashboard from this phone" disabled={busy}
            onPress={() => void attempt(forget)} />}
          {!on && <Action secondary label="Back to modes" disabled={busy} onPress={onBack} />}
        </View>} />
    </SafeAreaView>
  );
}
