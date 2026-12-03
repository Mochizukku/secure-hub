import { Platform } from 'react-native';

// Web Polyfill for Expo NativeModule required by expo-font / @expo/vector-icons on React Native Web
if (Platform.OS === 'web' || typeof window !== 'undefined') {
  globalThis.expo = globalThis.expo || {};
  if (!globalThis.expo.NativeModule) {
    globalThis.expo.NativeModule = class NativeModule {};
  }
}

import registerRootComponent from 'expo/build/launch/registerRootComponent';
import App from './App';

registerRootComponent(App);
