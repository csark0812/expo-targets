import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { shareExpoUiTarget } from './targets/share-expo-ui';

/** Text this host shares into its own Expo UI share extension. */
export const SHARE_EXPO_UI_MARKER = 'expo-targets expo-ui share payload';

function formatPayload(data: { items?: unknown[] } | null | undefined) {
  return data?.items?.length ? JSON.stringify(data.items) : 'none';
}

function useSharePayload() {
  const [payload, setPayload] = useState('none');
  const refresh = useCallback(() => {
    setPayload(
      formatPayload(shareExpoUiTarget.getData<{ items: unknown[] }>())
    );
  }, []);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  return { payload, refresh };
}

export default function App() {
  const { payload, refresh } = useSharePayload();
  const clear = () => {
    shareExpoUiTarget.setData({ items: [] });
    refresh();
  };

  return (
    <View style={styles.container} testID="screen-root">
      <StatusBar style="auto" />
      <Text style={styles.title}>Share (Expo UI) example</Text>
      <Text style={styles.hint}>
        System share sheet → share extension whose UI is SwiftUI / Jetpack
        Compose via @expo/ui. One share extension per host keeps the iOS share
        sheet tile unambiguous.
      </Text>
      <TouchableOpacity
        testID="btn-open-share-sheet"
        style={styles.button}
        onPress={() => void Share.share({ message: SHARE_EXPO_UI_MARKER })}
      >
        <Text style={styles.buttonText}>Open Share Sheet</Text>
      </TouchableOpacity>
      <TouchableOpacity
        testID="btn-clear-payload"
        style={styles.button}
        onPress={clear}
      >
        <Text style={styles.buttonText}>Clear payload</Text>
      </TouchableOpacity>
      <TouchableOpacity
        testID="btn-refresh"
        style={styles.button}
        onPress={refresh}
      >
        <Text style={styles.buttonText}>Refresh payload</Text>
      </TouchableOpacity>
      <Text style={styles.payloadLabel}>Last saved share:</Text>
      <Text testID="text-last-payload" style={styles.payload}>
        {payload}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 10, justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700' },
  hint: { color: '#444', fontSize: 12, lineHeight: 18 },
  button: {
    backgroundColor: '#007AFF',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontWeight: '600' },
  payloadLabel: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '600',
    color: '#333',
  },
  payload: { fontFamily: 'Courier', fontSize: 11 },
});
