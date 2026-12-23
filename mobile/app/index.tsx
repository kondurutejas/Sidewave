import { useState } from 'react';
import { SafeAreaView, ScrollView, Text } from 'react-native';
import Admin from '../features/Admin';
import Broadcaster from '../features/Broadcaster';
import { Action } from '../features/UI';
import { Brand } from '../features/Brand';

export default function Home() {
  const [mode, setMode] = useState<'choose' | 'broadcast' | 'admin'>('choose');
  if (mode === 'broadcast') return <Broadcaster onBack={() => setMode('choose')} />;
  if (mode === 'admin') return <Admin onBack={() => setMode('choose')} />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F2F7F8' }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }}>
        <Brand />
        <Text style={{ fontSize: 32, fontWeight: '700', color: '#102A33' }}>Choose a mode</Text>
        <Text style={{ color: '#36525C', fontSize: 16 }}>Join a circle to broadcast, or open the admin dashboard to listen.</Text>
        <Action label="Broadcaster" onPress={() => setMode('broadcast')} />
        <Action label="Admin dashboard" onPress={() => setMode('admin')} />
      </ScrollView>
    </SafeAreaView>
  );
}
