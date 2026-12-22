import { useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { ARRIVAL_RADIUS_M } from '../../domain/arrival';
import { type ActionPlace, formatCoords, hasCoords, mapsUrl, normalizePlace, parseCoords } from '../../domain/places';
import type { Place } from '../../domain/types';
import { arrivalsSupported, askBackgroundLocation, backgroundLocationAllowed, openAppSettings } from '../../location/arrivals';
import { addressAt, type Coords, coordsOf, currentCoords } from '../../location/deviceLocation';
import { requestPermission } from '../../notifications/platform';
import { useResettable } from '../useResettable';
import { Button, Chip, FieldLabel, Icon, IconButton, noOutline } from '../primitives';
import { font, radius, space, useTheme } from '../theme';

/**
 * Where an action (or every action with a tag) can be done. Shows the place with an
 * "Open in maps" button; for an action without its own place, the places of its tags.
 */
export function PlaceField({
  value,
  onChange,
  inherited = [],
  tagTitle,
}: {
  value: Place | null | undefined;
  onChange: (p: Place | null) => void;
  /** Places from the action's tags, shown when it has none of its own. */
  inherited?: ActionPlace[];
  /** Names the tag a place comes from (for `inherited`). */
  tagTitle?: (tagId: string) => string;
}) {
  const t = useTheme();
  const [editing, setEditing] = useState(false);
  const place = normalizePlace(value);

  return (
    <View style={styles.field}>
      <FieldLabel>Location</FieldLabel>
      {place ? (
        <PlaceRow place={place} onEdit={() => setEditing(true)} onClear={() => onChange(null)} />
      ) : (
        <>
          {inherited.map((p) => (
            <PlaceRow key={p.source} place={p.place} from={p.tagId && tagTitle ? tagTitle(p.tagId) : undefined} />
          ))}
          <View style={styles.chips}>
            <Chip label={inherited.length ? 'Set a place for this action' : 'Add location'} icon="location-outline" onPress={() => setEditing(true)} />
          </View>
        </>
      )}
      {inherited.length > 0 && place && (
        <Text style={[styles.hint, { color: t.textTertiary }]}>Used instead of its tags’ places.</Text>
      )}
      <PlaceModal visible={editing} initial={place} onClose={() => setEditing(false)} onSave={onChange} />
    </View>
  );
}

function PlaceRow({ place, from, onEdit, onClear }: { place: Place; from?: string; onEdit?: () => void; onClear?: () => void }) {
  const t = useTheme();
  const detail = [
    place.address !== place.name ? place.address : '',
    from ? `from tag “${from}”` : '',
    place.remind && arrivalsSupported ? 'reminds you on arrival' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={[styles.row, { borderColor: t.border, backgroundColor: t.surface }]}>
      <Icon name="location-outline" color={t.textSecondary} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: t.text, fontSize: font.body }} numberOfLines={1}>
          {place.name}
        </Text>
        {!!detail && (
          <Text style={{ color: t.textTertiary, fontSize: font.small }} numberOfLines={2}>
            {detail}
          </Text>
        )}
      </View>
      <IconButton name="map-outline" label={`Open ${place.name} in maps`} onPress={() => void Linking.openURL(mapsUrl(place))} />
      {onEdit && <IconButton name="create-outline" label="Edit location" onPress={onEdit} />}
      {onClear && <IconButton name="close" label="Remove location" onPress={onClear} />}
    </View>
  );
}

/** Edits a place: a name, an address (or "lat, lng"), or the device's current location. */
export function PlaceModal({
  visible,
  initial,
  onClose,
  onSave,
}: {
  visible: boolean;
  initial: Place | null;
  onClose: () => void;
  onSave: (p: Place | null) => void;
}) {
  const t = useTheme();
  const key = `${visible}`;
  const [name, setName] = useResettable(initial?.name ?? '', key);
  const [address, setAddress] = useResettable(initial?.address ?? '', key);
  // Coordinates that go with the address as typed (from the saved place or current location).
  const [coords, setCoords] = useResettable<Coords | null>(initial && hasCoords(initial) ? { lat: initial.lat, lng: initial.lng } : null, key);
  const [busy, setBusy] = useResettable<string | null>(null, key);
  const [remind, setRemind] = useResettable(initial?.remind === true, key);
  // Background location for arrival reminders: null until checked; 'ask' shows the explanation.
  const [access, setAccess] = useResettable<'ok' | 'ask' | 'refused' | null>(null, key);

  const toggleRemind = async (on: boolean) => {
    setRemind(on);
    if (!on) return;
    setAccess((await backgroundLocationAllowed()) ? 'ok' : 'ask');
    void requestPermission().catch(() => {});
  };

  const allowBackground = async () => {
    setAccess((await askBackgroundLocation()) ? 'ok' : 'refused');
  };

  const fillFromHere = async () => {
    setBusy('Finding your location…');
    const here = await currentCoords();
    if (!here) {
      setBusy('Location isn’t available. Allow location access for FocusFlow, or type an address.');
      return;
    }
    const where = await addressAt(here);
    setCoords(here);
    setAddress(where ?? formatCoords(here.lat, here.lng));
    if (!name.trim()) setName(where ? where.split(',')[0] : 'Current location');
    setBusy(null);
  };

  const save = async () => {
    let c = coords ?? parseCoords(address);
    if (!c && address.trim()) {
      setBusy('Looking up the address…');
      c = await coordsOf(address);
    }
    onSave(normalizePlace({ name, address: parseCoords(address) ? '' : address, lat: c?.lat ?? null, lng: c?.lng ?? null, remind }));
    onClose();
  };

  const input = [styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.surfaceAlt }, noOutline];
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: t.surface, borderColor: t.border }]} onPress={() => {}}>
          <Text style={[styles.title, { color: t.text }]}>Location</Text>
          <FieldLabel>Name</FieldLabel>
          <TextInput value={name} onChangeText={setName} placeholder="e.g. Hardware store" placeholderTextColor={t.textTertiary} style={input} />
          <View style={{ height: space.md }} />
          <FieldLabel>Address</FieldLabel>
          <TextInput
            value={address}
            onChangeText={(v) => {
              setAddress(v);
              setCoords(null);
            }}
            placeholder="Street and town, or 51.5014, -0.1419"
            placeholderTextColor={t.textTertiary}
            style={input}
          />
          {coords && !parseCoords(address) && (
            <Text style={[styles.hint, { color: t.textTertiary }]}>
              {formatCoords(coords.lat, coords.lng)}
            </Text>
          )}
          <View style={[styles.chips, { marginTop: space.md }]}>
            <Chip label="Use current location" icon="locate-outline" onPress={() => void fillFromHere()} />
          </View>
          {busy && <Text style={[styles.hint, { color: t.textSecondary }]}>{busy}</Text>}
          {arrivalsSupported && (
            <View style={{ marginTop: space.md }}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.text, fontSize: font.body }}>Remind me when I arrive</Text>
                  <Text style={[styles.hint, { color: t.textTertiary, marginTop: 2 }]}>
                    {`Within about ${ARRIVAL_RADIUS_M} m, when there are available actions here.`}
                  </Text>
                </View>
                <Switch
                  value={remind}
                  onValueChange={(v) => void toggleRemind(v)}
                  trackColor={{ true: t.accent, false: t.border }}
                  accessibilityLabel="Remind me when I arrive"
                />
              </View>
              {remind && !coords && !parseCoords(address) && !address.trim() && (
                <Text style={[styles.hint, { color: t.textSecondary }]}>Reminders need the place on the map: use your current location or type an address.</Text>
              )}
              {remind && access === 'ask' && (
                <View style={{ marginTop: space.sm, gap: space.sm }}>
                  <Text style={[styles.hint, { color: t.textSecondary }]}>
                    To notice when you arrive, FocusFlow needs location access “Allow all the time”. Android opens FocusFlow’s location settings: choose “Allow all the time”.
                  </Text>
                  <View style={{ alignSelf: 'flex-start' }}>
                    <Button title="Allow location access" onPress={() => void allowBackground()} />
                  </View>
                </View>
              )}
              {remind && access === 'refused' && (
                <View style={{ marginTop: space.sm, gap: space.sm }}>
                  <Text style={[styles.hint, { color: t.textSecondary }]}>
                    Location isn’t allowed all the time, so this place won’t remind you. In FocusFlow’s settings, set Location to “Allow all the time”.
                  </Text>
                  <View style={{ alignSelf: 'flex-start' }}>
                    <Button title="Open settings" onPress={openAppSettings} />
                  </View>
                </View>
              )}
            </View>
          )}
          <View style={styles.buttons}>
            {initial && (
              <View style={{ marginRight: 'auto' }}>
                <Button
                  title="Remove"
                  kind="danger"
                  onPress={() => {
                    onSave(null);
                    onClose();
                  }}
                />
              </View>
            )}
            <Button title="Cancel" onPress={onClose} />
            <Button title="Save" kind="primary" onPress={() => void save()} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: space.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
    paddingLeft: 10,
    paddingVertical: 2,
    marginBottom: 6,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  hint: { fontSize: font.small, marginTop: 4 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, fontSize: font.body },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'flex-start', paddingTop: '12%', paddingHorizontal: space.lg },
  sheet: {
    width: '100%',
    maxWidth: 460,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 12,
  },
  title: { fontSize: font.heading, fontWeight: '700', marginBottom: space.md },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, marginTop: space.lg },
});
