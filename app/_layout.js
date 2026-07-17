import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ScreeningProvider } from '../src/state/ScreeningContext';
import { colors } from '../src/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ScreeningProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.surface },
            headerTintColor: colors.primaryDark,
            headerTitleStyle: { fontWeight: '700' },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          <Stack.Screen name="index" options={{ title: 'EndoScreen', headerShown: false }} />
          <Stack.Screen name="screening" options={{ title: 'Symptom check' }} />
          <Stack.Screen name="safe" options={{ title: 'Teen & young adult check' }} />
          <Stack.Screen name="fauconnier" options={{ title: 'Detailed check' }} />
          <Stack.Screen name="results" options={{ title: 'Your results' }} />
          <Stack.Screen name="find-care" options={{ title: 'Find a specialist' }} />
          <Stack.Screen name="call-list" options={{ title: 'Call list' }} />
          <Stack.Screen name="surgeon/[id]" options={{ title: 'Specialist' }} />
          <Stack.Screen name="about" options={{ title: 'About this tool' }} />
          <Stack.Screen name="terms" options={{ title: 'Terms & disclaimer' }} />
        </Stack>
      </ScreeningProvider>
    </SafeAreaProvider>
  );
}
