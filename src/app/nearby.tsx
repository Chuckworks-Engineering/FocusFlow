import { useLocales } from 'expo-localization';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { actionCount, FLAT_SORTS, nearbySections } from '../domain/perspectives';
import { type Coords, currentCoords, locationAllowed } from '../location/deviceLocation';
import { useFilter, useIndex, useSort, useStore } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { Button, Icon, IconButton } from '../ui/primitives';
import { font, radius, space, useTheme } from '../ui/theme';

type Here = { state: 'unknown' } | { state: 'finding' } | { state: 'off' } | { state: 'on'; coords: Coords };

/**
 * Nearby (issue #86): actions that have a place (their own or a tag's), grouped by place,
 * nearest first. Uses the device's location while the app is open, once allowed.
 */
export default function Nearby() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('nearby');
  const sort = useSort('nearby', 'due');
  const imperial = ['us', 'uk'].includes(useLocales()[0]?.measurementSystem ?? '');
  const [here, setHere] = useState<Here>({ state: 'unknown' });

  const locate = async () => {
    setHere({ state: 'finding' });
    const coords = await currentCoords();
    setHere(coords ? { state: 'on', coords } : { state: 'off' });
  };

  // Uses the location straight away when it's already allowed; otherwise waits to be asked.
  useEffect(() => {
    let live = true;
    void locationAllowed().then(async (ok) => {
      if (!live) return;
      if (!ok) return setHere({ state: 'off' });
      const coords = await currentCoords();
      if (live) setHere(coords ? { state: 'on', coords } : { state: 'off' });
    });
    return () => {
      live = false;
    };
  }, []);

  const coords = here.state === 'on' ? here.coords : null;
  const sections = useMemo(() => nearbySections(index, filter, coords, { imperial, sort }), [index, filter, coords, imperial, sort]);

  return (
    <Screen
      title="Nearby"
      icon="location"
      color={t.perspective.nearby}
      filter={filter}
      onFilter={(f) => useStore.getState().setFilter('nearby', f)}
      sort={sort}
      sortOptions={FLAT_SORTS}
      onSort={(x) => useStore.getState().setSort('nearby', x)}
      count={actionCount(index, sections)}
      help="nearby"
      actions={
        <IconButton
          name="locate-outline"
          label="Update my location"
          onPress={() => void locate()}
          disabled={here.state === 'finding'}
          color={coords ? t.perspective.nearby : undefined}
        />
      }
    >
      <Outline
        index={index}
        sections={sections}
        header={
          here.state === 'off' ? (
            <View style={[styles.banner, { backgroundColor: `${t.perspective.nearby}12`, borderColor: `${t.perspective.nearby}44` }]}>
              <Icon name="location-outline" size={18} color={t.perspective.nearby} />
              <View style={{ flex: 1, gap: space.sm }}>
                <Text style={{ color: t.text, fontSize: font.body, lineHeight: 21 }}>
                  Places are listed by name. Allow FocusFlow to use your location to see the nearest first.
                </Text>
                <View style={{ alignSelf: 'flex-start' }}>
                  <Button title="Use my location" kind="primary" onPress={() => void locate()} />
                </View>
              </View>
            </View>
          ) : here.state === 'finding' ? (
            <Text style={[styles.finding, { color: t.textSecondary }]}>Finding your location…</Text>
          ) : undefined
        }
        empty={{
          icon: 'location-outline',
          title: 'No places yet',
          message: 'Give a tag a place (Tags → a tag → Edit) or an action a location in its details, and its actions show here.',
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    marginHorizontal: space.md,
    marginTop: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  finding: { marginHorizontal: space.md, marginTop: space.sm, fontSize: font.small },
});
