/** The Attachments field: files on an action, project or note. */
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { attachFiles, openAttachment, removeAttachment, renameAttachmentTo } from '../../attachments/actions';
import { blobStore, imageUriAsync, pickFiles } from '../../attachments/blobStore';
import { cameraAvailable, takePhoto } from '../../attachments/camera';
import { attachmentKind, attachmentsOf, formatBytes } from '../../domain/attachments';
import type { Attachment, AttachmentOwner, ID } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { confirm } from '../confirm';
import { Chip, FieldLabel, HoverPressable, Icon, type IconName } from '../primitives';
import { font, radius, space, useTheme } from '../theme';
import { NameModal } from './Fields';
import { MenuButton } from './MenuButton';

const KIND_ICON: Record<ReturnType<typeof attachmentKind>, IconName> = {
  image: 'image-outline',
  pdf: 'document-text-outline',
  audio: 'musical-notes-outline',
  video: 'videocam-outline',
  text: 'document-outline',
  other: 'document-attach-outline',
};

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function AttachmentsField({ ownerKind, ownerId }: { ownerKind: AttachmentOwner; ownerId: ID }) {
  const all = useStore((s) => s.db.attachments);
  const list = useMemo(() => attachmentsOf({ attachments: all }, ownerKind, ownerId), [all, ownerKind, ownerId]);
  const [busy, setBusy] = useState(false);

  const add = async (pick: () => Promise<unknown>) => {
    try {
      const picked = await pick();
      const files = Array.isArray(picked) ? picked : picked ? [picked] : [];
      if (!files.length) return;
      setBusy(true);
      await attachFiles(ownerKind, ownerId, files);
    } catch (e) {
      useStore.getState().notify(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <FieldLabel>Attachments</FieldLabel>
      {list.map((a) => (
        <AttachmentRow key={a.id} a={a} />
      ))}
      <View style={styles.chips}>
        <Chip label="Add file" icon="attach" onPress={() => void add(pickFiles)} />
        {cameraAvailable && <Chip label="Take photo" icon="camera-outline" onPress={() => void add(takePhoto)} />}
        {busy && <ActivityIndicator size="small" />}
      </View>
    </View>
  );
}

function AttachmentRow({ a }: { a: Attachment }) {
  const t = useTheme();
  const kind = attachmentKind(a.mime, a.name);
  const [opening, setOpening] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const thumb = useThumbnail(a, kind === 'image');

  const open = async () => {
    setOpening(true);
    try {
      await openAttachment(a.id);
    } catch (e) {
      useStore.getState().notify(errorText(e));
    } finally {
      setOpening(false);
    }
  };

  return (
    <View style={[styles.row, { borderColor: t.border, backgroundColor: t.surface }]}>
      <HoverPressable
        onPress={() => void open()}
        style={styles.main}
        hoverStyle={{ backgroundColor: t.hover }}
        accessibilityRole="button"
        accessibilityLabel={`Open ${a.name}`}
      >
        {thumb ? (
          <Image source={{ uri: thumb }} style={[styles.thumb, { backgroundColor: t.surfaceAlt }]} accessibilityIgnoresInvertColors />
        ) : (
          <View style={[styles.thumb, styles.iconBox, { backgroundColor: t.surfaceAlt }]}>
            <Icon name={KIND_ICON[kind]} size={18} color={t.textSecondary} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: t.text, fontSize: font.body }}>
            {a.name}
          </Text>
          <Text style={{ color: t.textTertiary, fontSize: font.small }}>{formatBytes(a.size)}</Text>
        </View>
        {opening && <ActivityIndicator size="small" />}
      </HoverPressable>
      <MenuButton
        label={`More for ${a.name}`}
        items={[
          { label: 'Open', icon: 'open-outline', onPress: () => void open() },
          { label: 'Rename', icon: 'pencil-outline', onPress: () => setRenaming(true) },
          {
            label: 'Remove',
            icon: 'trash-outline',
            destructive: true,
            onPress: async () => {
              if (await confirm('Remove attachment?', `“${a.name}” will be removed from this item.`, 'Remove', true)) removeAttachment(a.id);
            },
          },
        ]}
      />
      <NameModal visible={renaming} title="Rename attachment" initial={a.name} onSubmit={(name) => renameAttachmentTo(a.id, name)} onClose={() => setRenaming(false)} />
    </View>
  );
}

/** A local image URI for a thumbnail, once the file is on this device (never downloads). */
function useThumbnail(a: Attachment, isImage: boolean): string | null {
  const [uri, setUri] = useState<{ id: string; uri: string | null } | null>(null);
  useEffect(() => {
    if (!isImage) return;
    let live = true;
    void (async () => {
      try {
        const u = (await blobStore.has(a.id)) ? await imageUriAsync(a.id, a.mime) : null;
        if (live) setUri({ id: a.id, uri: u });
      } catch {
        // No thumbnail.
      }
    })();
    return () => {
      live = false;
    };
  }, [a.id, a.mime, isImage]);
  return uri?.id === a.id ? uri.uri : null;
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, marginBottom: space.sm, paddingRight: 2 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: radius.md, minWidth: 0 },
  thumb: { width: 40, height: 40, borderRadius: radius.sm },
  iconBox: { alignItems: 'center', justifyContent: 'center' },
});
