import type React from 'react';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { cryptoAvailable } from '../domain/sync/crypto';
import { changeSyncPassphrase, defaultDeviceName, disconnectSync, type SyncKind, setupSync, syncNow, useSync } from '../sync/controller';
import { kdfImplementation } from '../sync/platformCrypto';
import { confirm } from '../ui/confirm';
import { CommitInput } from '../ui/components/Fields';
import { Screen } from '../ui/components/Screen';
import * as ops from '../domain/ops';
import { useStore } from '../store/useStore';
import { Button, FieldLabel, noOutline, Segmented } from '../ui/primitives';
import { font, radius, space, useTheme } from '../ui/theme';

const MIN_PASSPHRASE = 8;

export default function SyncScreen() {
  const config = useSync((s) => s.config);
  const loaded = useSync((s) => s.loaded);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);

  let body: React.ReactNode;
  if (!cryptoAvailable()) body = <Unsupported />;
  else if (!loaded) body = <ActivityIndicator />;
  else if (recoveryKey) body = <RecoveryKey value={recoveryKey} onDone={() => setRecoveryKey(null)} />;
  else if (config) body = <Connected />;
  else body = <SetupForm onCreated={setRecoveryKey} />;

  return (
    <Screen title="Sync" icon="sync-outline" fab={false}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
    </Screen>
  );
}

function Unsupported() {
  return (
    <Card title="Sync isn’t available here yet">
      <Help>
        Sync encrypts your data on this device before it leaves, and this device can’t do that encryption. Please report this, with your device and
        Android version.
      </Help>
    </Card>
  );
}

// ------------------------------------------------------------------ setup

function SetupForm({ onCreated }: { onCreated: (recoveryKey: string) => void }) {
  const t = useTheme();
  const [kind, setKind] = useState<SyncKind>('webdav');
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [url, setUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [deviceName, setDeviceName] = useState(defaultDeviceName);
  const [secret, setSecret] = useState('');
  const [secret2, setSecret2] = useState('');
  const [useRecoveryKey, setUseRecoveryKey] = useState(false);
  const [startFresh, setStartFresh] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notice = useSync((s) => s.error);
  const slowKdf = useSlowKdf();

  const problem =
    !url.trim() || !username.trim() || !password
      ? 'Fill in the address, username and password.'
      : mode === 'create' && secret.length < MIN_PASSPHRASE
        ? `Choose a sync passphrase of at least ${MIN_PASSPHRASE} characters.`
        : mode === 'create' && secret !== secret2
          ? 'The two passphrases don’t match.'
          : mode === 'join' && !secret.trim()
            ? useRecoveryKey
              ? 'Enter the recovery key.'
              : 'Enter the sync passphrase.'
            : null;

  const submit = async () => {
    if (problem) return setError(problem);
    if (mode === 'join' && startFresh) {
      const ok = await confirm(
        'Replace this device’s data?',
        'Everything currently on this device is replaced by the synced data. Export a backup first if you want to keep it.',
        'Replace',
        true,
      );
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await setupSync({ kind, url, username, password, deviceName, mode, secret, useRecoveryKey, startFresh });
      if (r.recoveryKey) onCreated(r.recoveryKey);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {notice && <Text style={[styles.error, { color: t.overdue }]}>{notice}</Text>}
      <Card title="Sync between your devices">
        <Help>
          FocusFlow keeps a full copy of your data on each device and exchanges changes through a folder you control. Everything is encrypted on this device
          with your sync passphrase first, so the server only ever stores scrambled data.
        </Help>
      </Card>

      <Card title="1. Where to sync">
        <Segmented
          options={[
            { value: 'webdav', label: 'WebDAV / Nextcloud' },
            { value: 'server', label: 'FocusFlow server' },
          ]}
          value={kind}
          onChange={setKind}
        />
        <Field
          label={kind === 'webdav' ? 'Folder address' : 'Server address'}
          value={url}
          onChange={setUrl}
          placeholder={kind === 'webdav' ? 'https://cloud.example.com/remote.php/dav/files/you/FocusFlow' : 'https://sync.example.com'}
          keyboard="url"
        />
        {kind === 'webdav' ? (
          <Help>
            For Nextcloud, use https://your-server/remote.php/dav/files/your-username/FocusFlow and an app password (Settings → Security → Devices &
            sessions). The folder is created if needed. The web app can only reach servers that allow it (CORS).
          </Help>
        ) : (
          <Help>Your server’s administrator creates your account. See server/README.md in the FocusFlow repository to run one.</Help>
        )}
        <View style={styles.row}>
          <Field label="Username" value={username} onChange={setUsername} />
          <Field label={kind === 'webdav' ? 'Password or app password' : 'Password'} value={password} onChange={setPassword} secure />
        </View>
        {kind === 'server' && <Field label="This device’s name (shown on the server)" value={deviceName} onChange={setDeviceName} />}
      </Card>

      <Card title="2. Your sync passphrase">
        <Segmented
          options={[
            { value: 'create', label: 'Set up new sync' },
            { value: 'join', label: 'Join existing sync' },
          ]}
          value={mode}
          onChange={setMode}
        />
        {mode === 'create' ? (
          <>
            <Help>
              The passphrase encrypts your data and lets you add devices. It never leaves your devices, so nobody can reset it. You’ll also get a recovery key
              in case you forget it.
            </Help>
            <View style={styles.row}>
              <Field label="Sync passphrase" value={secret} onChange={setSecret} secure />
              <Field label="Repeat passphrase" value={secret2} onChange={setSecret2} secure />
            </View>
          </>
        ) : (
          <>
            <Field
              label={useRecoveryKey ? 'Recovery key' : 'Sync passphrase'}
              value={secret}
              onChange={setSecret}
              secure={!useRecoveryKey}
              placeholder={useRecoveryKey ? 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX' : undefined}
            />
            <Toggle label="Use the recovery key instead" value={useRecoveryKey} onChange={setUseRecoveryKey} />
            <Toggle label="Replace this device’s data with the synced data (recommended for a new device)" value={startFresh} onChange={setStartFresh} />
            {!startFresh && <Help>This device’s current data will be merged in and copied to your other devices.</Help>}
          </>
        )}
      </Card>

      {error && <Text style={[styles.error, { color: t.overdue }]}>{error}</Text>}
      {slowKdf && (
        <Help>This build derives the encryption key from your passphrase in JavaScript, so connecting can take up to a minute on this device.</Help>
      )}
      <View style={styles.buttons}>
        {busy ? (
          <>
            <ActivityIndicator color={t.accent} />
            <Help>Connecting and encrypting… this can take a few seconds.</Help>
          </>
        ) : (
          <Button title={mode === 'create' ? 'Set up sync' : 'Join sync'} kind="primary" icon="sync-outline" onPress={submit} />
        )}
      </View>
    </>
  );
}

function RecoveryKey({ value, onDone }: { value: string; onDone: () => void }) {
  const t = useTheme();
  const [saved, setSaved] = useState(false);
  return (
    <Card title="Save your recovery key">
      <Help>
        If you forget your sync passphrase, this key is the only other way to unlock your synced data on a new device. Write it down or keep it in a password
        manager. It is shown only once.
      </Help>
      <Text selectable accessibilityLabel="Recovery key" style={[styles.recovery, { color: t.text, backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
        {value}
      </Text>
      <Toggle label="I’ve saved my recovery key" value={saved} onChange={setSaved} />
      <View style={styles.buttons}>
        <Button title="Done" kind="primary" disabled={!saved} onPress={onDone} />
      </View>
    </Card>
  );
}

// ------------------------------------------------------------------ connected

function Connected() {
  const t = useTheme();
  const config = useSync((s) => s.config)!;
  const phase = useSync((s) => s.phase);
  const error = useSync((s) => s.error);
  const attachmentsNote = useSync((s) => s.attachmentsNote);
  const [changing, setChanging] = useState(false);

  const status =
    phase === 'syncing'
      ? 'Syncing…'
      : phase === 'error'
        ? 'Last sync failed'
        : config.lastSyncAt
          ? `Last synced ${new Date(config.lastSyncAt).toLocaleString()}`
          : 'Not synced yet';

  return (
    <>
      <Card title="Sync is on">
        <View style={styles.statusRow}>
          {phase === 'syncing' ? <ActivityIndicator color={t.accent} /> : null}
          <Text style={{ color: phase === 'error' ? t.overdue : t.text, fontSize: font.body, fontWeight: '600' }}>{status}</Text>
        </View>
        {error && <Text style={[styles.error, { color: t.overdue }]}>{error}</Text>}
        {!error && attachmentsNote && <Text style={[styles.error, { color: t.dueSoon }]}>{attachmentsNote}</Text>}
        <Help>
          {config.kind === 'webdav' ? 'WebDAV folder' : 'FocusFlow server'}: {config.url} (as {config.username})
        </Help>
        <Help>This device syncs automatically when it opens, a few seconds after you make changes, and every minute while it’s open.</Help>
        <DeviceNameField />
        <View style={styles.buttons}>
          <Button title="Sync now" kind="primary" icon="sync-outline" disabled={phase === 'syncing'} onPress={() => void syncNow()} />
          <Button title="Change passphrase…" icon="key-outline" onPress={() => setChanging((c) => !c)} />
          <Button
            title="Turn off sync on this device"
            kind="danger"
            icon="close-circle-outline"
            onPress={async () => {
              if (await confirm('Turn off sync?', 'Your data stays on this device and in the sync folder. Changes stop being exchanged.', 'Turn off', true))
                await disconnectSync();
            }}
          />
        </View>
      </Card>
      {changing && <ChangePassphrase onDone={() => setChanging(false)} />}
    </>
  );
}

function ChangePassphrase({ onDone }: { onDone: () => void }) {
  const t = useTheme();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card title="Change sync passphrase">
      <Help>Devices already syncing keep working. Use the new passphrase when adding a device. Your recovery key doesn’t change.</Help>
      <View style={styles.row}>
        <Field label="New passphrase" value={a} onChange={setA} secure />
        <Field label="Repeat" value={b} onChange={setB} secure />
      </View>
      {msg && <Text style={[styles.error, { color: t.overdue }]}>{msg}</Text>}
      <View style={styles.buttons}>
        <Button
          title="Change passphrase"
          kind="primary"
          disabled={busy}
          onPress={async () => {
            if (a.length < MIN_PASSPHRASE) return setMsg(`Use at least ${MIN_PASSPHRASE} characters.`);
            if (a !== b) return setMsg('The two passphrases don’t match.');
            setBusy(true);
            try {
              await changeSyncPassphrase(a);
              useSync.setState({ error: null });
              onDone();
            } catch (e) {
              setMsg(e instanceof Error ? e.message : String(e));
            } finally {
              setBusy(false);
            }
          }}
        />
        <Button title="Cancel" onPress={onDone} />
      </View>
    </Card>
  );
}

// ------------------------------------------------------------------ bits

/** True on a build without the native key derivation (setup is slower there). */
function useSlowKdf(): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    let live = true;
    kdfImplementation().then((k) => live && setSlow(k === 'javascript'));
    return () => {
      live = false;
    };
  }, []);
  return slow;
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={[styles.card, { borderColor: t.border, backgroundColor: t.surface }]}>
      <Text style={[styles.cardTitle, { color: t.text }]}>{title}</Text>
      <View style={{ gap: space.md }}>{children}</View>
    </View>
  );
}

/** This device's name, shown on your other devices as where a change was made ("Changed on …"). */
function DeviceNameField() {
  const deviceId = useStore((s) => s.sync?.deviceId);
  const name = useStore((s) => (s.sync ? s.db.devices[s.sync.deviceId]?.name : undefined));
  if (!deviceId) return null;
  return (
    <View style={{ gap: 4 }}>
      <FieldLabel>This device’s name</FieldLabel>
      <CommitInput
        key={`device-${deviceId}`}
        value={name ?? ''}
        placeholder={defaultDeviceName()}
        onCommit={(v) => useStore.getState().commit((db) => ops.setDevice(db, deviceId, { name: v, platform: Platform.OS }))}
      />
      <Help>Shown with your changes on your other devices (“Changed on {name || defaultDeviceName()}”).</Help>
    </View>
  );
}

function Help({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <Text style={[styles.help, { color: t.textSecondary }]}>{children}</Text>;
}

function Field(props: { label: string; value: string; onChange: (v: string) => void; secure?: boolean; placeholder?: string; keyboard?: 'url' }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 200 }}>
      <FieldLabel>{props.label}</FieldLabel>
      <TextInput
        accessibilityLabel={props.label}
        value={props.value}
        onChangeText={props.onChange}
        secureTextEntry={props.secure}
        placeholder={props.placeholder}
        placeholderTextColor={t.textTertiary}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={props.keyboard === 'url' ? 'url' : 'default'}
        style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.bg }, noOutline]}
      />
    </View>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <View style={styles.toggle}>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} />
      <Text style={{ color: t.text, fontSize: font.small, flex: 1 }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg, maxWidth: 720, paddingBottom: 80 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.lg },
  cardTitle: { fontSize: font.heading, fontWeight: '700', marginBottom: space.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' },
  help: { fontSize: font.small, lineHeight: 19 },
  error: { fontSize: font.small, fontWeight: '600' },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, fontSize: font.body },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  recovery: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 1,
    fontFamily: Platform.select({ web: 'ui-monospace, Menlo, Consolas, monospace', default: 'monospace' }),
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
    padding: space.md,
    textAlign: 'center',
  },
});
