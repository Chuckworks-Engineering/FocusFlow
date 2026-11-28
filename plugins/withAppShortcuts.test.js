import { describe, expect, it } from 'vitest';
import plugin from './withAppShortcuts';

const { shortcutsXml, activityClassName, addShortcutsMetaData, SHORTCUTS } = plugin;

describe('withAppShortcuts', () => {
  it('writes one shortcut per entry, each opening a deep link in the main activity', () => {
    const xml = shortcutsXml({ packageName: 'com.example.app', scheme: 'focusflow', activityClass: 'com.example.app.MainActivity' });
    expect(xml.match(/<shortcut\b/g)).toHaveLength(SHORTCUTS.length);
    for (const s of SHORTCUTS) {
      expect(xml).toContain(`android:shortcutId="${s.id}"`);
      expect(xml).toContain(`android:data="focusflow://${s.path}"`);
      expect(xml).toContain(`@string/shortcut_${s.id}_short`);
    }
    expect(xml).toContain('android:targetClass="com.example.app.MainActivity"');
    expect(xml.startsWith('<?xml')).toBe(true);
    // Android shows at most four static shortcuts in most launchers.
    expect(SHORTCUTS.length).toBeLessThanOrEqual(4);
  });

  it('resolves relative activity names and escapes XML', () => {
    expect(activityClassName('.MainActivity', 'com.x')).toBe('com.x.MainActivity');
    expect(activityClassName('org.y.Main', 'com.x')).toBe('org.y.Main');
    const xml = shortcutsXml({ packageName: 'a&b', scheme: 's', activityClass: 'C', shortcuts: [{ id: 'q', path: 'p?x="1"', short: '', long: '' }] });
    expect(xml).toContain('android:data="s://p?x=&quot;1&quot;"');
    expect(xml).toContain('android:targetPackage="a&amp;b"');
  });

  it('adds the meta-data to the activity once', () => {
    const activity = { $: { 'android:name': '.MainActivity' } };
    addShortcutsMetaData(activity);
    addShortcutsMetaData(activity);
    expect(activity['meta-data']).toEqual([{ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/shortcuts' } }]);
  });
});
