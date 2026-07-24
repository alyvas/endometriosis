import React from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ScreeningProvider } from '../src/state/ScreeningContext';
import { TopNav } from '../src/components/TopNav';
import { colors } from '../src/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ScreeningProvider>
        <StatusBar style="dark" />
        {/* One persistent site menu above every screen; the router owns the body. */}
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
          <TopNav />
          <View style={{ flex: 1 }}>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.bg },
              }}
            >
              <Stack.Screen name="index" />
              <Stack.Screen name="checks" />
              <Stack.Screen name="screening" />
              <Stack.Screen name="safe" />
              <Stack.Screen name="fauconnier" />
              <Stack.Screen name="results" />
              <Stack.Screen name="find-care" />
              <Stack.Screen name="call-list" />
              <Stack.Screen name="surgeon/[id]" />
              <Stack.Screen name="about" />
              <Stack.Screen name="terms" />
            </Stack>
          </View>
        </View>
      </ScreeningProvider>
    </SafeAreaProvider>
  );
}
