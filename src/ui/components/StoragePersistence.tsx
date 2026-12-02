/** Settings → Data (web): whether this browser keeps FocusFlow's storage, and a button to ask it to. */
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { isStoragePersistent, persistenceApplies, requestPersistentStorage } from '../../store/persistence';
import { Button } from '../primitives';
import { font, space, useTheme } from '../theme';

export function StoragePersistence() {
  const t = useTheme();
  const [state, setState] = useState<boolean | null | 'unknown'>('unknown');
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!persistenceApplies) return;
    let live = true;
    void isStoragePersistent().then((p) => live && setState(p));
    return () => {
      live = false;
    };
  }, []);
  if (!persistenceApplies || state === 'unknown') return null;
  if (state === null) {
    return <Text style={{ color: t.textTertiary, fontSize: font.small }}>This browser doesn’t say whether it keeps FocusFlow’s data. Export a backup now and then.</Text>;
  }
  if (state) {
    return <Text style={{ color: t.textSecondary, fontSize: font.small }}>This browser keeps FocusFlow’s data until you clear it (persistent storage).</Text>;
  }
  return (
    <View style={{ gap: space.sm }}>
      <Text style={{ color: t.dueSoon, fontSize: font.small, lineHeight: 19 }}>
        This browser may clear FocusFlow’s data, including your sync settings, to free up space. Ask it to keep the data. Some browsers decide by themselves,
        more readily for sites you use often or install as an app.
        {asked ? ' The browser said no for now.' : ''}
      </Text>
      <View style={{ alignSelf: 'flex-start' }}>
        <Button
          title="Keep data in this browser"
          icon="lock-closed-outline"
          onPress={async () => {
            const ok = await requestPersistentStorage();
            setAsked(true);
            setState(ok);
          }}
        />
      </View>
    </View>
  );
}
