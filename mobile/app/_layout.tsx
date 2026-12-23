import { registerGlobals } from '@livekit/react-native';
import { Stack } from 'expo-router';
registerGlobals();
export default () => <Stack screenOptions={{ headerShown: false }} />;
