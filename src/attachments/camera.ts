/** Taking a photo to attach (Android/iOS). The web build resolves camera.web.ts. */
import * as ImagePicker from 'expo-image-picker';

import type { PickedFile } from './types';

export const cameraAvailable = true;

/** Opens the camera. Resolves with the photo, or null if cancelled. Throws if camera access is refused. */
export async function takePhoto(): Promise<PickedFile | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('FocusFlow isn’t allowed to use the camera. You can allow it in the system settings.');
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const name = a.fileName || `Photo ${new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')}.jpg`;
  return { uri: a.uri, name, mime: a.mimeType || 'image/jpeg', size: a.fileSize ?? 0 };
}
